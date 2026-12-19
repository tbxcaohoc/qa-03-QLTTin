from __future__ import annotations

from dataclasses import dataclass, field
import io
import re
from typing import Any, Iterable, Mapping, Optional, Sequence, Union

from docx import Document
from docx.enum.section import WD_ORIENT
from docx.enum.style import WD_STYLE_TYPE
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Mm, Pt, RGBColor

from evidence_files.nd30.loader import RuleSet, load_rules

_ONE_SPACE = 1
_ZERO_BORDER = 0
_HEADER_SCAN_PARAGRAPH_LIMIT = 12


@dataclass(frozen=True)
class CheckIssue:
    rule_id: str
    severity: str
    title: str
    message_vi: str
    location: str
    found: str
    expected: str
    auto_fixable: bool
    location_type: str = "document"

    def to_dict(self) -> dict[str, Any]:
        return {
            "rule_id": self.rule_id,
            "severity": self.severity,
            "title": self.title,
            "message_vi": self.message_vi,
            "location": self.location,
            "found": self.found,
            "expected": self.expected,
            "auto_fixable": self.auto_fixable,
        }


@dataclass(frozen=True)
class CheckReport:
    rule_set_version: str
    score: int
    grade: str
    counts: Mapping[str, int]
    issues: tuple[CheckIssue, ...] = field(default_factory=tuple)
    detected_doc_type: Optional[str] = None

    def to_dict(self) -> dict[str, Any]:
        return {
            "rule_set_version": self.rule_set_version,
            "detected_doc_type": self.detected_doc_type,
            "score": self.score,
            "grade": self.grade,
            "counts": dict(self.counts),
            "issues": [issue.to_dict() for issue in self.issues],
        }


def _compute_grade(score: int, rules: RuleSet) -> str:
    thresholds = rules.layout["checker"]["grade_thresholds"]
    if score >= int(thresholds["A"]):
        return "A"
    if score >= int(thresholds["B"]):
        return "B"
    if score >= int(thresholds["C"]):
        return "C"
    return "D"


def _calculate_score(issues: Sequence[CheckIssue], rules: RuleSet) -> tuple[int, dict[str, int]]:
    checker_cfg = rules.layout["checker"]
    max_score = int(checker_cfg["max_score"])
    min_score = int(checker_cfg["min_score"])
    weights = {
        "error": rules.severity_weights.error,
        "warning": rules.severity_weights.warning,
        "info": rules.severity_weights.info,
    }
    counts = {"error": 0, "warning": 0, "info": 0}
    penalized_pairs: set[tuple[str, str]] = set()
    total_penalty = 0

    for issue in issues:
        sev = issue.severity if issue.severity in counts else "warning"
        counts[sev] += 1
        dedup_key = (issue.rule_id, issue.location_type)
        if dedup_key not in penalized_pairs:
            penalized_pairs.add(dedup_key)
            total_penalty += weights[sev]

    score = max(min_score, min(max_score, max_score - total_penalty))
    return score, counts


def _paragraph_has_page_field(paragraph: Any) -> bool:
    xml = paragraph._p.xml
    return "PAGE" in xml and ("instrText" in xml or "fldSimple" in xml)


def _container_has_page_field(container: Any) -> bool:
    for p in container.paragraphs:
        if _paragraph_has_page_field(p):
            return True
    for table in getattr(container, "tables", ()):
        for row in table.rows:
            for cell in row.cells:
                for p in cell.paragraphs:
                    if _paragraph_has_page_field(p):
                        return True
    return False


def _paragraph_has_bottom_border(paragraph: Any) -> bool:
    pPr = paragraph._p.pPr
    if pPr is None:
        return False
    pBdr = pPr.find(qn("w:pBdr"))
    if pBdr is None:
        return False
    bottom = pBdr.find(qn("w:bottom"))
    return bottom is not None and bottom.get(qn("w:val"), "none") != "none"


def _effective_run_font_names(run: Any, paragraph: Any, doc: Any) -> tuple[Optional[str], Optional[str], Optional[str]]:
    normal_style = doc.styles["Normal"] if "Normal" in doc.styles else None
    normal_font = normal_style.font.name if normal_style is not None else None
    para_font = paragraph.style.font.name if getattr(paragraph, "style", None) is not None else None

    rPr = run._r.rPr
    rFonts = rPr.find(qn("w:rFonts")) if rPr is not None else None
    ascii_font = rFonts.get(qn("w:ascii")) if rFonts is not None else None
    east_font = rFonts.get(qn("w:eastAsia")) if rFonts is not None else None
    cs_font = rFonts.get(qn("w:cs")) if rFonts is not None else None

    base_font = run.font.name or ascii_font or para_font or normal_font
    return base_font, east_font or base_font, cs_font or base_font


def _effective_run_size_pt(run: Any, paragraph: Any, doc: Any) -> Optional[float]:
    if run.font.size is not None:
        return float(run.font.size.pt)
    p_style = getattr(paragraph, "style", None)
    if p_style is not None and p_style.font.size is not None:
        return float(p_style.font.size.pt)
    normal_style = doc.styles["Normal"] if "Normal" in doc.styles else None
    if normal_style is not None and normal_style.font.size is not None:
        return float(normal_style.font.size.pt)
    return None


def _effective_run_color_hex(run: Any, paragraph: Any, doc: Any) -> Optional[str]:
    if run.font.color is not None and run.font.color.rgb is not None:
        return str(run.font.color.rgb).upper()
    p_style = getattr(paragraph, "style", None)
    if p_style is not None and p_style.font.color is not None and p_style.font.color.rgb is not None:
        return str(p_style.font.color.rgb).upper()
    normal_style = doc.styles["Normal"] if "Normal" in doc.styles else None
    if (
        normal_style is not None
        and normal_style.font.color is not None
        and normal_style.font.color.rgb is not None
    ):
        return str(normal_style.font.color.rgb).upper()
    return None


def _paragraph_is_bold(paragraph: Any) -> bool:
    non_empty = [r for r in paragraph.runs if r.text.strip()]
    if not non_empty:
        return False
    return all(bool(r.bold) for r in non_empty)


def _paragraph_is_italic(paragraph: Any) -> bool:
    non_empty = [r for r in paragraph.runs if r.text.strip()]
    if not non_empty:
        return False
    return all(bool(r.italic) for r in non_empty)


def _paragraph_font_size_pt(paragraph: Any, doc: Any) -> Optional[float]:
    non_empty = [r for r in paragraph.runs if r.text.strip()]
    target = non_empty[0] if non_empty else (paragraph.runs[0] if paragraph.runs else None)
    if target is None:
        return None
    return _effective_run_size_pt(target, paragraph, doc)


def _iter_labeled_paragraphs(doc: Any) -> Iterable[tuple[str, str, Any]]:
    for idx, p in enumerate(doc.paragraphs, start=1):
        yield (f"Đoạn {idx}", "paragraph", p)
    for t_idx, table in enumerate(doc.tables, start=1):
        for r_idx, row in enumerate(table.rows, start=1):
            for c_idx, cell in enumerate(row.cells, start=1):
                for p in cell.paragraphs:
                    yield (f"Bảng {t_idx} (hàng {r_idx}, cột {c_idx})", "table", p)
    for s_idx, section in enumerate(doc.sections, start=1):
        for p in section.header.paragraphs:
            yield (f"Header trang {s_idx}", "header", p)
        for p in section.first_page_header.paragraphs:
            yield (f"Header trang đầu {s_idx}", "header_first_page", p)
        for p in section.footer.paragraphs:
            yield (f"Footer trang {s_idx}", "footer", p)
        for p in section.first_page_footer.paragraphs:
            yield (f"Footer trang đầu {s_idx}", "footer_first_page", p)


def _detect_doc_type(doc: Any, rules: RuleSet) -> Optional[str]:
    top_texts: list[str] = []
    if doc.tables:
        for row in doc.tables[0].rows:
            for cell in row.cells:
                for p in cell.paragraphs:
                    txt = p.text.strip()
                    if txt:
                        top_texts.append(txt)
    for p in doc.paragraphs[:_HEADER_SCAN_PARAGRAPH_LIMIT]:
        txt = p.text.strip()
        if txt:
            top_texts.append(txt)

    # 1. Dò theo ký hiệu trong dòng "Số: xx/KÝ_HIỆU"
    for text in top_texts:
        match = re.search(r"Số:\s*[^/\s]+/([A-Za-zÀ-ỹĐđ0-9-]+)", text, flags=re.IGNORECASE)
        if match:
            symbol = match.group(1).upper()
            tokens = re.split(r"[-_/]", symbol)
            for code, dt in rules.doc_types.items():
                abbr_upper = dt.abbreviation.upper()
                if abbr_upper in tokens or code in tokens:
                    return code

    # 2. Dò theo tên loại văn bản (5a)
    for text in top_texts:
        upper_text = text.strip().upper()
        for code, dt in rules.doc_types.items():
            if dt.ten_loai_text and upper_text == dt.ten_loai_text.upper():
                return code

    # 3. Dò Công văn (5b) theo "V/v"
    for text in top_texts:
        if re.match(r"^V/v\b", text.strip(), flags=re.IGNORECASE):
            if "CV" in rules.doc_types:
                return "CV"

    return None


def check_docx(
    docx_bytes: bytes,
    doc_type: Optional[str] = None,
    rules: Optional[RuleSet] = None,
) -> CheckReport:
    """
    Kiểm tra tính tuân thủ thể thức Nghị định 30/2020/NĐ-CP trên tập tin .docx (bytes).
    Thuần hàm — không đọc/ghi CSDL.
    """
    active_rules = rules or load_rules()
    doc = Document(io.BytesIO(docx_bytes))
    checker_cfg = active_rules.layout["checker"]
    margin_tol = float(checker_cfg["margin_tolerance_mm"])
    size_tol = float(checker_cfg["size_tolerance_pt"])
    ls_tol = float(checker_cfg["line_spacing_tolerance"])

    resolved_doc_type: Optional[str] = None
    if doc_type is not None and doc_type.strip():
        resolved_doc_type = active_rules.get_doc_type(doc_type).code
    else:
        resolved_doc_type = _detect_doc_type(doc, active_rules)

    issues: list[CheckIssue] = []

    # 1. Kiểm tra trang & lề (chung)
    section = doc.sections[0]
    page_rule = active_rules.page
    actual_w = round(float(section.page_width.mm), 1)
    actual_h = round(float(section.page_height.mm), 1)
    expected_w = page_rule.width_mm if page_rule.orientation == "portrait" else page_rule.height_mm
    expected_h = page_rule.height_mm if page_rule.orientation == "portrait" else page_rule.width_mm

    if abs(actual_w - expected_w) > margin_tol or abs(actual_h - expected_h) > margin_tol:
        issues.append(
            CheckIssue(
                rule_id=page_rule.rule_id,
                severity="error",
                title="Khổ giấy và hướng trang không đúng chuẩn A4",
                message_vi=f"Khổ trang tìm thấy {actual_w}x{actual_h} mm; yêu cầu {expected_w}x{expected_h} mm ({page_rule.size}, {page_rule.orientation}).",
                location="Trang 1",
                found=f"{actual_w}x{actual_h} mm",
                expected=f"{expected_w}x{expected_h} mm ({page_rule.orientation})",
                auto_fixable=True,
                location_type="page",
            )
        )

    actual_margins = {
        "top": round(float(section.top_margin.mm), 1),
        "bottom": round(float(section.bottom_margin.mm), 1),
        "left": round(float(section.left_margin.mm), 1),
        "right": round(float(section.right_margin.mm), 1),
    }
    margin_labels = {"top": "Lề trên", "bottom": "Lề dưới", "left": "Lề trái", "right": "Lề phải"}
    for side in ("top", "bottom", "left", "right"):
        low, high = getattr(page_rule.margins_mm, side)
        val = actual_margins[side]
        if val < low - margin_tol or val > high + margin_tol:
            meta = page_rule.margin_rules[side]
            issues.append(
                CheckIssue(
                    rule_id=meta.rule_id,
                    severity="error",
                    title=f"{margin_labels[side]} ngoài khoảng quy định",
                    message_vi=f"{margin_labels[side]} tìm thấy {val} mm; yêu cầu trong khoảng {low}–{high} mm.",
                    location="Thiết lập trang",
                    found=f"{val} mm",
                    expected=f"{low}–{high} mm",
                    auto_fixable=True,
                    location_type=f"margin_{side}",
                )
            )

    # 2. Kiểm tra phông chữ & màu chữ (chung)
    font_rule = active_rules.font
    expected_font = font_rule.name
    expected_color = font_rule.color.upper()

    if "Normal" in doc.styles:
        normal = doc.styles["Normal"]
        normal_font = normal.font.name
        rFonts = normal._element.get_or_add_rPr().find(qn("w:rFonts"))
        normal_ea = rFonts.get(qn("w:eastAsia")) if rFonts is not None else normal_font
        normal_color = (
            str(normal.font.color.rgb).upper()
            if normal.font.color is not None and normal.font.color.rgb is not None
            else None
        )
        if (
            (normal_font or "").lower() != expected_font.lower()
            or (normal_ea or "").lower() != expected_font.lower()
            or (normal_color is not None and normal_color != expected_color)
        ):
            issues.append(
                CheckIssue(
                    rule_id=font_rule.rule_id,
                    severity="error",
                    title="Style Normal chưa chuẩn phông/màu chữ",
                    message_vi=f"Style Normal tìm thấy phông '{normal_font or 'mặc định'}', màu '{normal_color or 'tự động'}'; yêu cầu phông '{expected_font}', màu '#{expected_color}'.",
                    location="Style Normal",
                    found=f"{normal_font or 'mặc định'} / #{normal_color or 'auto'}",
                    expected=f"{expected_font} / #{expected_color}",
                    auto_fixable=True,
                    location_type="style_normal",
                )
            )

    seen_font_locations: set[str] = set()
    for location, loc_type, paragraph in _iter_labeled_paragraphs(doc):
        if location in seen_font_locations:
            continue
        for run in paragraph.runs:
            if not run.text.strip() and "fldChar" not in run._r.xml:
                continue
            f_ascii, f_ea, f_cs = _effective_run_font_names(run, paragraph, doc)
            r_color = _effective_run_color_hex(run, paragraph, doc)
            wrong_font = any(
                (fname or "").lower() != expected_font.lower()
                for fname in (f_ascii, f_ea, f_cs)
            )
            wrong_color = r_color is not None and r_color != expected_color
            if wrong_font or wrong_color:
                seen_font_locations.add(location)
                issues.append(
                    CheckIssue(
                        rule_id=font_rule.rule_id,
                        severity="error",
                        title="Phông chữ hoặc màu chữ không đúng quy định",
                        message_vi=f"Tại {location}: tìm thấy phông '{f_ascii or 'chưa đặt'}' (eastAsia='{f_ea or 'chưa đặt'}'), màu '#{r_color or 'auto'}'; yêu cầu '{expected_font}', màu '#{expected_color}'.",
                        location=location,
                        found=f"{f_ascii or 'chưa đặt'} / #{r_color or 'auto'}",
                        expected=f"{expected_font} / #{expected_color}",
                        auto_fixable=True,
                        location_type=f"font_{loc_type}",
                    )
                )
                break

    # 3. Kiểm tra đánh số trang (chung)
    so_trang_rule = active_rules.elements["so_trang"]
    has_header_page = _container_has_page_field(section.header)
    has_first_header_page = (
        _container_has_page_field(section.first_page_header)
        if section.different_first_page_header_footer
        else has_header_page
    )
    show_first_allowed = bool(so_trang_rule.extra.get("show_on_first_page", False))

    if not has_header_page:
        issues.append(
            CheckIssue(
                rule_id=so_trang_rule.rule_id,
                severity="error",
                title="Thiếu đánh số trang tự động (field PAGE)",
                message_vi="Tại Header: không tìm thấy trường đánh số trang tự động (PAGE); yêu cầu đánh số trang đặt căn giữa ở đầu trang từ trang thứ 2.",
                location="Header",
                found="Không có field PAGE",
                expected="Field PAGE căn giữa ở đầu trang",
                auto_fixable=True,
                location_type="page_number_missing",
            )
        )
    else:
        if not show_first_allowed and (not section.different_first_page_header_footer or has_first_header_page):
            issues.append(
                CheckIssue(
                    rule_id=so_trang_rule.rule_id,
                    severity="error",
                    title="Trang đầu tiên đang hiển thị số trang",
                    message_vi="Tại Header trang 1: tìm thấy hiển thị số trang ở trang đầu tiên; yêu cầu bật different_first_page và ẩn số trang ở trang thứ nhất.",
                    location="Header trang 1",
                    found="Hiển thị số trang ở trang 1",
                    expected="Không hiển thị số trang ở trang 1",
                    auto_fixable=True,
                    location_type="page_number_first_page",
                )
            )
        for hp in section.header.paragraphs:
            if _paragraph_has_page_field(hp):
                if hp.alignment != WD_ALIGN_PARAGRAPH.CENTER:
                    issues.append(
                        CheckIssue(
                            rule_id=so_trang_rule.rule_id,
                            severity="warning",
                            title="Số trang chưa căn giữa",
                            message_vi=f"Tại Header: tìm thấy căn lề '{hp.alignment}'; yêu cầu căn giữa (center).",
                            location="Header",
                            found=str(hp.alignment),
                            expected="center",
                            auto_fixable=True,
                            location_type="page_number_align",
                        )
                    )
                break

    # 4. Kiểm tra thể thức nội dung văn bản chung (khi có đoạn văn nội dung)
    noi_dung_rule = active_rules.elements["noi_dung"]
    line_spacing_cfg = noi_dung_rule.extra["line_spacing"]
    indent_cfg = noi_dung_rule.extra["first_line_indent_mm"]

    # Thu thập danh sách tất cả đoạn (kèm vị trí) để kiểm tra thành phần đặc thù nếu biết doc_type
    header_left_ps: list[tuple[str, Any]] = []
    header_right_ps: list[tuple[str, Any]] = []
    sig_left_ps: list[tuple[str, Any]] = []
    sig_right_ps: list[tuple[str, Any]] = []
    sig_table_ref: Optional[Any] = None

    if doc.tables:
        first_tbl = doc.tables[0]
        if len(first_tbl.columns) >= 2:
            for idx, p in enumerate(first_tbl.cell(0, 0).paragraphs, start=1):
                header_left_ps.append((f"Bảng 1 (cột trái, dòng {idx})", p))
            for idx, p in enumerate(first_tbl.cell(0, 1).paragraphs, start=1):
                header_right_ps.append((f"Bảng 1 (cột phải, dòng {idx})", p))

        if len(doc.tables) >= 2 and len(doc.tables[-1].columns) >= 2:
            last_tbl = doc.tables[-1]
            last_text = " ".join(p.text for row in last_tbl.rows for c in row.cells for p in c.paragraphs)
            if "nơi nhận" in last_text.lower() or "lưu:" in last_text.lower() or len(last_tbl.rows) == 1:
                sig_table_ref = last_tbl
                t_num = len(doc.tables)
                for idx, p in enumerate(last_tbl.cell(0, 0).paragraphs, start=1):
                    sig_left_ps.append((f"Bảng {t_num} (cột trái, dòng {idx})", p))
                for idx, p in enumerate(last_tbl.cell(0, 1).paragraphs, start=1):
                    sig_right_ps.append((f"Bảng {t_num} (cột phải, dòng {idx})", p))

    # Kiểm tra chi tiết theo loại văn bản khi xác định được doc_type
    if resolved_doc_type is not None:
        dt_rule = active_rules.get_doc_type(resolved_doc_type)

        all_candidate_ps: list[tuple[str, Any]] = [
            *header_left_ps,
            *header_right_ps,
            *[(f"Đoạn {i}", p) for i, p in enumerate(doc.paragraphs, start=1)],
            *sig_left_ps,
            *sig_right_ps,
        ]

        # 4a. Quốc hiệu
        qh_rule = active_rules.elements["quoc_hieu"]
        qh_expected = str(qh_rule.extra.get("default_text", ""))
        qh_match = next(
            ((loc, p) for loc, p in all_candidate_ps if qh_expected.lower() in p.text.strip().lower()),
            None,
        )
        if qh_match is None:
            issues.append(
                CheckIssue(
                    rule_id=qh_rule.rule_id,
                    severity="error",
                    title="Thiếu Quốc hiệu",
                    message_vi=f"Không tìm thấy Quốc hiệu '{qh_expected}' ở phần đầu trang bên phải; yêu cầu đầy đủ Quốc hiệu in hoa, đậm.",
                    location="Bảng 1 (cột phải)",
                    found="Không tìm thấy",
                    expected=qh_expected,
                    auto_fixable=False,
                    location_type="quoc_hieu",
                )
            )
        else:
            loc, p = qh_match
            sz = _paragraph_font_size_pt(p, doc)
            if p.text.strip() != qh_expected or not _paragraph_is_bold(p):
                issues.append(
                    CheckIssue(
                        rule_id=qh_rule.rule_id,
                        severity="error",
                        title="Quốc hiệu chưa đúng chữ hoa hoặc chưa in đậm",
                        message_vi=f"Tại {loc}: tìm thấy '{p.text.strip()}' (bold={_paragraph_is_bold(p)}); yêu cầu '{qh_expected}' in hoa, đậm.",
                        location=loc,
                        found=p.text.strip(),
                        expected=f"{qh_expected} (in hoa, đậm)",
                        auto_fixable=False,
                        location_type="quoc_hieu_style",
                    )
                )
            if sz is not None and (sz < qh_rule.size_pt.min - size_tol or sz > qh_rule.size_pt.max + size_tol):
                issues.append(
                    CheckIssue(
                        rule_id=qh_rule.rule_id,
                        severity="warning",
                        title="Cỡ chữ Quốc hiệu ngoài khoảng quy định",
                        message_vi=f"Tại {loc}: cỡ chữ tìm thấy {sz} pt; yêu cầu {qh_rule.size_pt.min}–{qh_rule.size_pt.max} pt.",
                        location=loc,
                        found=f"{sz} pt",
                        expected=f"{qh_rule.size_pt.min}–{qh_rule.size_pt.max} pt",
                        auto_fixable=True,
                        location_type="quoc_hieu_size",
                    )
                )

        # 4b. Tiêu ngữ
        tn_rule = active_rules.elements["tieu_ngu"]
        tn_expected = str(tn_rule.extra.get("default_text", ""))
        tn_idx_match = next(
            ((idx, loc, p) for idx, (loc, p) in enumerate(all_candidate_ps) if "độc lập" in p.text.lower() and "hạnh phúc" in p.text.lower()),
            None,
        )
        if tn_idx_match is None:
            issues.append(
                CheckIssue(
                    rule_id=tn_rule.rule_id,
                    severity="error",
                    title="Thiếu Tiêu ngữ",
                    message_vi=f"Không tìm thấy Tiêu ngữ '{tn_expected}'; yêu cầu ghi đúng Tiêu ngữ in đậm và có đường kẻ ngang bên dưới.",
                    location="Bảng 1 (cột phải)",
                    found="Không tìm thấy",
                    expected=tn_expected,
                    auto_fixable=False,
                    location_type="tieu_ngu",
                )
            )
        else:
            idx, loc, p = tn_idx_match
            next_p = all_candidate_ps[idx + 1][1] if idx + 1 < len(all_candidate_ps) else None
            has_line = _paragraph_has_bottom_border(p) or (
                next_p is not None and not next_p.text.strip() and _paragraph_has_bottom_border(next_p)
            )
            if p.text.strip() != tn_expected or not _paragraph_is_bold(p) or not has_line:
                issues.append(
                    CheckIssue(
                        rule_id=tn_rule.rule_id,
                        severity="warning",
                        title="Tiêu ngữ chưa đúng hình thức hoặc thiếu đường kẻ ngang",
                        message_vi=f"Tại {loc}: tìm thấy '{p.text.strip()}' (bold={_paragraph_is_bold(p)}, gạch dưới={has_line}); yêu cầu '{tn_expected}', đậm và có gạch dưới.",
                        location=loc,
                        found=f"{p.text.strip()} (gạch dưới={has_line})",
                        expected=f"{tn_expected} (đậm, có gạch dưới)",
                        auto_fixable=False,
                        location_type="tieu_ngu_style",
                    )
                )

        # 4c. Tên cơ quan ban hành & Số, ký hiệu
        co_quan_rule = active_rules.elements["co_quan"]
        so_rule = active_rules.elements["so_ky_hieu"]
        so_pattern = re.compile(str(checker_cfg["so_ky_hieu_pattern"]))
        min_two_digits = int(checker_cfg["min_two_digit_value"])

        so_match = next(
            ((loc, p) for loc, p in all_candidate_ps if p.text.strip().lower().startswith("số:")),
            None,
        )
        if so_match is None:
            issues.append(
                CheckIssue(
                    rule_id=so_rule.rule_id,
                    severity="error",
                    title="Thiếu dòng Số, ký hiệu văn bản",
                    message_vi="Không tìm thấy dòng 'Số: .../...'; yêu cầu ghi theo mẫu 'Số: xx/KÝ_HIỆU'.",
                    location="Bảng 1 (cột trái)",
                    found="Không tìm thấy",
                    expected="Số: xx/KÝ_HIỆU",
                    auto_fixable=False,
                    location_type="so_ky_hieu",
                )
            )
        else:
            loc, p = so_match
            so_text = p.text.strip()
            num_check = re.match(r"^Số:\s*(\d+)/", so_text)
            if not so_pattern.match(so_text) or (
                num_check and int(num_check.group(1)) < min_two_digits and len(num_check.group(1)) < 2
            ):
                issues.append(
                    CheckIssue(
                        rule_id=so_rule.rule_id,
                        severity="error",
                        title="Số, ký hiệu không đúng mẫu quy định",
                        message_vi=f"Tại {loc}: tìm thấy '{so_text}'; yêu cầu khớp mẫu 'Số: xx/KÝ_HIỆU' với số nhỏ hơn 10 có số 0 đứng trước.",
                        location=loc,
                        found=so_text,
                        expected="Số: 0x/KÝ_HIỆU",
                        auto_fixable=False,
                        location_type="so_ky_hieu_format",
                    )
                )

        # Kiểm tra cơ quan ban hành trong cột trái đầu trang
        org_candidates = [
            (loc, p)
            for loc, p in header_left_ps
            if p.text.strip()
            and not p.text.strip().lower().startswith("số:")
            and not p.text.strip().lower().startswith("v/v")
        ]
        if not org_candidates:
            issues.append(
                CheckIssue(
                    rule_id=co_quan_rule.rule_id,
                    severity="error",
                    title="Thiếu tên cơ quan ban hành văn bản",
                    message_vi="Tại Bảng 1 (cột trái): không tìm thấy tên cơ quan ban hành; yêu cầu tên cơ quan IN HOA, đậm.",
                    location="Bảng 1 (cột trái)",
                    found="Không tìm thấy",
                    expected="TÊN CƠ QUAN BAN HÀNH (in hoa, đậm)",
                    auto_fixable=False,
                    location_type="co_quan",
                )
            )
        else:
            loc, p = org_candidates[-1]
            txt = p.text.strip()
            if txt != txt.upper() or not _paragraph_is_bold(p):
                issues.append(
                    CheckIssue(
                        rule_id=co_quan_rule.rule_id,
                        severity="error",
                        title="Tên cơ quan ban hành chưa in hoa hoặc chưa đậm",
                        message_vi=f"Tại {loc}: tìm thấy '{txt}' (bold={_paragraph_is_bold(p)}); yêu cầu viết IN HOA và đậm.",
                        location=loc,
                        found=txt,
                        expected=f"{txt.upper()} (in đậm)",
                        auto_fixable=False,
                        location_type="co_quan_style",
                    )
                )

        # 4d. Địa danh, ngày tháng năm
        dd_rule = active_rules.elements["dia_danh_ngay"]
        date_regex = re.compile(str(checker_cfg["date_extract_pattern"]), flags=re.IGNORECASE)
        padded_months = {int(m) for m in checker_cfg["padded_months"]}
        date_match = next(
            ((loc, p, date_regex.search(p.text)) for loc, p in all_candidate_ps if date_regex.search(p.text)),
            None,
        )
        if date_match is None:
            issues.append(
                CheckIssue(
                    rule_id=dd_rule.rule_id,
                    severity="error",
                    title="Thiếu địa danh và ngày tháng ban hành",
                    message_vi="Không tìm thấy dòng địa danh, ngày ... tháng ... năm ...; yêu cầu ghi đúng mẫu và in nghiêng.",
                    location="Bảng 1 (cột phải)",
                    found="Không tìm thấy",
                    expected="Địa danh, ngày dd tháng mm năm yyyy (in nghiêng)",
                    auto_fixable=False,
                    location_type="dia_danh_ngay",
                )
            )
        else:
            loc, p, m = date_match
            raw_day, raw_month, _raw_year = m.group(1), m.group(2), m.group(3)
            needs_day_pad = int(raw_day) < min_two_digits and len(raw_day) < 2
            needs_month_pad = int(raw_month) in padded_months and len(raw_month) < 2
            if needs_day_pad or needs_month_pad:
                issues.append(
                    CheckIssue(
                        rule_id=dd_rule.rule_id,
                        severity="warning",
                        title="Ngày hoặc tháng chưa thêm số 0 phía trước theo NĐ30",
                        message_vi=f"Tại {loc}: tìm thấy '{m.group(0)}'; yêu cầu ngày < 10 và tháng 1, 2 phải ghi thêm số 0 (ví dụ ngày 05 tháng 01).",
                        location=loc,
                        found=m.group(0),
                        expected=f"ngày {int(raw_day):02d} tháng {int(raw_month):02d if int(raw_month) in padded_months else int(raw_month)} năm {_raw_year}",
                        auto_fixable=True,
                        location_type="dia_danh_ngay_pad",
                    )
                )
            if not _paragraph_is_italic(p):
                issues.append(
                    CheckIssue(
                        rule_id=dd_rule.rule_id,
                        severity="warning",
                        title="Địa danh, ngày tháng chưa đặt kiểu chữ nghiêng",
                        message_vi=f"Tại {loc}: tìm thấy chữ đứng; yêu cầu in nghiêng theo Phụ lục I mục 4.",
                        location=loc,
                        found="Chữ đứng",
                        expected="Chữ nghiêng (italic)",
                        auto_fixable=True,
                        location_type="dia_danh_ngay_italic",
                    )
                )

        # 4e. Tên loại & Trích yếu
        ten_loai_rule = active_rules.elements["ten_loai"]
        trich_yeu_rule = active_rules.elements["trich_yeu"]
        if dt_rule.trich_yeu_style == "5a":
            tl_match = next(
                (
                    (idx, p)
                    for idx, p in enumerate(doc.paragraphs)
                    if p.text.strip().upper() == dt_rule.ten_loai_text.upper()
                ),
                None,
            )
            if tl_match is None:
                issues.append(
                    CheckIssue(
                        rule_id=ten_loai_rule.rule_id,
                        severity="error",
                        title="Thiếu Tên loại văn bản",
                        message_vi=f"Không tìm thấy tên loại văn bản '{dt_rule.ten_loai_text}'; yêu cầu viết IN HOA, đậm, căn giữa.",
                        location="Phần tiêu đề văn bản",
                        found="Không tìm thấy",
                        expected=dt_rule.ten_loai_text,
                        auto_fixable=False,
                        location_type="ten_loai",
                    )
                )
            else:
                tl_idx, tl_p = tl_match
                loc = f"Đoạn {tl_idx + 1}"
                if tl_p.alignment != WD_ALIGN_PARAGRAPH.CENTER or not _paragraph_is_bold(tl_p):
                    issues.append(
                        CheckIssue(
                            rule_id=ten_loai_rule.rule_id,
                            severity="warning",
                            title="Tên loại văn bản chưa căn giữa hoặc chưa đậm",
                            message_vi=f"Tại {loc}: tìm thấy căn lề '{tl_p.alignment}', đậm={_paragraph_is_bold(tl_p)}; yêu cầu căn giữa, in đậm.",
                            location=loc,
                            found=f"align={tl_p.alignment}, bold={_paragraph_is_bold(tl_p)}",
                            expected="center, bold=True",
                            auto_fixable=True,
                            location_type="ten_loai_style",
                        )
                    )
                # Đoạn tiếp theo là trích yếu 5a
                ty_p = next((p for p in doc.paragraphs[tl_idx + 1 :] if p.text.strip()), None)
                if ty_p is None:
                    issues.append(
                        CheckIssue(
                            rule_id=trich_yeu_rule.rule_id,
                            severity="error",
                            title="Thiếu Trích yếu nội dung văn bản",
                            message_vi="Không tìm thấy dòng trích yếu ngay dưới tên loại văn bản.",
                            location="Phần tiêu đề văn bản",
                            found="Không tìm thấy",
                            expected="Trích yếu nội dung (cỡ 13–14, đậm, căn giữa)",
                            auto_fixable=False,
                            location_type="trich_yeu",
                        )
                    )
                else:
                    if ty_p.alignment != WD_ALIGN_PARAGRAPH.CENTER or not _paragraph_is_bold(ty_p):
                        issues.append(
                            CheckIssue(
                                rule_id=trich_yeu_rule.rule_id,
                                severity="warning",
                                title="Trích yếu nội dung chưa căn giữa hoặc chưa đậm",
                                message_vi=f"Tại Trích yếu: tìm thấy align={ty_p.alignment}, bold={_paragraph_is_bold(ty_p)}; yêu cầu căn giữa và in đậm.",
                                location="Trích yếu",
                                found=f"align={ty_p.alignment}, bold={_paragraph_is_bold(ty_p)}",
                                expected="center, bold=True",
                                auto_fixable=True,
                                location_type="trich_yeu_style",
                            )
                        )
        elif dt_rule.trich_yeu_style == "5b":
            prefix = dt_rule.trich_yeu_prefix or "V/v "
            vv_match = next(
                (
                    (loc, p)
                    for loc, p in all_candidate_ps
                    if p.text.strip().lower().startswith(prefix.strip().lower())
                ),
                None,
            )
            if vv_match is None:
                issues.append(
                    CheckIssue(
                        rule_id=trich_yeu_rule.rule_id,
                        severity="error",
                        title="Công văn thiếu trích yếu 'V/v ...'",
                        message_vi="Không tìm thấy trích yếu bắt đầu bằng 'V/v ' dưới Số, ký hiệu; yêu cầu có trích yếu kiểu 5b.",
                        location="Bảng 1 (cột trái)",
                        found="Không tìm thấy 'V/v ...'",
                        expected="V/v <nội dung trích yếu>",
                        auto_fixable=False,
                        location_type="trich_yeu",
                    )
                )

        # 4f. Khối ký & Nơi nhận
        nn_rule = active_rules.elements["noi_nhan"]
        cv_rule = active_rules.elements["chuc_vu_ky"]
        ht_rule = active_rules.elements["ho_ten_ky"]
        allowed_qh = {q.upper() for q in active_rules.layout["quyen_han_ky"]["allowed"]}

        nn_text_joined = "\n".join(p.text.strip() for _, p in (sig_left_ps or all_candidate_ps))
        if "nơi nhận:" not in nn_text_joined.lower():
            issues.append(
                CheckIssue(
                    rule_id=nn_rule.rule_id,
                    severity="error",
                    title="Thiếu mục Nơi nhận",
                    message_vi="Không tìm thấy mục 'Nơi nhận:' ở khối cuối văn bản; yêu cầu liệt kê nơi nhận và dòng lưu.",
                    location="Khối ký (cột trái)",
                    found="Không tìm thấy 'Nơi nhận:'",
                    expected="Nơi nhận: (nghiêng, đậm, cỡ 12)",
                    auto_fixable=False,
                    location_type="noi_nhan",
                )
            )
        if not re.search(r"lưu:\s*vt", nn_text_joined, flags=re.IGNORECASE):
            issues.append(
                CheckIssue(
                    rule_id=nn_rule.rule_id,
                    severity="warning",
                    title="Thiếu dòng 'Lưu: VT' trong Nơi nhận",
                    message_vi="Trong mục Nơi nhận chưa tìm thấy dòng '- Lưu: VT...'; yêu cầu kết thúc danh sách nơi nhận bằng '- Lưu: VT, ...'.",
                    location="Khối ký (cột trái)",
                    found="Không có 'Lưu: VT'",
                    expected="- Lưu: VT, ...",
                    auto_fixable=False,
                    location_type="noi_nhan_luu",
                )
            )

        if sig_right_ps:
            non_empty_right = [(loc, p) for loc, p in sig_right_ps if p.text.strip()]
            if len(non_empty_right) < 2:
                issues.append(
                    CheckIssue(
                        rule_id=cv_rule.rule_id,
                        severity="error",
                        title="Thiếu thông tin chức vụ hoặc họ tên người ký",
                        message_vi=f"Tại khối ký bên phải: tìm thấy {len(non_empty_right)} dòng; yêu cầu đầy đủ chức vụ người ký (IN HOA, đậm) và họ tên người ký (đậm).",
                        location="Khối ký (cột phải)",
                        found=f"{len(non_empty_right)} dòng",
                        expected="Chức vụ ký và Họ tên ký",
                        auto_fixable=False,
                        location_type="signature_incomplete",
                    )
                )
            else:
                first_loc, first_p = non_empty_right[0]
                first_txt = first_p.text.strip()
                if re.match(r"^(TM|KT|TL|TUQ)\.?$", first_txt, flags=re.IGNORECASE):
                    norm_qh = first_txt.upper() if first_txt.endswith(".") else f"{first_txt.upper()}."
                    if norm_qh not in allowed_qh or not _paragraph_is_bold(first_p):
                        issues.append(
                            CheckIssue(
                                rule_id=cv_rule.rule_id,
                                severity="warning",
                                title="Viết tắt quyền hạn ký chưa chuẩn",
                                message_vi=f"Tại {first_loc}: tìm thấy '{first_txt}'; yêu cầu dùng một trong {sorted(allowed_qh)} viết hoa, đậm.",
                                location=first_loc,
                                found=first_txt,
                                expected="/".join(sorted(allowed_qh)),
                                auto_fixable=False,
                                location_type="quyen_han_ky",
                            )
                        )
                    cv_candidates = non_empty_right[1:-1]
                else:
                    cv_candidates = non_empty_right[:-1]

                for cv_loc, cv_p in cv_candidates:
                    cv_txt = cv_p.text.strip()
                    if cv_txt != cv_txt.upper() or not _paragraph_is_bold(cv_p):
                        issues.append(
                            CheckIssue(
                                rule_id=cv_rule.rule_id,
                                severity="error",
                                title="Chức vụ người ký chưa in hoa hoặc chưa đậm",
                                message_vi=f"Tại {cv_loc}: tìm thấy '{cv_txt}' (bold={_paragraph_is_bold(cv_p)}); yêu cầu viết IN HOA, đậm.",
                                location=cv_loc,
                                found=cv_txt,
                                expected=f"{cv_txt.upper()} (in đậm)",
                                auto_fixable=False,
                                location_type="chuc_vu_ky",
                            )
                        )

                ht_loc, ht_p = non_empty_right[-1]
                if not _paragraph_is_bold(ht_p):
                    issues.append(
                        CheckIssue(
                            rule_id=ht_rule.rule_id,
                            severity="warning",
                            title="Họ tên người ký chưa in đậm",
                            message_vi=f"Tại {ht_loc}: tìm thấy họ tên '{ht_p.text.strip()}' không in đậm; yêu cầu in đậm.",
                            location=ht_loc,
                            found="Không in đậm",
                            expected="In đậm",
                            auto_fixable=True,
                            location_type="ho_ten_ky",
                        )
                    )

            if sig_table_ref is not None:
                trPr = sig_table_ref.rows[0]._tr.trPr
                has_cant_split = trPr is not None and trPr.find(qn("w:cantSplit")) is not None
                if not has_cant_split:
                    issues.append(
                        CheckIssue(
                            rule_id=cv_rule.rule_id,
                            severity="warning",
                            title="Khối ký chưa được giữ liền trang (cantSplit)",
                            message_vi="Tại bảng khối ký: chưa đặt cantSplit; có nguy cơ tách riêng chữ ký sang trang khác.",
                            location="Khối ký",
                            found="Chưa bật cantSplit",
                            expected="Bật cantSplit + keep_with_next",
                            auto_fixable=True,
                            location_type="signature_keep_together",
                        )
                    )

        # 4g. Kiểm tra các thành phần nội dung bắt buộc theo loại văn bản
        full_text_lower = "\n".join(p.text for _, _, p in _iter_labeled_paragraphs(doc)).lower()
        if resolved_doc_type == "QD":
            if "căn cứ" not in full_text_lower:
                issues.append(
                    CheckIssue(
                        rule_id=dt_rule.rule_id,
                        severity="warning",
                        title="Quyết định thiếu phần Căn cứ ban hành",
                        message_vi="Quyết định chưa tìm thấy mục 'Căn cứ ...'; yêu cầu bổ sung căn cứ pháp lý trước phần Điều.",
                        location="Nội dung Quyết định",
                        found="Thiếu 'Căn cứ'",
                        expected="Có ít nhất 1 dòng 'Căn cứ ...'",
                        auto_fixable=False,
                        location_type="doctype_can_cu",
                    )
                )
            if not re.search(r"\bđiều\s+1\b", full_text_lower):
                issues.append(
                    CheckIssue(
                        rule_id=dt_rule.rule_id,
                        severity="warning",
                        title="Quyết định thiếu các Điều",
                        message_vi="Quyết định chưa tìm thấy 'Điều 1'; yêu cầu trình bày nội dung theo các Điều.",
                        location="Nội dung Quyết định",
                        found="Thiếu 'Điều 1'",
                        expected="Có các Điều (Điều 1, Điều 2, ...)",
                        auto_fixable=False,
                        location_type="doctype_dieu",
                    )
                )
        elif resolved_doc_type == "CV":
            if "kính gửi" not in full_text_lower:
                issues.append(
                    CheckIssue(
                        rule_id=dt_rule.rule_id,
                        severity="warning",
                        title="Công văn thiếu mục Kính gửi",
                        message_vi="Công văn chưa tìm thấy mục 'Kính gửi:'; yêu cầu bổ sung nơi kính gửi.",
                        location="Nội dung Công văn",
                        found="Thiếu 'Kính gửi:'",
                        expected="Kính gửi: <đơn vị/cá nhân>",
                        auto_fixable=False,
                        location_type="doctype_kinh_gui",
                    )
                )

    # 5. Kiểm tra định dạng đoạn văn nội dung (cỡ chữ, giãn dòng, thụt lề, khoảng cách đoạn)
    skip_prefixes = ("cộng hòa", "độc lập", "số:", "kính gửi:", "v/v")
    for idx, p in enumerate(doc.paragraphs, start=1):
        txt = p.text.strip()
        if not txt:
            continue
        if txt.lower().startswith(skip_prefixes):
            continue
        if resolved_doc_type is not None:
            dt_rule = active_rules.get_doc_type(resolved_doc_type)
            if dt_rule.ten_loai_text and txt.upper() == dt_rule.ten_loai_text.upper():
                continue
        loc = f"Đoạn {idx}"
        sz = _paragraph_font_size_pt(p, doc)
        if sz is not None and (
            sz < noi_dung_rule.size_pt.min - size_tol or sz > noi_dung_rule.size_pt.max + size_tol
        ):
            issues.append(
                CheckIssue(
                    rule_id=noi_dung_rule.rule_id,
                    severity="warning",
                    title="Cỡ chữ đoạn nội dung ngoài khoảng 13–14 pt",
                    message_vi=f"Tại {loc}: cỡ chữ tìm thấy {sz} pt; yêu cầu {noi_dung_rule.size_pt.min}–{noi_dung_rule.size_pt.max} pt.",
                    location=loc,
                    found=f"{sz} pt",
                    expected=f"{noi_dung_rule.size_pt.min}–{noi_dung_rule.size_pt.max} pt",
                    auto_fixable=True,
                    location_type="body_size",
                )
            )
            break

    for idx, p in enumerate(doc.paragraphs, start=1):
        txt = p.text.strip()
        if not txt or txt.lower().startswith(skip_prefixes):
            continue
        loc = f"Đoạn {idx}"
        pf = p.paragraph_format
        if pf.line_spacing is not None and isinstance(pf.line_spacing, (int, float)):
            ls_val = float(pf.line_spacing)
            if ls_val < float(line_spacing_cfg["min"]) - ls_tol or ls_val > float(line_spacing_cfg["max"]) + ls_tol:
                issues.append(
                    CheckIssue(
                        rule_id=noi_dung_rule.rule_id,
                        severity="warning",
                        title="Giãn dòng ngoài khoảng quy định",
                        message_vi=f"Tại {loc}: giãn dòng tìm thấy {ls_val}; yêu cầu {line_spacing_cfg['min']}–{line_spacing_cfg['max']}.",
                        location=loc,
                        found=f"{ls_val}",
                        expected=f"{line_spacing_cfg['min']}–{line_spacing_cfg['max']}",
                        auto_fixable=True,
                        location_type="body_line_spacing",
                    )
                )
                break

        if pf.space_after is not None and float(pf.space_after.pt) < noi_dung_rule.space_after_pt - size_tol:
            if (
                not _paragraph_is_bold(p)
                and not txt.startswith("- ")
                and not txt.lower().startswith("căn cứ")
            ):
                found_sa = round(float(pf.space_after.pt), 1)
                issues.append(
                    CheckIssue(
                        rule_id=noi_dung_rule.rule_id,
                        severity="info",
                        title="Khoảng cách sau đoạn nhỏ hơn mức khuyến nghị",
                        message_vi=f"Tại {loc}: khoảng cách đoạn tìm thấy {found_sa} pt; yêu cầu tối thiểu {noi_dung_rule.space_after_pt} pt.",
                        location=loc,
                        found=f"{found_sa} pt",
                        expected=f">= {noi_dung_rule.space_after_pt} pt",
                        auto_fixable=True,
                        location_type="body_space_after",
                    )
                )
                break

        if pf.first_line_indent is not None:
            indent_mm = round(float(pf.first_line_indent.mm), 1)
            if indent_mm > 0 and (
                indent_mm < float(indent_cfg["min"]) - margin_tol
                or indent_mm > float(indent_cfg["max"]) + margin_tol
            ):
                issues.append(
                    CheckIssue(
                        rule_id=noi_dung_rule.rule_id,
                        severity="info",
                        title="Thụt đầu dòng ngoài khoảng 10–12,7 mm",
                        message_vi=f"Tại {loc}: thụt đầu dòng tìm thấy {indent_mm} mm; yêu cầu {indent_cfg['min']}–{indent_cfg['max']} mm.",
                        location=loc,
                        found=f"{indent_mm} mm",
                        expected=f"{indent_cfg['min']}–{indent_cfg['max']} mm",
                        auto_fixable=True,
                        location_type="body_indent",
                    )
                )
                break

    score, counts = _calculate_score(issues, active_rules)
    grade = _compute_grade(score, active_rules)
    return CheckReport(
        rule_set_version=active_rules.rule_set_version,
        score=score,
        grade=grade,
        counts=counts,
        issues=tuple(issues),
        detected_doc_type=resolved_doc_type,
    )


def _set_run_rfonts_and_black(run: Any, font_name: str, color_hex: str) -> None:
    run.font.name = font_name
    run.font.color.rgb = RGBColor.from_string(color_hex)
    rPr = run._r.get_or_add_rPr()
    rFonts = rPr.find(qn("w:rFonts"))
    if rFonts is None:
        rFonts = OxmlElement("w:rFonts")
        rPr.insert(0, rFonts)
    for attr in ("ascii", "hAnsi", "cs", "eastAsia"):
        rFonts.set(qn(f"w:{attr}"), font_name)
    for theme_attr in ("asciiTheme", "hAnsiTheme", "cstheme", "eastAsiaTheme"):
        q_attr = qn(f"w:{theme_attr}")
        if q_attr in rFonts.attrib:
            del rFonts.attrib[q_attr]


def _set_style_rfonts_and_black(style: Any, font_name: str, color_hex: str) -> None:
    style_font = getattr(style, "font", None)
    if style_font is not None:
        style_font.name = font_name
        style_font.color.rgb = RGBColor.from_string(color_hex)
    if hasattr(style, "_element"):
        rPr = style._element.get_or_add_rPr()
        rFonts = rPr.find(qn("w:rFonts"))
        if rFonts is None:
            rFonts = OxmlElement("w:rFonts")
            rPr.insert(0, rFonts)
        for attr in ("ascii", "hAnsi", "cs", "eastAsia"):
            rFonts.set(qn(f"w:{attr}"), font_name)
        for theme_attr in ("asciiTheme", "hAnsiTheme", "cstheme", "eastAsiaTheme"):
            q_attr = qn(f"w:{theme_attr}")
            if q_attr in rFonts.attrib:
                del rFonts.attrib[q_attr]


def _clear_page_fields_in_container(container: Any) -> None:
    for p in container.paragraphs:
        if _paragraph_has_page_field(p):
            p.text = ""
            p._p.clear_content()


def _ensure_centered_page_field(header: Any, rules: RuleSet) -> None:
    so_trang_rule = rules.elements["so_trang"]
    header.is_linked_to_previous = False
    if not _container_has_page_field(header):
        hp = header.paragraphs[0] if header.paragraphs else header.add_paragraph()
        hp.text = ""
        hp.alignment = WD_ALIGN_PARAGRAPH.CENTER
        hp.paragraph_format.first_line_indent = Mm(_ZERO_BORDER)
        hp.paragraph_format.space_before = Pt(_ZERO_BORDER)
        hp.paragraph_format.space_after = Pt(so_trang_rule.space_after_pt)
        for tag, attrs, text in (
            ("w:fldChar", {"w:fldCharType": "begin"}, None),
            ("w:instrText", {"xml:space": "preserve"}, " PAGE "),
            ("w:fldChar", {"w:fldCharType": "separate"}, None),
            ("w:fldChar", {"w:fldCharType": "end"}, None),
        ):
            run = hp.add_run()
            _set_run_rfonts_and_black(run, rules.font.name, rules.font.color)
            run.font.size = Pt(so_trang_rule.size_pt.default)
            run.bold = so_trang_rule.bold
            run.italic = so_trang_rule.italic
            el = OxmlElement(tag)
            for attr_key, attr_val in attrs.items():
                if attr_key.startswith("xml:"):
                    el.set(f"{{http://www.w3.org/XML/1998/namespace}}{attr_key.split(':', 1)[1]}", attr_val)
                else:
                    el.set(qn(attr_key), attr_val)
            if text is not None:
                el.text = text
            run._r.append(el)
    else:
        for hp in header.paragraphs:
            if _paragraph_has_page_field(hp):
                hp.alignment = WD_ALIGN_PARAGRAPH.CENTER
                for run in hp.runs:
                    _set_run_rfonts_and_black(run, rules.font.name, rules.font.color)
                    run.font.size = Pt(so_trang_rule.size_pt.default)


def _pad_date_text_in_paragraph(
    paragraph: Any,
    date_regex: re.Pattern[str],
    padded_months: set[int],
    min_two_digits: int,
) -> bool:
    changed = False
    for run in paragraph.runs:
        if not run.text:
            continue
        m = date_regex.search(run.text)
        if not m:
            continue
        d_int = int(m.group(1))
        m_int = int(m.group(2))
        y_str = m.group(3)
        new_d = f"{d_int:02d}" if d_int < min_two_digits else str(d_int)
        new_m = f"{m_int:02d}" if m_int in padded_months else str(m_int)
        replacement = f"ngày {new_d} tháng {new_m} năm {y_str}"
        if replacement != m.group(0):
            run.text = run.text[: m.start()] + replacement + run.text[m.end() :]
            changed = True
    return changed


def autofix_docx(
    docx_bytes: bytes,
    issues: Union[Sequence[CheckIssue], Sequence[Mapping[str, Any]], CheckReport],
    rules: Optional[RuleSet] = None,
) -> tuple[bytes, list[str], list[str]]:
    """
    Tự động sửa các lỗi có auto_fixable=True và an toàn về hình thức (A4, lề, phông/màu,
    cỡ chữ trong khoảng, thụt đầu dòng, giãn dòng, số trang, số 0 đầu ngày/tháng).
    Không sửa đổi câu chữ nội dung. Trả (docx_bytes_mới, fixed_ids, skipped_ids).
    """
    active_rules = rules or load_rules()
    issue_seq = issues.issues if isinstance(issues, CheckReport) else issues

    fixable_ids: set[str] = set()
    fixed_ids: list[str] = []
    skipped_ids: list[str] = []

    for item in issue_seq:
        rid = item.rule_id if isinstance(item, CheckIssue) else str(item["rule_id"])
        can_fix = bool(item.auto_fixable if isinstance(item, CheckIssue) else item.get("auto_fixable", False))
        if can_fix:
            fixable_ids.add(rid)
        else:
            if rid not in skipped_ids:
                skipped_ids.append(rid)

    if not fixable_ids:
        return docx_bytes, fixed_ids, skipped_ids

    doc = Document(io.BytesIO(docx_bytes))
    section = doc.sections[0]
    page_rule = active_rules.page
    checker_cfg = active_rules.layout["checker"]

    def _mark_fixed(rid: str) -> None:
        if rid in fixable_ids and rid not in fixed_ids:
            fixed_ids.append(rid)

    # 1. Khổ giấy & hướng trang
    if page_rule.rule_id in fixable_ids:
        if page_rule.orientation == "landscape":
            section.orientation = WD_ORIENT.LANDSCAPE
            section.page_width = Mm(page_rule.height_mm)
            section.page_height = Mm(page_rule.width_mm)
        else:
            section.orientation = WD_ORIENT.PORTRAIT
            section.page_width = Mm(page_rule.width_mm)
            section.page_height = Mm(page_rule.height_mm)
        _mark_fixed(page_rule.rule_id)

    # 2. Lề trang
    margin_attr_map = {
        "top": "top_margin",
        "bottom": "bottom_margin",
        "left": "left_margin",
        "right": "right_margin",
    }
    for side, attr_name in margin_attr_map.items():
        rid = page_rule.margin_rules[side].rule_id
        if rid in fixable_ids:
            setattr(section, attr_name, Mm(getattr(page_rule.default_margins_mm, side)))
            _mark_fixed(rid)

    # 3. Phông chữ & màu chữ toàn văn bản
    font_rule = active_rules.font
    if font_rule.rule_id in fixable_ids:
        for style in doc.styles:
            if style.type in {WD_STYLE_TYPE.PARAGRAPH, WD_STYLE_TYPE.CHARACTER, WD_STYLE_TYPE.TABLE}:
                _set_style_rfonts_and_black(style, font_rule.name, font_rule.color)
        for _, _, paragraph in _iter_labeled_paragraphs(doc):
            for run in paragraph.runs:
                _set_run_rfonts_and_black(run, font_rule.name, font_rule.color)
        _mark_fixed(font_rule.rule_id)

    # 4. Số trang & ẩn số trang ở trang 1
    so_trang_rule = active_rules.elements["so_trang"]
    if so_trang_rule.rule_id in fixable_ids:
        show_on_first = bool(so_trang_rule.extra.get("show_on_first_page", False))
        section.different_first_page_header_footer = not show_on_first
        if not show_on_first:
            _clear_page_fields_in_container(section.first_page_header)
        _ensure_centered_page_field(section.header, active_rules)
        _mark_fixed(so_trang_rule.rule_id)

    # 5. Ngày tháng: số 0 đầu ngày/tháng & in nghiêng
    dd_rule = active_rules.elements["dia_danh_ngay"]
    if dd_rule.rule_id in fixable_ids:
        date_regex = re.compile(str(checker_cfg["date_extract_pattern"]), flags=re.IGNORECASE)
        padded_months = {int(m) for m in checker_cfg["padded_months"]}
        min_two_digits = int(checker_cfg["min_two_digit_value"])
        for _, _, paragraph in _iter_labeled_paragraphs(doc):
            if date_regex.search(paragraph.text):
                _pad_date_text_in_paragraph(paragraph, date_regex, padded_months, min_two_digits)
                for run in paragraph.runs:
                    if run.text.strip():
                        run.italic = dd_rule.italic
                _mark_fixed(dd_rule.rule_id)

    # 6. Nội dung: cỡ chữ, thụt đầu dòng, giãn dòng, khoảng cách đoạn
    noi_dung_rule = active_rules.elements["noi_dung"]
    if noi_dung_rule.rule_id in fixable_ids:
        size_tol = float(checker_cfg["size_tolerance_pt"])
        margin_tol = float(checker_cfg["margin_tolerance_mm"])
        ls_tol = float(checker_cfg["line_spacing_tolerance"])
        ls_cfg = noi_dung_rule.extra["line_spacing"]
        indent_cfg = noi_dung_rule.extra["first_line_indent_mm"]
        skip_prefixes = ("cộng hòa", "độc lập", "số:", "kính gửi:", "v/v")

        for p in doc.paragraphs:
            txt = p.text.strip()
            if not txt or txt.lower().startswith(skip_prefixes):
                continue
            for run in p.runs:
                if run.font.size is not None:
                    sz = float(run.font.size.pt)
                    if sz < noi_dung_rule.size_pt.min - size_tol or sz > noi_dung_rule.size_pt.max + size_tol:
                        run.font.size = Pt(noi_dung_rule.size_pt.default)
            pf = p.paragraph_format
            if pf.line_spacing is not None and isinstance(pf.line_spacing, (int, float)):
                ls_val = float(pf.line_spacing)
                if ls_val < float(ls_cfg["min"]) - ls_tol or ls_val > float(ls_cfg["max"]) + ls_tol:
                    pf.line_spacing = float(ls_cfg["default"])
            if pf.space_after is not None and float(pf.space_after.pt) < noi_dung_rule.space_after_pt - size_tol:
                pf.space_after = Pt(noi_dung_rule.space_after_pt)
            if pf.first_line_indent is not None:
                indent_mm = float(pf.first_line_indent.mm)
                if indent_mm > 0 and (
                    indent_mm < float(indent_cfg["min"]) - margin_tol
                    or indent_mm > float(indent_cfg["max"]) + margin_tol
                ):
                    pf.first_line_indent = Mm(float(indent_cfg["default"]))
        _mark_fixed(noi_dung_rule.rule_id)

    # 7. Các thành phần đầu trang / tiêu đề / khối ký có auto_fixable=True (cỡ chữ, căn lề, đậm)
    element_fix_targets = (
        ("quoc_hieu", lambda p: "cộng hòa xã hội" in p.text.lower()),
        ("ten_loai", lambda p: p.alignment != WD_ALIGN_PARAGRAPH.CENTER and p.text.strip() == p.text.strip().upper()),
    )
    for elem_key, _pred in element_fix_targets:
        elem_rule = active_rules.elements[elem_key]
        if elem_rule.rule_id in fixable_ids:
            size_tol = float(checker_cfg["size_tolerance_pt"])
            for _, _, p in _iter_labeled_paragraphs(doc):
                if elem_key == "quoc_hieu" and "cộng hòa xã hội" in p.text.lower():
                    for r in p.runs:
                        if r.font.size is not None:
                            sz = float(r.font.size.pt)
                            if sz < elem_rule.size_pt.min - size_tol or sz > elem_rule.size_pt.max + size_tol:
                                r.font.size = Pt(elem_rule.size_pt.default)
                    _mark_fixed(elem_rule.rule_id)

    if active_rules.elements["chuc_vu_ky"].rule_id in fixable_ids and len(doc.tables) >= 2:
        last_tbl = doc.tables[-1]
        trPr = last_tbl.rows[0]._tr.get_or_add_trPr()
        if trPr.find(qn("w:cantSplit")) is None:
            trPr.append(OxmlElement("w:cantSplit"))
        _mark_fixed(active_rules.elements["chuc_vu_ky"].rule_id)

    if active_rules.elements["ho_ten_ky"].rule_id in fixable_ids and len(doc.tables) >= 2 and len(doc.tables[-1].columns) >= 2:
        right_ps = [p for p in doc.tables[-1].cell(0, 1).paragraphs if p.text.strip()]
        if right_ps:
            for run in right_ps[-1].runs:
                if run.text.strip():
                    run.bold = active_rules.elements["ho_ten_ky"].bold
            _mark_fixed(active_rules.elements["ho_ten_ky"].rule_id)

    for rid in fixable_ids:
        if rid not in fixed_ids and rid not in skipped_ids:
            skipped_ids.append(rid)

    out_buf = io.BytesIO()
    doc.save(out_buf)
    return out_buf.getvalue(), fixed_ids, skipped_ids

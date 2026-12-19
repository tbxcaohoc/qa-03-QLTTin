from __future__ import annotations

from dataclasses import dataclass, field
from datetime import date
import io
from pathlib import Path
import re
from typing import Any, Optional

from docx import Document
from docx.oxml.table import CT_Tbl
from docx.oxml.text.paragraph import CT_P
from docx.table import Table
from docx.text.paragraph import Paragraph

from evidence_files.constants import MAX_UPLOAD_SIZE_BYTES
from evidence_files.nd30.loader import RuleSet, load_rules

SUPPORTED_IMPORT_EXTENSIONS = frozenset({"docx", "pdf", "txt"})
CONVERTIBLE_REJECTED_EXTENSIONS = frozenset({"doc", "rtf", "odt"})

_QUOC_HIEU_RE = re.compile(r"cộng\s*hòa\s*xã\s*hội\s*chủ\s*nghĩa\s*việt\s*nam", re.IGNORECASE)
_TIEU_NGU_RE = re.compile(r"độc\s*lập\s*[-–—]\s*tự\s*do\s*[-–—]\s*hạnh\s*phúc", re.IGNORECASE)
_SO_KY_HIEU_RE = re.compile(
    r"^\s*S[ốo]\s*[:.]?\s*([^\s/]+)(?:\s*/\s*([^\s,;]+))?",
    re.IGNORECASE,
)
_DATE_LINE_RE = re.compile(
    r"(?:(?P<place>[^,\n;]+?)\s*,\s*)?ngày\s+(?P<day>\d{1,2})\s+tháng\s+(?P<month>\d{1,2})\s+năm\s+(?P<year>\d{4})",
    re.IGNORECASE,
)
_KINH_GUI_RE = re.compile(r"^\s*Kính\s*gửi\s*:\s*(.+)$", re.IGNORECASE)
_CAN_CU_RE = re.compile(r"^\s*Căn\s*cứ\s+.+$", re.IGNORECASE)
_NOI_NHAN_HEADER_RE = re.compile(r"^\s*Nơi\s*nhận\s*:\s*(.*)$", re.IGNORECASE)
_TRICH_YEU_5B_RE = re.compile(r"^\s*(V/v|Về\s+việc)\b\s*(.*)$", re.IGNORECASE)
_QUYEN_HAN_KY_RE = re.compile(r"^(TM|KT|TL|TUQ|Q)\.?$", re.IGNORECASE)
_HEADING_BODY_RE = re.compile(
    r"^(?:Điều\s+\d+\b|Chương\s+[IVXLCDM\d]+\b|Mục\s+\d+\b|Phần\s+(?:thứ\s+)?[IVXLCDM\d]+\b|[IVXLCDM]+\.\s+|\d+\.\s+\S)",
    re.IGNORECASE,
)
_BULLET_BODY_RE = re.compile(r"^\s*(?:[-+*•]|[a-zđ]\))\s+(.+)$", re.IGNORECASE)
_DIVIDER_ONLY_RE = re.compile(r"^[\s_\-–—=.]{3,}$")
_ZIP_MAGIC = b"PK\x03\x04"
_PDF_MAGIC = b"%PDF"
_MIN_PDF_TEXT_CHARS = 10


class Nd30ImportError(ValueError):
    """Lỗi nghiệp vụ chuẩn hóa trong quá trình nhập/trích xuất tài liệu NĐ 30/2020."""

    def __init__(
        self,
        *,
        code: str,
        message_vi: str,
        http_status: int,
        details: Optional[dict[str, Any]] = None,
    ) -> None:
        super().__init__(message_vi)
        self.code = code
        self.message_vi = message_vi
        self.http_status = http_status
        self.details = details or {}


class UnsupportedImportFormatError(Nd30ImportError):
    pass


class ScannedPdfError(Nd30ImportError):
    pass


class ImportFileTooLargeError(Nd30ImportError):
    pass


class InvalidImportFileError(Nd30ImportError):
    pass


@dataclass(frozen=True)
class ImportResult:
    source_format: str
    draft_data: dict[str, Any]
    confidence: dict[str, float]
    warnings: list[str] = field(default_factory=list)

    def to_dict(self) -> dict[str, Any]:
        return {
            "source_format": self.source_format,
            "draft_data": self.draft_data,
            "confidence": self.confidence,
            "warnings": list(self.warnings),
        }


def _extract_extension(filename: str) -> str:
    return Path(filename or "").suffix.lower().lstrip(".")


def _clean_line(text: str) -> str:
    return re.sub(r"[ \t]+", " ", (text or "").strip())


def _split_non_empty_lines(raw_text: str) -> list[str]:
    return [_clean_line(line) for line in raw_text.splitlines() if _clean_line(line)]


def _looks_like_person_name(line: str) -> bool:
    clean = _clean_line(line)
    if not clean or len(clean) > 60 or any(ch.isdigit() for ch in clean):
        return False
    words = clean.split()
    if not (2 <= len(words) <= 6):
        return False
    if clean.isupper():
        return False
    return all(w[0].isalpha() and w[0].isupper() for w in words if w)


def _match_ten_loai_and_doc_type(
    line: str,
    rules: RuleSet,
    ky_hieu: str = "",
    trich_yeu_hint: str = "",
) -> tuple[Optional[str], Optional[str]]:
    clean = _clean_line(line)
    upper = clean.upper()
    for code, rule in rules.doc_types.items():
        if rule.ten_loai_text and upper == rule.ten_loai_text.upper():
            return code, rule.ten_loai_text

    if ky_hieu:
        kh_upper = ky_hieu.upper()
        for code, rule in rules.doc_types.items():
            abbr = (rule.abbreviation or code).upper()
            if kh_upper.startswith(f"{abbr}-") or f"-{abbr}" in kh_upper or kh_upper == abbr:
                return code, rule.ten_loai_text or None

    if trich_yeu_hint and _TRICH_YEU_5B_RE.match(trich_yeu_hint):
        return "CV", None

    return None, None


def _parse_date_parts(text: str) -> tuple[str, Optional[str], float]:
    match = _DATE_LINE_RE.search(text or "")
    if not match:
        return "", None, 0.0
    place = _clean_line(match.group("place") or "")
    try:
        parsed = date(
            int(match.group("year")),
            int(match.group("month")),
            int(match.group("day")),
        )
    except ValueError:
        return place, None, 0.35
    return place, parsed.isoformat(), 0.95


def _parse_so_ky_hieu(text: str) -> tuple[Any, str, float]:
    match = _SO_KY_HIEU_RE.match(text or "")
    if not match:
        return "", "", 0.0
    raw_so = _clean_line(match.group(1)).strip(".")
    raw_kh = _clean_line(match.group(2) or "")
    if raw_so == "...":
        so_val: Any = ""
    elif raw_so.isdigit():
        so_val = int(raw_so)
    else:
        so_val = raw_so
    return so_val, raw_kh, 0.95 if raw_kh else 0.75


def _parse_noi_nhan_lines(lines: list[str]) -> list[str]:
    items: list[str] = []
    for raw in lines:
        clean = _clean_line(raw)
        if not clean:
            continue
        header_m = _NOI_NHAN_HEADER_RE.match(clean)
        if header_m:
            rest = _clean_line(header_m.group(1))
            if rest:
                items.extend(
                    part.strip(" ;.") for part in re.split(r"[;\n]+", rest) if part.strip(" ;.")
                )
            continue
        cleaned_item = re.sub(r"^\s*[-+*•]\s*", "", clean).strip(" ;.")
        if cleaned_item:
            items.append(cleaned_item)
    return items


def _classify_body_paragraph(text: str, *, style_name: str = "") -> dict[str, Any]:
    clean = _clean_line(text)
    style_lower = (style_name or "").lower()
    if "heading" in style_lower or _HEADING_BODY_RE.match(clean):
        level = 2 if re.match(r"^(?:\d+\.\d+|Mục\s+)", clean, re.IGNORECASE) else 1
        return {"type": "heading", "level": level, "text": clean}

    bullet_match = _BULLET_BODY_RE.match(clean)
    if "list" in style_lower or bullet_match:
        bullet_text = _clean_line(bullet_match.group(1)) if bullet_match else clean
        return {"type": "bullet", "text": bullet_text}

    return {"type": "paragraph", "text": clean}


def _parse_signature_lines(lines: list[str], rules: RuleSet) -> tuple[Optional[str], str, str, float]:
    clean_lines = [_clean_line(x) for x in lines if _clean_line(x) and not _DIVIDER_ONLY_RE.match(x)]
    if not clean_lines:
        return None, "", "", 0.0

    quyen_han: Optional[str] = None
    chuc_vu = ""
    ho_ten = ""
    allowed_qh = {
        item.upper().rstrip(".")
        for item in rules.layout.get("quyen_han_ky", {}).get("allowed", ("TM.", "KT.", "TL.", "TUQ.", "Q."))
    }

    idx = 0
    first_tokens = clean_lines[0].split()
    if first_tokens and first_tokens[0].rstrip(".").upper() in allowed_qh:
        quyen_han = f"{first_tokens[0].rstrip('.').upper()}."
        remainder = _clean_line(" ".join(first_tokens[1:]))
        if remainder:
            chuc_vu = remainder
        idx = 1

    for line in clean_lines[idx:]:
        if _QUYEN_HAN_KY_RE.match(line) and quyen_han is None:
            quyen_han = f"{line.rstrip('.').upper()}."
            continue
        if line.isupper() and not chuc_vu:
            chuc_vu = line
            continue
        if _looks_like_person_name(line):
            ho_ten = line
            continue
        if not chuc_vu and len(line) <= 60:
            chuc_vu = line

    conf = 0.0
    if chuc_vu and ho_ten:
        conf = 0.95
    elif chuc_vu or ho_ten:
        conf = 0.7
    return quyen_han, chuc_vu, ho_ten, conf


def _iter_docx_body_items(doc: Document):
    body = doc.element.body
    for child in body.iterchildren():
        if isinstance(child, CT_P):
            yield ("paragraph", Paragraph(child, doc))
        elif isinstance(child, CT_Tbl):
            yield ("table", Table(child, doc))


def _is_nd30_header_table(table: Table) -> bool:
    if len(table.rows) < 1 or len(table.columns) != 2:
        return False
    right_text = "\n".join(p.text for p in table.cell(0, 1).paragraphs)
    left_text = "\n".join(p.text for p in table.cell(0, 0).paragraphs)
    return bool(
        _QUOC_HIEU_RE.search(right_text)
        or _TIEU_NGU_RE.search(right_text)
        or _SO_KY_HIEU_RE.search(left_text)
        or _DATE_LINE_RE.search(right_text)
    )


def _is_nd30_signature_table(table: Table) -> bool:
    if len(table.rows) < 1 or len(table.columns) != 2:
        return False
    left_text = "\n".join(p.text for p in table.cell(0, 0).paragraphs)
    right_text = "\n".join(p.text for p in table.cell(0, 1).paragraphs)
    has_noi_nhan = bool(_NOI_NHAN_HEADER_RE.search(left_text))
    right_lines = _split_non_empty_lines(right_text)
    has_signer = any(line.isupper() or _looks_like_person_name(line) for line in right_lines)
    return has_noi_nhan or (has_signer and len(right_lines) <= 5 and len(left_text) < 500)


def _extract_from_docx(raw_bytes: bytes, rules: RuleSet) -> ImportResult:
    if not raw_bytes.startswith(_ZIP_MAGIC):
        raise InvalidImportFileError(
            code="INVALID_DOCX_FILE",
            message_vi="Tệp .docx không đúng cấu trúc Word XML hợp lệ.",
            http_status=400,
            details={"reason": "invalid_zip_magic"},
        )
    try:
        doc = Document(io.BytesIO(raw_bytes))
    except Exception as exc:
        raise InvalidImportFileError(
            code="INVALID_DOCX_FILE",
            message_vi="Không thể đọc nội dung tệp .docx (tệp có thể bị hỏng).",
            http_status=400,
            details={"error": str(exc)},
        ) from exc

    warnings: list[str] = []
    co_quan_chu_quan: Optional[str] = None
    co_quan_ban_hanh = ""
    so: Any = ""
    ky_hieu = ""
    dia_danh = ""
    ngay_iso: Optional[str] = None
    ten_loai: Optional[str] = None
    doc_type: Optional[str] = None
    trich_yeu = ""
    kinh_gui: Any = None
    can_cu: list[str] = []
    noi_dung: list[dict[str, Any]] = []
    quyen_han_ky: Optional[str] = None
    chuc_vu_ky = ""
    ho_ten_ky = ""
    noi_nhan: list[str] = []

    confidence: dict[str, float] = {
        "quoc_hieu": 0.0,
        "co_quan_chu_quan": 0.0,
        "co_quan_ban_hanh": 0.0,
        "so_ky_hieu": 0.0,
        "dia_danh_ngay": 0.0,
        "doc_type": 0.0,
        "ten_loai": 0.0,
        "trich_yeu": 0.0,
        "noi_dung": 0.0,
        "signature": 0.0,
        "noi_nhan": 0.0,
    }

    items = list(_iter_docx_body_items(doc))
    consumed_indices: set[int] = set()

    # 1. Nhận diện bảng Quốc hiệu / Cơ quan ban hành ở đầu văn bản
    for idx, (kind, obj) in enumerate(items[:4]):
        if kind == "table" and _is_nd30_header_table(obj):
            consumed_indices.add(idx)
            left_lines = [
                _clean_line(p.text)
                for p in obj.cell(0, 0).paragraphs
                if _clean_line(p.text) and not _DIVIDER_ONLY_RE.match(p.text)
            ]
            right_lines = [
                _clean_line(p.text)
                for p in obj.cell(0, 1).paragraphs
                if _clean_line(p.text) and not _DIVIDER_ONLY_RE.match(p.text)
            ]

            org_lines: list[str] = []
            for line in left_lines:
                if _SO_KY_HIEU_RE.match(line):
                    so, ky_hieu, so_conf = _parse_so_ky_hieu(line)
                    confidence["so_ky_hieu"] = so_conf
                elif _TRICH_YEU_5B_RE.match(line):
                    trich_yeu = line
                    confidence["trich_yeu"] = 0.9
                elif not so and not ky_hieu:
                    org_lines.append(line)

            if len(org_lines) >= 2:
                co_quan_chu_quan = org_lines[0]
                co_quan_ban_hanh = org_lines[1]
                confidence["co_quan_chu_quan"] = 0.95
                confidence["co_quan_ban_hanh"] = 0.95
            elif len(org_lines) == 1:
                co_quan_ban_hanh = org_lines[0]
                confidence["co_quan_ban_hanh"] = 0.95

            for line in right_lines:
                if _QUOC_HIEU_RE.search(line):
                    confidence["quoc_hieu"] = 1.0
                elif _TIEU_NGU_RE.search(line):
                    confidence["quoc_hieu"] = max(confidence["quoc_hieu"], 0.95)
                else:
                    place, parsed_iso, date_conf = _parse_date_parts(line)
                    if date_conf > 0:
                        dia_danh = place
                        ngay_iso = parsed_iso
                        confidence["dia_danh_ngay"] = date_conf
            break

    # 2. Nhận diện bảng Chữ ký / Nơi nhận ở cuối văn bản
    for idx in range(len(items) - 1, -1, -1):
        if idx in consumed_indices:
            continue
        kind, obj = items[idx]
        if kind == "table" and _is_nd30_signature_table(obj):
            consumed_indices.add(idx)
            left_lines = _split_non_empty_lines("\n".join(p.text for p in obj.cell(0, 0).paragraphs))
            right_lines = _split_non_empty_lines("\n".join(p.text for p in obj.cell(0, 1).paragraphs))
            noi_nhan = _parse_noi_nhan_lines(left_lines)
            if noi_nhan:
                confidence["noi_nhan"] = 0.95
            quyen_han_ky, chuc_vu_ky, ho_ten_ky, sig_conf = _parse_signature_lines(right_lines, rules)
            confidence["signature"] = sig_conf
            break
        if kind == "paragraph" and not _clean_line(obj.text):
            continue
        break

    # 3. Quét phần thân (và fallback header/footer nếu DOCX không dùng bảng 2 cột)
    expect_trich_yeu = False
    in_noi_nhan_block = False
    trailing_sig_candidates: list[str] = []

    for idx, (kind, obj) in enumerate(items):
        if idx in consumed_indices:
            continue
        if kind == "table":
            rows = [[_clean_line(cell.text) for cell in row.cells] for row in obj.rows]
            if any(any(cell for cell in row) for row in rows):
                noi_dung.append({"type": "table", "rows": rows, "has_header": True})
            continue

        text = _clean_line(obj.text)
        if not text or _DIVIDER_ONLY_RE.match(text):
            continue

        # Fallback nhận diện header dạng văn bản phẳng
        if _QUOC_HIEU_RE.search(text):
            confidence["quoc_hieu"] = 0.95
            continue
        if _TIEU_NGU_RE.search(text):
            confidence["quoc_hieu"] = max(confidence["quoc_hieu"], 0.9)
            continue
        if not ky_hieu and _SO_KY_HIEU_RE.match(text):
            so, ky_hieu, so_conf = _parse_so_ky_hieu(text)
            confidence["so_ky_hieu"] = max(confidence["so_ky_hieu"], so_conf * 0.9)
            continue
        if ngay_iso is None and _DATE_LINE_RE.search(text) and len(text) < 90:
            place, parsed_iso, date_conf = _parse_date_parts(text)
            if parsed_iso:
                dia_danh = place
                ngay_iso = parsed_iso
                confidence["dia_danh_ngay"] = date_conf * 0.9
                continue

        # Tên loại văn bản
        if doc_type is None and not noi_dung:
            matched_code, matched_ten = _match_ten_loai_and_doc_type(
                text, rules, ky_hieu=ky_hieu, trich_yeu_hint=""
            )
            if matched_code and matched_ten:
                doc_type = matched_code
                ten_loai = matched_ten
                confidence["doc_type"] = 0.95
                confidence["ten_loai"] = 0.95
                expect_trich_yeu = True
                continue

        # Cơ quan ban hành dạng văn bản phẳng (nếu chưa có từ bảng)
        if not co_quan_ban_hanh and not noi_dung and text.isupper() and len(text) <= 120:
            if not _match_ten_loai_and_doc_type(text, rules)[0]:
                co_quan_ban_hanh = text
                confidence["co_quan_ban_hanh"] = 0.75
                continue

        # Trích yếu ngay sau Tên loại hoặc bắt đầu bằng V/v
        if expect_trich_yeu and not trich_yeu:
            trich_yeu = text
            confidence["trich_yeu"] = 0.9
            expect_trich_yeu = False
            continue
        if not trich_yeu and _TRICH_YEU_5B_RE.match(text) and not noi_dung:
            trich_yeu = text
            confidence["trich_yeu"] = 0.85
            continue

        # Kính gửi
        kg_match = _KINH_GUI_RE.match(text)
        if kg_match and not noi_dung:
            raw_kg = _clean_line(kg_match.group(1)).rstrip(".;")
            parts = [p.strip() for p in re.split(r"[;]+", raw_kg) if p.strip()]
            kinh_gui = parts if len(parts) > 1 else (parts[0] if parts else raw_kg)
            continue

        # Căn cứ
        if _CAN_CU_RE.match(text) and not noi_dung:
            can_cu.append(text)
            continue

        # Khối Nơi nhận dạng phẳng
        if _NOI_NHAN_HEADER_RE.match(text):
            in_noi_nhan_block = True
            noi_nhan.extend(_parse_noi_nhan_lines([text]))
            confidence["noi_nhan"] = max(confidence["noi_nhan"], 0.85)
            continue
        if in_noi_nhan_block:
            if text.startswith("-") or text.startswith("•") or "lưu:" in text.lower():
                noi_nhan.extend(_parse_noi_nhan_lines([text]))
                continue
            in_noi_nhan_block = False

        # Bỏ qua dòng lệnh chuyển tiếp ngắn giữa căn cứ và Điều 1 (VD: "QUYẾT ĐỊNH:")
        if can_cu and not noi_dung and text.endswith(":") and text[:-1].isupper() and len(text) <= 40:
            continue

        noi_dung.append(_classify_body_paragraph(text, style_name=getattr(obj.style, "name", "")))
        trailing_sig_candidates.append(text)

    # Nếu chưa có bảng chữ ký, thử nhận diện ở 3 đoạn cuối
    if confidence["signature"] == 0.0 and len(noi_dung) >= 2:
        tail_texts = [b["text"] for b in noi_dung[-3:] if b.get("type") != "table"]
        qh, cv, ht, s_conf = _parse_signature_lines(tail_texts, rules)
        if s_conf >= 0.7:
            quyen_han_ky, chuc_vu_ky, ho_ten_ky = qh, cv, ht
            confidence["signature"] = round(s_conf * 0.85, 2)

    if doc_type is None:
        inferred_code, inferred_ten = _match_ten_loai_and_doc_type(
            "", rules, ky_hieu=ky_hieu, trich_yeu_hint=trich_yeu
        )
        doc_type = inferred_code or "CV"
        ten_loai = inferred_ten
        confidence["doc_type"] = 0.75 if inferred_code else 0.4
        if inferred_ten:
            confidence["ten_loai"] = 0.7

    confidence["noi_dung"] = 0.95 if noi_dung else 0.0

    if not co_quan_ban_hanh:
        warnings.append("Chưa nhận diện rõ tên cơ quan ban hành; vui lòng kiểm tra lại.")

    draft_data: dict[str, Any] = {
        "doc_type": doc_type,
        "co_quan_chu_quan": co_quan_chu_quan,
        "co_quan_ban_hanh": co_quan_ban_hanh or "CƠ QUAN BAN HÀNH",
        "so": so,
        "ky_hieu": ky_hieu,
        "dia_danh": dia_danh,
        "ngay_ban_hanh": ngay_iso,
        "ten_loai": ten_loai,
        "trich_yeu": trich_yeu,
        "can_cu": can_cu,
        "kinh_gui": kinh_gui,
        "noi_dung": noi_dung,
        "quyen_han_ky": quyen_han_ky,
        "chuc_vu_ky": chuc_vu_ky,
        "ho_ten_ky": ho_ten_ky,
        "noi_nhan": noi_nhan,
    }
    return ImportResult(
        source_format="docx",
        draft_data=draft_data,
        confidence=confidence,
        warnings=warnings,
    )


def _parse_text_lines_to_draft(
    raw_text: str,
    *,
    source_format: str,
    rules: RuleSet,
) -> ImportResult:
    lines = _split_non_empty_lines(raw_text)
    warnings: list[str] = []

    co_quan_chu_quan: Optional[str] = None
    co_quan_ban_hanh = ""
    so: Any = ""
    ky_hieu = ""
    dia_danh = ""
    ngay_iso: Optional[str] = None
    ten_loai: Optional[str] = None
    doc_type: Optional[str] = None
    trich_yeu = ""
    kinh_gui: Any = None
    can_cu: list[str] = []
    noi_dung: list[dict[str, Any]] = []
    noi_nhan: list[str] = []

    confidence: dict[str, float] = {
        "quoc_hieu": 0.0,
        "co_quan_chu_quan": 0.0,
        "co_quan_ban_hanh": 0.0,
        "so_ky_hieu": 0.0,
        "dia_danh_ngay": 0.0,
        "doc_type": 0.0,
        "ten_loai": 0.0,
        "trich_yeu": 0.0,
        "noi_dung": 0.0,
        "signature": 0.0,
        "noi_nhan": 0.0,
    }

    body_lines: list[str] = []
    expect_trich_yeu = False
    in_noi_nhan = False
    org_candidates: list[str] = []

    for line in lines:
        if _DIVIDER_ONLY_RE.match(line):
            continue

        # Trường hợp PDF ghép 2 cột trên cùng 1 dòng: "... CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM"
        qh_m = _QUOC_HIEU_RE.search(line)
        if qh_m:
            confidence["quoc_hieu"] = 0.95
            left_part = _clean_line(line[: qh_m.start()])
            if left_part and left_part.isupper() and len(org_candidates) < 2:
                org_candidates.append(left_part)
            continue

        tn_m = _TIEU_NGU_RE.search(line)
        if tn_m:
            confidence["quoc_hieu"] = max(confidence["quoc_hieu"], 0.9)
            left_part = _clean_line(line[: tn_m.start()])
            if left_part and left_part.isupper() and len(org_candidates) < 2:
                org_candidates.append(left_part)
            continue

        if _SO_KY_HIEU_RE.match(line) and not ky_hieu:
            # Có thể kèm ngày tháng ở cột phải trên cùng 1 dòng PDF
            date_m = _DATE_LINE_RE.search(line)
            left_so = _clean_line(line[: date_m.start()]) if date_m else line
            so, ky_hieu, so_conf = _parse_so_ky_hieu(left_so)
            confidence["so_ky_hieu"] = round(so_conf * 0.9, 2)
            if date_m and ngay_iso is None:
                place, parsed_iso, date_conf = _parse_date_parts(line[date_m.start() :])
                if parsed_iso:
                    dia_danh = place
                    ngay_iso = parsed_iso
                    confidence["dia_danh_ngay"] = round(date_conf * 0.9, 2)
            continue

        if ngay_iso is None and _DATE_LINE_RE.search(line) and len(line) < 90:
            place, parsed_iso, date_conf = _parse_date_parts(line)
            if parsed_iso:
                dia_danh = place
                ngay_iso = parsed_iso
                confidence["dia_danh_ngay"] = round(date_conf * 0.85, 2)
                continue

        if (
            not body_lines
            and doc_type is None
            and line.isupper()
            and len(line) <= 120
            and not _match_ten_loai_and_doc_type(line, rules)[0]
            and len(org_candidates) < 2
        ):
            org_candidates.append(line)
            continue

        if doc_type is None and not body_lines:
            matched_code, matched_ten = _match_ten_loai_and_doc_type(line, rules, ky_hieu=ky_hieu)
            if matched_code and matched_ten:
                doc_type = matched_code
                ten_loai = matched_ten
                confidence["doc_type"] = 0.9
                confidence["ten_loai"] = 0.9
                expect_trich_yeu = True
                continue

        if expect_trich_yeu and not trich_yeu:
            trich_yeu = line
            confidence["trich_yeu"] = 0.85
            expect_trich_yeu = False
            continue

        if not trich_yeu and _TRICH_YEU_5B_RE.match(line) and not body_lines:
            trich_yeu = line
            confidence["trich_yeu"] = 0.8
            continue

        kg_m = _KINH_GUI_RE.match(line)
        if kg_m and not body_lines:
            kinh_gui = _clean_line(kg_m.group(1)).rstrip(".;")
            continue

        if _CAN_CU_RE.match(line) and not body_lines:
            can_cu.append(line)
            continue

        if _NOI_NHAN_HEADER_RE.match(line):
            in_noi_nhan = True
            noi_nhan.extend(_parse_noi_nhan_lines([line]))
            confidence["noi_nhan"] = 0.85
            continue

        if in_noi_nhan:
            if line.startswith("-") or line.startswith("•") or "lưu:" in line.lower():
                noi_nhan.extend(_parse_noi_nhan_lines([line]))
                continue
            in_noi_nhan = False

        body_lines.append(line)

    if len(org_candidates) >= 2:
        co_quan_chu_quan = org_candidates[0]
        co_quan_ban_hanh = org_candidates[1]
        confidence["co_quan_chu_quan"] = 0.8
        confidence["co_quan_ban_hanh"] = 0.8
    elif len(org_candidates) == 1:
        co_quan_ban_hanh = org_candidates[0]
        confidence["co_quan_ban_hanh"] = 0.8

    quyen_han_ky: Optional[str] = None
    chuc_vu_ky = ""
    ho_ten_ky = ""
    if len(body_lines) >= 2:
        qh, cv, ht, s_conf = _parse_signature_lines(body_lines[-3:], rules)
        if s_conf >= 0.7:
            quyen_han_ky, chuc_vu_ky, ho_ten_ky = qh, cv, ht
            confidence["signature"] = round(s_conf * 0.8, 2)

    for line in body_lines:
        noi_dung.append(_classify_body_paragraph(line))

    if doc_type is None:
        inferred_code, inferred_ten = _match_ten_loai_and_doc_type(
            "", rules, ky_hieu=ky_hieu, trich_yeu_hint=trich_yeu
        )
        doc_type = inferred_code or "CV"
        ten_loai = inferred_ten
        confidence["doc_type"] = 0.7 if inferred_code else 0.4
        if inferred_ten:
            confidence["ten_loai"] = 0.65

    confidence["noi_dung"] = 0.9 if noi_dung else 0.0
    if not co_quan_ban_hanh:
        warnings.append("Chưa nhận diện rõ cơ quan ban hành; vui lòng bổ sung trước khi xuất.")

    return ImportResult(
        source_format=source_format,
        draft_data={
            "doc_type": doc_type,
            "co_quan_chu_quan": co_quan_chu_quan,
            "co_quan_ban_hanh": co_quan_ban_hanh or "CƠ QUAN BAN HÀNH",
            "so": so,
            "ky_hieu": ky_hieu,
            "dia_danh": dia_danh,
            "ngay_ban_hanh": ngay_iso,
            "ten_loai": ten_loai,
            "trich_yeu": trich_yeu,
            "can_cu": can_cu,
            "kinh_gui": kinh_gui,
            "noi_dung": noi_dung,
            "quyen_han_ky": quyen_han_ky,
            "chuc_vu_ky": chuc_vu_ky,
            "ho_ten_ky": ho_ten_ky,
            "noi_nhan": noi_nhan,
        },
        confidence=confidence,
        warnings=warnings,
    )


def _extract_from_pdf(raw_bytes: bytes, rules: RuleSet) -> ImportResult:
    if not raw_bytes.lstrip().startswith(_PDF_MAGIC):
        raise InvalidImportFileError(
            code="INVALID_PDF_FILE",
            message_vi="Tệp .pdf không đúng định dạng PDF hợp lệ.",
            http_status=400,
            details={"reason": "invalid_pdf_magic"},
        )

    try:
        import pdfplumber  # type: ignore
    except ImportError as exc:
        raise InvalidImportFileError(
            code="PDF_EXTRACTOR_UNAVAILABLE",
            message_vi="Thư viện pdfplumber chưa được cài đặt trên máy chủ.",
            http_status=503,
            details={"dependency": "pdfplumber"},
        ) from exc

    page_texts: list[str] = []
    try:
        with pdfplumber.open(io.BytesIO(raw_bytes)) as pdf:
            page_count = len(pdf.pages)
            for page in pdf.pages:
                extracted = page.extract_text() or ""
                page_texts.append(extracted)
    except ScannedPdfError:
        raise
    except Exception as exc:
        raise InvalidImportFileError(
            code="INVALID_PDF_FILE",
            message_vi="Không thể đọc nội dung tệp PDF.",
            http_status=400,
            details={"error": str(exc)},
        ) from exc

    combined_text = "\n".join(page_texts).strip()
    non_ws_count = len(re.sub(r"\s+", "", combined_text))
    if non_ws_count < _MIN_PDF_TEXT_CHARS:
        raise ScannedPdfError(
            code="SCANNED_PDF_NO_TEXT",
            message_vi="PDF chưa có lớp chữ, hãy dùng OCR ngoài hệ thống hoặc tải .docx",
            http_status=422,
            details={"page_count": page_count, "non_whitespace_chars": non_ws_count},
        )

    result = _parse_text_lines_to_draft(combined_text, source_format="pdf", rules=rules)
    result.warnings.append(
        "Dữ liệu trích từ PDF có thể cần rà soát lại độ chính xác từng trường ở bước xác nhận."
    )
    return result


def _extract_from_txt(raw_bytes: bytes, rules: RuleSet) -> ImportResult:
    decoded: Optional[str] = None
    for encoding in ("utf-8-sig", "utf-8", "cp1258", "latin-1"):
        try:
            decoded = raw_bytes.decode(encoding)
            break
        except UnicodeDecodeError:
            continue

    if decoded is None:
        raise InvalidImportFileError(
            code="INVALID_TXT_ENCODING",
            message_vi="Không thể giải mã nội dung tệp văn bản thuần .txt.",
            http_status=400,
            details={},
        )

    lines = _split_non_empty_lines(decoded)
    noi_dung = [{"type": "paragraph", "text": line} for line in lines]
    confidence = {
        "quoc_hieu": 0.0,
        "co_quan_chu_quan": 0.0,
        "co_quan_ban_hanh": 0.0,
        "so_ky_hieu": 0.0,
        "dia_danh_ngay": 0.0,
        "doc_type": 0.4,
        "ten_loai": 0.0,
        "trich_yeu": 0.0,
        "noi_dung": 1.0 if noi_dung else 0.0,
        "signature": 0.0,
        "noi_nhan": 0.0,
    }
    return ImportResult(
        source_format="txt",
        draft_data={
            "doc_type": "CV",
            "co_quan_chu_quan": None,
            "co_quan_ban_hanh": "CƠ QUAN BAN HÀNH",
            "so": "",
            "ky_hieu": "",
            "dia_danh": "",
            "ngay_ban_hanh": None,
            "ten_loai": None,
            "trich_yeu": "",
            "can_cu": [],
            "kinh_gui": None,
            "noi_dung": noi_dung,
            "quyen_han_ky": None,
            "chuc_vu_ky": "",
            "ho_ten_ky": "",
            "noi_nhan": [],
        },
        confidence=confidence,
        warnings=[] if noi_dung else ["Tệp .txt không có nội dung."],
    )


def import_document_bytes(
    raw_bytes: bytes,
    filename: str,
    *,
    rules: Optional[RuleSet] = None,
) -> ImportResult:
    """
    Trích xuất cấu trúc DraftData từ .docx / .pdf (có lớp chữ) / .txt.
    Từ chối .doc / .rtf / .odt với mã 415 và PDF scan không có lớp chữ với mã 422.
    """
    if len(raw_bytes) > MAX_UPLOAD_SIZE_BYTES:
        raise ImportFileTooLargeError(
            code="FILE_TOO_LARGE",
            message_vi="Tệp tải lên vượt quá giới hạn tối đa 50 MB.",
            http_status=413,
            details={"max_bytes": MAX_UPLOAD_SIZE_BYTES, "size_bytes": len(raw_bytes)},
        )

    ext = _extract_extension(filename)
    if ext in CONVERTIBLE_REJECTED_EXTENSIONS:
        raise UnsupportedImportFormatError(
            code="UNSUPPORTED_DOCUMENT_FORMAT",
            message_vi=(
                f"Định dạng .{ext} không được hỗ trợ trực tiếp. "
                "Vui lòng mở bằng Word/LibreOffice và lưu lại thành .docx trước khi tải lên."
            ),
            http_status=415,
            details={"extension": ext, "supported_extensions": sorted(SUPPORTED_IMPORT_EXTENSIONS)},
        )

    if ext not in SUPPORTED_IMPORT_EXTENSIONS:
        raise UnsupportedImportFormatError(
            code="UNSUPPORTED_DOCUMENT_FORMAT",
            message_vi=(
                f"Định dạng tệp '.{ext}' không được hỗ trợ. "
                "Chỉ chấp nhận .docx, .pdf (có lớp chữ) hoặc .txt."
            ),
            http_status=415,
            details={"extension": ext, "supported_extensions": sorted(SUPPORTED_IMPORT_EXTENSIONS)},
        )

    if not raw_bytes:
        raise InvalidImportFileError(
            code="EMPTY_IMPORT_FILE",
            message_vi="Tệp tải lên bị rỗng.",
            http_status=400,
            details={"extension": ext},
        )

    active_rules = rules or load_rules()
    if ext == "docx":
        return _extract_from_docx(raw_bytes, active_rules)
    if ext == "pdf":
        return _extract_from_pdf(raw_bytes, active_rules)
    return _extract_from_txt(raw_bytes, active_rules)

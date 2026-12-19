from __future__ import annotations

from dataclasses import dataclass, field
from datetime import date
import io
import re
from typing import Any, Mapping, Optional, Sequence, Union

from docx import Document
from docx.enum.section import WD_ORIENT
from docx.enum.style import WD_STYLE_TYPE
from docx.enum.table import WD_ALIGN_VERTICAL, WD_TABLE_ALIGNMENT
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Mm, Pt, RGBColor

from evidence_files.nd30.loader import ElementRule, RuleSet, load_rules
from evidence_files.services.storage import StorageBackend

_ALIGN_MAP = {
    "left": WD_ALIGN_PARAGRAPH.LEFT,
    "center": WD_ALIGN_PARAGRAPH.CENTER,
    "right": WD_ALIGN_PARAGRAPH.RIGHT,
    "justify": WD_ALIGN_PARAGRAPH.JUSTIFY,
}

_ZERO_BORDER_WIDTH = 0
_ONE_SPACE = 1
_PADDING_TWO_DIGITS = 10
_TWO_DIGIT_WIDTH = 2
_MAX_PADDED_MONTH = 2
_EIGHTHS_PER_PT = 8
_TWIPS_PER_MM = 56.6929133858
_DIEU_PREFIX_RE = re.compile(r"^(Điều\s+\d+\.)\s*(.*)$", re.IGNORECASE)
_QUYET_DINH_LINE_RE = re.compile(r"^QUYẾT\s+ĐỊNH\s*:?\s*$", re.IGNORECASE)


@dataclass(frozen=True)
class Block:
    """Một khối nội dung văn bản hành chính: heading, paragraph, bullet hoặc table."""

    type: str
    text: str = ""
    level: int = 1
    rows: list[list[str]] = field(default_factory=list)
    has_header: bool = True
    col_widths_mm: Optional[list[float]] = None
    align: Optional[str] = None

    @classmethod
    def from_dict(cls, data: Union["Block", Mapping[str, Any]]) -> "Block":
        if isinstance(data, Block):
            return data
        block_type = str(data.get("type", "paragraph")).strip().lower()
        if block_type not in {"heading", "paragraph", "bullet", "table"}:
            raise ValueError(f"Loại khối nội dung không hợp lệ: '{block_type}'.")
        rows_raw = data.get("rows") or []
        rows = [[str(cell) for cell in row] for row in rows_raw]
        widths_raw = data.get("col_widths_mm")
        col_widths = [float(w) for w in widths_raw] if widths_raw is not None else None
        return cls(
            type=block_type,
            text=str(data.get("text", "")),
            level=int(data.get("level", 1)),
            rows=rows,
            has_header=bool(data.get("has_header", True)),
            col_widths_mm=col_widths,
            align=str(data["align"]).lower() if data.get("align") else None,
        )


@dataclass
class DraftData:
    """Dữ liệu đầu vào có cấu trúc để dựng văn bản .docx theo Nghị định 30/2020/NĐ-CP."""

    doc_type: str
    co_quan_ban_hanh: str
    so: Union[int, str, None] = ""
    ky_hieu: str = ""
    dia_danh: str = ""
    ngay_ban_hanh: Union[date, str, None] = None
    trich_yeu: str = ""
    chuc_vu_ky: str = ""
    ho_ten_ky: str = ""
    co_quan_chu_quan: Optional[str] = None
    ten_loai: Optional[str] = None
    can_cu: list[str] = field(default_factory=list)
    kinh_gui: Union[str, list[str], None] = None
    noi_dung: list[Union[Block, Mapping[str, Any]]] = field(default_factory=list)
    quyen_han_ky: Optional[str] = None
    noi_nhan: list[str] = field(default_factory=list)
    dia_chi_co_quan: Optional[str] = None
    nguoi_soan_so_ban: Optional[str] = None
    signature_image_key: Optional[str] = None
    stamp_image_key: Optional[str] = None

    @classmethod
    def from_dict(cls, data: Mapping[str, Any]) -> "DraftData":
        raw_date = data.get("ngay_ban_hanh")
        parsed_date: Optional[date]
        if isinstance(raw_date, date):
            parsed_date = raw_date
        elif isinstance(raw_date, str) and raw_date.strip():
            parsed_date = date.fromisoformat(raw_date.strip())
        else:
            parsed_date = None

        blocks = [Block.from_dict(item) for item in (data.get("noi_dung") or [])]
        return cls(
            doc_type=str(data["doc_type"]),
            co_quan_ban_hanh=str(data["co_quan_ban_hanh"]),
            so=data.get("so", ""),
            ky_hieu=str(data.get("ky_hieu", "")),
            dia_danh=str(data.get("dia_danh", "")),
            ngay_ban_hanh=parsed_date,
            trich_yeu=str(data.get("trich_yeu", "")),
            chuc_vu_ky=str(data.get("chuc_vu_ky", "")),
            ho_ten_ky=str(data.get("ho_ten_ky", "")),
            co_quan_chu_quan=data.get("co_quan_chu_quan"),
            ten_loai=data.get("ten_loai"),
            can_cu=[str(x) for x in (data.get("can_cu") or [])],
            kinh_gui=data.get("kinh_gui"),
            noi_dung=blocks,
            quyen_han_ky=data.get("quyen_han_ky"),
            noi_nhan=[str(x) for x in (data.get("noi_nhan") or [])],
            dia_chi_co_quan=data.get("dia_chi_co_quan"),
            nguoi_soan_so_ban=data.get("nguoi_soan_so_ban"),
            signature_image_key=data.get("signature_image_key"),
            stamp_image_key=data.get("stamp_image_key"),
        )


def format_date_vn(ngay: Union[date, str], dia_danh: Optional[str] = None) -> str:
    """
    Định dạng ngày tháng theo NĐ 30/2020/NĐ-CP Phụ lục I, Phần II, mục 4:
    - Ngày < 10 thêm số 0 phía trước (01..09).
    - Tháng 1 và tháng 2 thêm số 0 phía trước (01, 02); tháng 3..12 giữ nguyên.
    """
    target_date = date.fromisoformat(ngay.strip()) if isinstance(ngay, str) else ngay
    day_str = (
        f"{target_date.day:0{_TWO_DIGIT_WIDTH}d}"
        if target_date.day < _PADDING_TWO_DIGITS
        else str(target_date.day)
    )
    month_str = (
        f"{target_date.month:0{_TWO_DIGIT_WIDTH}d}"
        if target_date.month <= _MAX_PADDED_MONTH
        else str(target_date.month)
    )
    date_part = f"ngày {day_str} tháng {month_str} năm {target_date.year}"
    clean_place = (dia_danh or "").strip()
    if clean_place:
        return f"{clean_place}, {date_part}"
    return date_part


def format_so_ky_hieu(
    so: Union[int, str, None],
    ky_hieu: str,
    *,
    rules: Optional[RuleSet] = None,
) -> str:
    """
    Định dạng số, ký hiệu theo NĐ 30/2020/NĐ-CP Phụ lục I, Phần II, mục 3:
    - Số < 10 phải ghi thêm số 0 phía trước (01..09).
    - Tiền tố 'Số: ' đọc từ RuleSet.
    """
    active_rules = rules or load_rules()
    prefix = str(active_rules.elements["so_ky_hieu"].extra.get("prefix", "Số: "))

    if so is None or str(so).strip() == "":
        so_str = "..."
    elif isinstance(so, int):
        so_str = f"{so:0{_TWO_DIGIT_WIDTH}d}" if so < _PADDING_TWO_DIGITS else str(so)
    else:
        raw_so = str(so).strip()
        if raw_so.isdigit():
            num = int(raw_so)
            so_str = f"{num:0{_TWO_DIGIT_WIDTH}d}" if num < _PADDING_TWO_DIGITS else str(num)
        else:
            so_str = raw_so

    clean_ky_hieu = (ky_hieu or "").strip()
    if clean_ky_hieu:
        return f"{prefix}{so_str}/{clean_ky_hieu}"
    return f"{prefix}{so_str}"


def _set_element_rfonts(rPr_holder: Any, font_name: str) -> None:
    rPr = rPr_holder.get_or_add_rPr()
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


def _apply_run_style(
    run: Any,
    *,
    font_name: str,
    color_hex: str,
    size_pt: float,
    bold: bool = False,
    italic: bool = False,
) -> None:
    run.font.name = font_name
    run.font.size = Pt(size_pt)
    run.font.color.rgb = RGBColor.from_string(color_hex)
    run.bold = bold
    run.italic = italic
    _set_element_rfonts(run._r, font_name)


def _configure_base_styles(doc: Document, rules: RuleSet) -> None:
    font_name = rules.font.name
    color_rgb = RGBColor.from_string(rules.font.color)
    noi_dung_rule = rules.elements["noi_dung"]
    line_spacing_cfg = noi_dung_rule.extra["line_spacing"]
    indent_cfg = noi_dung_rule.extra["first_line_indent_mm"]

    for style in doc.styles:
        if style.type in {WD_STYLE_TYPE.PARAGRAPH, WD_STYLE_TYPE.CHARACTER, WD_STYLE_TYPE.TABLE}:
            style_font = getattr(style, "font", None)
            if style_font is not None:
                style_font.name = font_name
                style_font.color.rgb = color_rgb
            if hasattr(style, "_element"):
                _set_element_rfonts(style._element, font_name)

    normal = doc.styles["Normal"]
    normal.font.name = font_name
    normal.font.size = Pt(noi_dung_rule.size_pt.default)
    normal.font.color.rgb = color_rgb
    _set_element_rfonts(normal._element, font_name)

    pf = normal.paragraph_format
    pf.alignment = _ALIGN_MAP[noi_dung_rule.align]
    pf.first_line_indent = Mm(float(indent_cfg["default"]))
    pf.space_after = Pt(noi_dung_rule.space_after_pt)
    pf.space_before = Pt(_ZERO_BORDER_WIDTH)
    pf.line_spacing = float(line_spacing_cfg["default"])


def _configure_page_and_header_footer(
    doc: Document,
    rules: RuleSet,
    draft: DraftData,
) -> float:
    section = doc.sections[0]
    page_rule = rules.page
    if page_rule.orientation == "landscape":
        section.orientation = WD_ORIENT.LANDSCAPE
        section.page_width = Mm(page_rule.height_mm)
        section.page_height = Mm(page_rule.width_mm)
    else:
        section.orientation = WD_ORIENT.PORTRAIT
        section.page_width = Mm(page_rule.width_mm)
        section.page_height = Mm(page_rule.height_mm)

    margins = page_rule.default_margins_mm
    section.top_margin = Mm(margins.top)
    section.bottom_margin = Mm(margins.bottom)
    section.left_margin = Mm(margins.left)
    section.right_margin = Mm(margins.right)

    so_trang_rule = rules.elements["so_trang"]
    show_on_first = bool(so_trang_rule.extra.get("show_on_first_page", False))
    section.different_first_page_header_footer = not show_on_first

    section.first_page_header.is_linked_to_previous = False
    for p in section.first_page_header.paragraphs:
        p.text = ""

    header = section.header
    header.is_linked_to_previous = False
    hp = header.paragraphs[0] if header.paragraphs else header.add_paragraph()
    hp.text = ""
    hp.alignment = _ALIGN_MAP[so_trang_rule.align]
    hp.paragraph_format.first_line_indent = Mm(_ZERO_BORDER_WIDTH)
    hp.paragraph_format.space_before = Pt(_ZERO_BORDER_WIDTH)
    hp.paragraph_format.space_after = Pt(so_trang_rule.space_after_pt)

    for tag, attrs, text in (
        ("w:fldChar", {"w:fldCharType": "begin"}, None),
        ("w:instrText", {"xml:space": "preserve"}, " PAGE "),
        ("w:fldChar", {"w:fldCharType": "separate"}, None),
        ("w:fldChar", {"w:fldCharType": "end"}, None),
    ):
        run = hp.add_run()
        _apply_run_style(
            run,
            font_name=rules.font.name,
            color_hex=rules.font.color,
            size_pt=so_trang_rule.size_pt.default,
            bold=so_trang_rule.bold,
            italic=so_trang_rule.italic,
        )
        el = OxmlElement(tag)
        for attr_key, attr_val in attrs.items():
            if attr_key.startswith("xml:"):
                el.set(f"{{http://www.w3.org/XML/1998/namespace}}{attr_key.split(':', 1)[1]}", attr_val)
            else:
                el.set(qn(attr_key), attr_val)
        if text is not None:
            el.text = text
        run._r.append(el)

    footer_meta_parts = [
        part.strip()
        for part in (draft.dia_chi_co_quan or "", draft.nguoi_soan_so_ban or "")
        if part and part.strip()
    ]
    if footer_meta_parts:
        footer_cfg = rules.layout["footer_meta"]
        footer_text = " | ".join(footer_meta_parts)
        for target_footer in (section.first_page_footer, section.footer):
            target_footer.is_linked_to_previous = False
            fp = target_footer.paragraphs[0] if target_footer.paragraphs else target_footer.add_paragraph()
            fp.text = ""
            fp.alignment = _ALIGN_MAP[footer_cfg["align"]]
            fp.paragraph_format.first_line_indent = Mm(_ZERO_BORDER_WIDTH)
            fp.paragraph_format.space_before = Pt(_ZERO_BORDER_WIDTH)
            fp.paragraph_format.space_after = Pt(float(footer_cfg["space_after_pt"]))
            frun = fp.add_run(footer_text)
            _apply_run_style(
                frun,
                font_name=rules.font.name,
                color_hex=rules.font.color,
                size_pt=float(footer_cfg["size_pt"]),
                bold=False,
                italic=bool(footer_cfg["italic"]),
            )

    printable_width_mm = (
        (page_rule.height_mm if page_rule.orientation == "landscape" else page_rule.width_mm)
        - margins.left
        - margins.right
    )
    return printable_width_mm


def _set_table_borders(table: Any, *, border_val: str, sz_eighth_pt: int, color_hex: str) -> None:
    tblPr = table._tbl.tblPr
    existing = tblPr.find(qn("w:tblBorders"))
    if existing is not None:
        tblPr.remove(existing)
    borders = OxmlElement("w:tblBorders")
    for side in ("top", "left", "bottom", "right", "insideH", "insideV"):
        el = OxmlElement(f"w:{side}")
        el.set(qn("w:val"), border_val)
        el.set(qn("w:sz"), str(sz_eighth_pt))
        el.set(qn("w:space"), str(_ZERO_BORDER_WIDTH))
        el.set(qn("w:color"), "auto" if border_val == "none" else color_hex)
        borders.append(el)
    tblPr.append(borders)


def _set_table_fixed_widths(table: Any, col_widths_mm: Sequence[float]) -> None:
    table.autofit = False
    tblPr = table._tbl.tblPr
    tblLayout = tblPr.find(qn("w:tblLayout"))
    if tblLayout is not None:
        tblPr.remove(tblLayout)
    tblLayout = OxmlElement("w:tblLayout")
    tblLayout.set(qn("w:type"), "fixed")
    tblPr.append(tblLayout)

    for idx, width_mm in enumerate(col_widths_mm):
        table.columns[idx].width = Mm(width_mm)
        for row in table.rows:
            cell = row.cells[idx]
            cell.width = Mm(width_mm)
            tcPr = cell._tc.get_or_add_tcPr()
            tcW = tcPr.find(qn("w:tcW"))
            if tcW is None:
                tcW = OxmlElement("w:tcW")
                tcPr.append(tcW)
            tcW.set(qn("w:w"), str(int(round(width_mm * _TWIPS_PER_MM))))
            tcW.set(qn("w:type"), "dxa")


def _set_cell_margins(cell: Any, margin_mm: float) -> None:
    tcPr = cell._tc.get_or_add_tcPr()
    existing = tcPr.find(qn("w:tcMar"))
    if existing is not None:
        tcPr.remove(existing)
    tcMar = OxmlElement("w:tcMar")
    dxa = str(int(round(margin_mm * _TWIPS_PER_MM)))
    for side in ("top", "bottom", "left", "right"):
        el = OxmlElement(f"w:{side}")
        el.set(qn("w:w"), dxa)
        el.set(qn("w:type"), "dxa")
        tcMar.append(el)
    tcPr.append(tcMar)


def _mark_row_cant_split(row: Any) -> None:
    trPr = row._tr.get_or_add_trPr()
    if trPr.find(qn("w:cantSplit")) is None:
        trPr.append(OxmlElement("w:cantSplit"))


def _add_horizontal_rule_paragraph(
    container: Any,
    *,
    container_width_mm: float,
    line_ratio: float,
    border_sz_eighth_pt: int,
    space_after_pt: float,
    rules: RuleSet,
    keep_with_next: bool = False,
) -> Any:
    p = container.add_paragraph()
    p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    pf = p.paragraph_format
    indent_mm = max(0.0, container_width_mm * (1.0 - line_ratio) / 2.0)
    pf.first_line_indent = Mm(_ZERO_BORDER_WIDTH)
    pf.left_indent = Mm(indent_mm)
    pf.right_indent = Mm(indent_mm)
    pf.space_before = Pt(_ZERO_BORDER_WIDTH)
    pf.space_after = Pt(space_after_pt)
    pf.line_spacing = float(_ONE_SPACE)
    pf.keep_with_next = keep_with_next

    tiny_run = p.add_run("")
    _apply_run_style(
        tiny_run,
        font_name=rules.font.name,
        color_hex=rules.font.color,
        size_pt=float(_ONE_SPACE),
    )

    pPr = p._p.get_or_add_pPr()
    pBdr = OxmlElement("w:pBdr")
    bottom = OxmlElement("w:bottom")
    bottom.set(qn("w:val"), "single")
    bottom.set(qn("w:sz"), str(border_sz_eighth_pt))
    bottom.set(qn("w:space"), str(_ONE_SPACE))
    bottom.set(qn("w:color"), rules.font.color)
    pBdr.append(bottom)
    pPr.append(pBdr)
    return p


def _add_element_paragraph(
    container: Any,
    text: str,
    rule: ElementRule,
    rules: RuleSet,
    *,
    bold_override: Optional[bool] = None,
    italic_override: Optional[bool] = None,
    size_pt_override: Optional[float] = None,
    align_override: Optional[str] = None,
    space_after_override: Optional[float] = None,
    first_line_indent_mm: float = 0.0,
    keep_with_next: bool = False,
    first_paragraph: Optional[Any] = None,
) -> Any:
    p = first_paragraph if first_paragraph is not None else container.add_paragraph()
    p.text = ""
    align_key = align_override or rule.align
    p.alignment = _ALIGN_MAP[align_key]
    pf = p.paragraph_format
    pf.first_line_indent = Mm(first_line_indent_mm)
    pf.space_before = Pt(_ZERO_BORDER_WIDTH)
    pf.space_after = Pt(
        space_after_override if space_after_override is not None else rule.space_after_pt
    )
    pf.keep_with_next = keep_with_next

    display_text = text.upper() if rule.uppercase else text
    run = p.add_run(display_text)
    _apply_run_style(
        run,
        font_name=rules.font.name,
        color_hex=rules.font.color,
        size_pt=size_pt_override if size_pt_override is not None else rule.size_pt.default,
        bold=bold_override if bold_override is not None else rule.bold,
        italic=italic_override if italic_override is not None else rule.italic,
    )
    return p


def _normalize_quyen_han_ky(raw: Optional[str], rules: RuleSet) -> Optional[str]:
    if raw is None:
        return None
    clean = raw.strip().upper()
    if not clean:
        return None
    if not clean.endswith("."):
        clean = f"{clean}."
    allowed = {item.upper() for item in rules.layout["quyen_han_ky"]["allowed"]}
    if clean not in allowed:
        raise ValueError(
            f"Quyền hạn ký '{raw}' không thuộc danh sách quy định {sorted(allowed)}."
        )
    return clean


def _build_header_block(
    doc: Document,
    draft: DraftData,
    rules: RuleSet,
    printable_width_mm: float,
    *,
    ngay: date,
    doc_type_rule: Any,
) -> None:
    header_cfg = rules.layout["header_table"]
    underline_cfg = rules.layout["underline"]
    left_w = printable_width_mm * float(header_cfg["left_ratio"])
    right_w = printable_width_mm * float(header_cfg["right_ratio"])

    table = doc.add_table(rows=1, cols=2)
    table.alignment = WD_TABLE_ALIGNMENT.CENTER
    _set_table_borders(
        table,
        border_val="none",
        sz_eighth_pt=_ZERO_BORDER_WIDTH,
        color_hex=rules.font.color,
    )
    _set_table_fixed_widths(table, (left_w, right_w))
    _mark_row_cant_split(table.rows[0])

    left_cell = table.cell(0, 0)
    right_cell = table.cell(0, 1)
    for cell in (left_cell, right_cell):
        cell.vertical_alignment = WD_ALIGN_VERTICAL.TOP
        _set_cell_margins(cell, _ZERO_BORDER_WIDTH)

    # Ô trái: Cơ quan chủ quản (nếu có) -> Cơ quan ban hành -> Gạch ngắn -> Số/ký hiệu -> Trích yếu 5b (nếu CV)
    co_quan_rule = rules.elements["co_quan"]
    so_rule = rules.elements["so_ky_hieu"]
    first_left = left_cell.paragraphs[0]
    used_first_left = False

    if draft.co_quan_chu_quan and draft.co_quan_chu_quan.strip():
        _add_element_paragraph(
            left_cell,
            draft.co_quan_chu_quan.strip(),
            co_quan_rule,
            rules,
            bold_override=bool(co_quan_rule.extra.get("parent_org_bold", False)),
            space_after_override=float(_ZERO_BORDER_WIDTH),
            first_paragraph=first_left,
        )
        used_first_left = True

    _add_element_paragraph(
        left_cell,
        draft.co_quan_ban_hanh.strip(),
        co_quan_rule,
        rules,
        space_after_override=float(_ZERO_BORDER_WIDTH),
        first_paragraph=None if used_first_left else first_left,
    )

    if co_quan_rule.extra.get("underline_rule", True):
        _add_horizontal_rule_paragraph(
            left_cell,
            container_width_mm=left_w,
            line_ratio=float(underline_cfg["co_quan_ratio"]),
            border_sz_eighth_pt=int(underline_cfg["border_sz_eighth_pt"]),
            space_after_pt=float(underline_cfg["space_after_pt"]),
            rules=rules,
        )

    so_ky_hieu_text = format_so_ky_hieu(draft.so, draft.ky_hieu, rules=rules)
    _add_element_paragraph(left_cell, so_ky_hieu_text, so_rule, rules)

    if doc_type_rule.trich_yeu_style == "5b" and draft.trich_yeu.strip():
        trich_yeu_rule = rules.elements["trich_yeu"]
        variant_5b = trich_yeu_rule.extra["variants"]["5b"]
        prefix = str(variant_5b.get("prefix", doc_type_rule.trich_yeu_prefix or "V/v "))
        raw_ty = draft.trich_yeu.strip()
        ty_text = (
            raw_ty
            if raw_ty.lower().startswith(prefix.strip().lower())
            else f"{prefix}{raw_ty}"
        )
        _add_element_paragraph(
            left_cell,
            ty_text,
            trich_yeu_rule,
            rules,
            size_pt_override=float(variant_5b["size_pt"]["default"]),
            bold_override=bool(variant_5b["bold"]),
            italic_override=bool(variant_5b["italic"]),
            align_override=str(variant_5b["align"]),
            space_after_override=float(variant_5b["space_after_pt"]),
        )

    # Ô phải: Quốc hiệu -> Tiêu ngữ -> Gạch dài -> Địa danh, ngày tháng năm
    qh_rule = rules.elements["quoc_hieu"]
    tn_rule = rules.elements["tieu_ngu"]
    dd_rule = rules.elements["dia_danh_ngay"]

    quoc_hieu_text = str(qh_rule.extra.get("default_text", ""))
    tieu_ngu_text = str(tn_rule.extra.get("default_text", ""))

    _add_element_paragraph(
        right_cell,
        quoc_hieu_text,
        qh_rule,
        rules,
        first_paragraph=right_cell.paragraphs[0],
    )
    _add_element_paragraph(
        right_cell,
        tieu_ngu_text,
        tn_rule,
        rules,
        space_after_override=float(_ZERO_BORDER_WIDTH),
    )
    if tn_rule.extra.get("underline_rule", True):
        _add_horizontal_rule_paragraph(
            right_cell,
            container_width_mm=right_w,
            line_ratio=float(underline_cfg["tieu_ngu_ratio"]),
            border_sz_eighth_pt=int(underline_cfg["border_sz_eighth_pt"]),
            space_after_pt=float(underline_cfg["space_after_pt"]),
            rules=rules,
        )

    _add_element_paragraph(
        right_cell,
        format_date_vn(ngay, draft.dia_danh),
        dd_rule,
        rules,
    )


def _build_title_and_trich_yeu(
    doc: Document,
    draft: DraftData,
    rules: RuleSet,
    printable_width_mm: float,
    *,
    doc_type_rule: Any,
) -> None:
    if doc_type_rule.trich_yeu_style == "5a":
        ten_loai_rule = rules.elements["ten_loai"]
        ten_loai_text = (draft.ten_loai or "").strip() or doc_type_rule.ten_loai_text
        _add_element_paragraph(
            doc,
            ten_loai_text,
            ten_loai_rule,
            rules,
            keep_with_next=True,
        )

        trich_yeu_rule = rules.elements["trich_yeu"]
        variant_5a = trich_yeu_rule.extra["variants"]["5a"]
        underline_cfg = rules.layout["underline"]
        has_underline = bool(variant_5a.get("underline_rule", True))

        _add_element_paragraph(
            doc,
            draft.trich_yeu.strip(),
            trich_yeu_rule,
            rules,
            size_pt_override=float(variant_5a["size_pt"]["default"]),
            bold_override=bool(variant_5a["bold"]),
            italic_override=bool(variant_5a["italic"]),
            align_override=str(variant_5a["align"]),
            space_after_override=(
                float(_ZERO_BORDER_WIDTH)
                if has_underline
                else float(variant_5a["space_after_pt"])
            ),
            keep_with_next=True,
        )
        if has_underline:
            _add_horizontal_rule_paragraph(
                doc,
                container_width_mm=printable_width_mm,
                line_ratio=float(underline_cfg["trich_yeu_ratio"]),
                border_sz_eighth_pt=int(underline_cfg["border_sz_eighth_pt"]),
                space_after_pt=float(variant_5a["space_after_pt"]),
                rules=rules,
                keep_with_next=True,
            )

    if draft.kinh_gui:
        kinh_gui_cfg = rules.layout["kinh_gui"]
        prefix = str(kinh_gui_cfg["prefix"])
        recipients = (
            [draft.kinh_gui]
            if isinstance(draft.kinh_gui, str)
            else [str(x).strip() for x in draft.kinh_gui if str(x).strip()]
        )
        if len(recipients) == 1:
            kg_p = doc.add_paragraph()
            kg_p.alignment = _ALIGN_MAP[kinh_gui_cfg["align"]]
            kg_p.paragraph_format.first_line_indent = Mm(float(kinh_gui_cfg["first_line_indent_mm"]))
            kg_p.paragraph_format.space_before = Pt(_ZERO_BORDER_WIDTH)
            kg_p.paragraph_format.space_after = Pt(float(kinh_gui_cfg["space_after_pt"]))
            run = kg_p.add_run(f"{prefix}{recipients[0].strip()}")
            _apply_run_style(
                run,
                font_name=rules.font.name,
                color_hex=rules.font.color,
                size_pt=float(kinh_gui_cfg["size_pt"]["default"]),
                bold=bool(kinh_gui_cfg["bold"]),
                italic=bool(kinh_gui_cfg["italic"]),
            )
        elif recipients:
            for idx, rec in enumerate(recipients):
                kg_p = doc.add_paragraph()
                kg_p.alignment = _ALIGN_MAP[kinh_gui_cfg["align"]]
                kg_p.paragraph_format.first_line_indent = Mm(float(kinh_gui_cfg["first_line_indent_mm"]))
                kg_p.paragraph_format.space_before = Pt(_ZERO_BORDER_WIDTH)
                kg_p.paragraph_format.space_after = Pt(
                    float(kinh_gui_cfg["space_after_pt"])
                    if idx == len(recipients) - 1
                    else float(_ZERO_BORDER_WIDTH)
                )
                line_text = f"{prefix}{rec}" if idx == 0 else f"- {rec}"
                run = kg_p.add_run(line_text)
                _apply_run_style(
                    run,
                    font_name=rules.font.name,
                    color_hex=rules.font.color,
                    size_pt=float(kinh_gui_cfg["size_pt"]["default"]),
                    bold=bool(kinh_gui_cfg["bold"]),
                    italic=bool(kinh_gui_cfg["italic"]),
                )


def _build_can_cu(doc: Document, can_cu_items: Sequence[str], rules: RuleSet) -> None:
    clean_items = [item.strip() for item in can_cu_items if item and item.strip()]
    if not clean_items:
        return

    cfg = rules.layout["can_cu"]
    line_term = str(cfg["line_terminator"])
    last_term = str(cfg["last_line_terminator"])
    size_pt = float(cfg["size_pt"]["default"])
    bold = bool(cfg["bold"])
    italic = bool(cfg["italic"])
    align = _ALIGN_MAP[cfg["align"]]
    indent_mm = float(cfg["first_line_indent_mm"])
    line_spacing = float(rules.elements["noi_dung"].extra["line_spacing"]["default"])

    total = len(clean_items)
    for idx, item in enumerate(clean_items):
        is_last = idx == total - 1
        stripped = item.rstrip(" ;,.")
        text = f"{stripped}{last_term if is_last else line_term}"

        p = doc.add_paragraph()
        p.alignment = align
        pf = p.paragraph_format
        pf.first_line_indent = Mm(indent_mm)
        pf.space_before = Pt(_ZERO_BORDER_WIDTH)
        pf.space_after = Pt(
            float(cfg["last_space_after_pt"]) if is_last else float(cfg["space_after_pt"])
        )
        pf.line_spacing = line_spacing

        run = p.add_run(text)
        _apply_run_style(
            run,
            font_name=rules.font.name,
            color_hex=rules.font.color,
            size_pt=size_pt,
            bold=bold,
            italic=italic,
        )


def _build_decision_command_line(
    doc: Document,
    rules: RuleSet,
    blocks: Sequence[Union[Block, Mapping[str, Any]]],
    *,
    doc_type_rule: Any,
) -> None:
    """Chèn dòng 'QUYẾT ĐỊNH:' in hoa, đậm, căn giữa sau phần căn cứ và trước Điều 1."""
    if getattr(doc_type_rule, "code", "").upper() != "QD":
        return

    if blocks:
        first_block = Block.from_dict(blocks[0])
        if first_block.type != "table" and _QUYET_DINH_LINE_RE.match(first_block.text.strip()):
            return

    ten_loai_rule = rules.elements["ten_loai"]
    p = doc.add_paragraph()
    p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    pf = p.paragraph_format
    pf.first_line_indent = Mm(_ZERO_BORDER_WIDTH)
    pf.space_before = Pt(6)
    pf.space_after = Pt(6)
    pf.line_spacing = float(rules.elements["noi_dung"].extra["line_spacing"]["default"])
    pf.keep_with_next = True

    run = p.add_run("QUYẾT ĐỊNH:")
    _apply_run_style(
        run,
        font_name=rules.font.name,
        color_hex=rules.font.color,
        size_pt=float(ten_loai_rule.size_pt.default),
        bold=True,
        italic=False,
    )


def _compute_proportional_col_widths(
    rows: Sequence[Sequence[str]],
    printable_width_mm: float,
    col_count: int,
) -> list[float]:
    max_lens = [1] * col_count
    for row in rows:
        for idx in range(min(col_count, len(row))):
            max_lens[idx] = max(max_lens[idx], len(row[idx].strip()))
    total_len = sum(max_lens) or col_count
    return [printable_width_mm * (col_len / total_len) for col_len in max_lens]


def _build_body_blocks(
    doc: Document,
    blocks: Sequence[Union[Block, Mapping[str, Any]]],
    rules: RuleSet,
    printable_width_mm: float,
) -> None:
    noi_dung_rule = rules.elements["noi_dung"]
    line_spacing = float(noi_dung_rule.extra["line_spacing"]["default"])
    default_indent = float(noi_dung_rule.extra["first_line_indent_mm"]["default"])
    heading_levels = rules.layout["heading_levels"]
    bullet_cfg = rules.layout["bullet"]
    table_cfg = rules.layout["table"]

    for raw_block in blocks:
        block = Block.from_dict(raw_block)

        if block.type == "heading":
            lvl_key = str(block.level) if str(block.level) in heading_levels else "1"
            h_cfg = heading_levels[lvl_key]
            dieu_match = _DIEU_PREFIX_RE.match(block.text.strip())
            p = doc.add_paragraph()
            if dieu_match and dieu_match.group(2):
                p.alignment = _ALIGN_MAP[block.align or noi_dung_rule.align]
                pf = p.paragraph_format
                pf.first_line_indent = Mm(float(h_cfg["first_line_indent_mm"]))
                pf.space_before = Pt(float(h_cfg["space_before_pt"]))
                pf.space_after = Pt(float(h_cfg["space_after_pt"]))
                pf.line_spacing = line_spacing

                prefix_run = p.add_run(f"{dieu_match.group(1)} ")
                _apply_run_style(
                    prefix_run,
                    font_name=rules.font.name,
                    color_hex=rules.font.color,
                    size_pt=float(h_cfg["size_pt"]["default"]),
                    bold=True,
                    italic=False,
                )
                body_run = p.add_run(dieu_match.group(2))
                _apply_run_style(
                    body_run,
                    font_name=rules.font.name,
                    color_hex=rules.font.color,
                    size_pt=noi_dung_rule.size_pt.default,
                    bold=False,
                    italic=False,
                )
            else:
                p.alignment = _ALIGN_MAP[block.align or h_cfg["align"]]
                pf = p.paragraph_format
                pf.first_line_indent = Mm(float(h_cfg["first_line_indent_mm"]))
                pf.space_before = Pt(float(h_cfg["space_before_pt"]))
                pf.space_after = Pt(float(h_cfg["space_after_pt"]))
                pf.line_spacing = line_spacing
                pf.keep_with_next = True

                run = p.add_run(block.text.strip())
                _apply_run_style(
                    run,
                    font_name=rules.font.name,
                    color_hex=rules.font.color,
                    size_pt=float(h_cfg["size_pt"]["default"]),
                    bold=bool(h_cfg["bold"]),
                    italic=bool(h_cfg["italic"]),
                )

        elif block.type == "paragraph":
            p = doc.add_paragraph()
            p.alignment = _ALIGN_MAP[block.align or noi_dung_rule.align]
            pf = p.paragraph_format
            pf.first_line_indent = Mm(default_indent)
            pf.space_before = Pt(_ZERO_BORDER_WIDTH)
            pf.space_after = Pt(noi_dung_rule.space_after_pt)
            pf.line_spacing = line_spacing

            run = p.add_run(block.text)
            _apply_run_style(
                run,
                font_name=rules.font.name,
                color_hex=rules.font.color,
                size_pt=noi_dung_rule.size_pt.default,
                bold=noi_dung_rule.bold,
                italic=noi_dung_rule.italic,
            )

        elif block.type == "bullet":
            p = doc.add_paragraph()
            p.alignment = _ALIGN_MAP[block.align or noi_dung_rule.align]
            pf = p.paragraph_format
            left_indent_mm = float(bullet_cfg["left_indent_mm"])
            hanging_mm = float(bullet_cfg["hanging_indent_mm"])
            pf.left_indent = Mm(left_indent_mm + hanging_mm)
            pf.first_line_indent = Mm(-hanging_mm)
            pf.space_before = Pt(_ZERO_BORDER_WIDTH)
            pf.space_after = Pt(float(bullet_cfg["space_after_pt"]))
            pf.line_spacing = line_spacing

            prefix = str(bullet_cfg["prefix"])
            clean_text = block.text.strip()
            full_text = clean_text if clean_text.startswith(prefix.strip()) else f"{prefix}{clean_text}"
            run = p.add_run(full_text)
            _apply_run_style(
                run,
                font_name=rules.font.name,
                color_hex=rules.font.color,
                size_pt=noi_dung_rule.size_pt.default,
                bold=noi_dung_rule.bold,
                italic=noi_dung_rule.italic,
            )

        elif block.type == "table":
            if not block.rows:
                continue
            col_count = max(len(r) for r in block.rows)
            if col_count == 0:
                continue

            table = doc.add_table(rows=len(block.rows), cols=col_count)
            table.alignment = WD_TABLE_ALIGNMENT.CENTER
            table.autofit = True
            _set_table_borders(
                table,
                border_val="single",
                sz_eighth_pt=int(table_cfg["border_sz_eighth_pt"]),
                color_hex=rules.font.color,
            )

            col_widths = (
                list(block.col_widths_mm)
                if block.col_widths_mm and len(block.col_widths_mm) == col_count
                else _compute_proportional_col_widths(block.rows, printable_width_mm, col_count)
            )
            cell_margin = float(table_cfg["cell_margin_mm"])
            cell_font_pt = float(table_cfg["font_size_pt"])
            header_bold = bool(table_cfg["header_bold"])

            for r_idx, row_values in enumerate(block.rows):
                row = table.rows[r_idx]
                _mark_row_cant_split(row)
                is_header_row = block.has_header and r_idx == 0
                if is_header_row:
                    trPr = row._tr.get_or_add_trPr()
                    if trPr.find(qn("w:tblHeader")) is None:
                        trPr.append(OxmlElement("w:tblHeader"))

                for c_idx in range(col_count):
                    cell = row.cells[c_idx]
                    cell.width = Mm(col_widths[c_idx])
                    _set_cell_margins(cell, cell_margin)
                    cell.vertical_alignment = WD_ALIGN_VERTICAL.CENTER

                    cell_p = cell.paragraphs[0]
                    cell_p.text = ""
                    cell_p.alignment = (
                        WD_ALIGN_PARAGRAPH.CENTER if is_header_row else WD_ALIGN_PARAGRAPH.LEFT
                    )
                    cell_p.paragraph_format.first_line_indent = Mm(_ZERO_BORDER_WIDTH)
                    cell_p.paragraph_format.space_before = Pt(_ZERO_BORDER_WIDTH)
                    cell_p.paragraph_format.space_after = Pt(_ZERO_BORDER_WIDTH)
                    cell_p.paragraph_format.line_spacing = line_spacing

                    val = row_values[c_idx] if c_idx < len(row_values) else ""
                    run = cell_p.add_run(str(val))
                    _apply_run_style(
                        run,
                        font_name=rules.font.name,
                        color_hex=rules.font.color,
                        size_pt=cell_font_pt,
                        bold=is_header_row and header_bold,
                        italic=False,
                    )

            spacer = doc.add_paragraph()
            spacer.paragraph_format.first_line_indent = Mm(_ZERO_BORDER_WIDTH)
            spacer.paragraph_format.space_before = Pt(_ZERO_BORDER_WIDTH)
            spacer.paragraph_format.space_after = Pt(float(table_cfg["space_after_pt"]))
            spacer.paragraph_format.line_spacing = float(_ONE_SPACE)
            spacer_run = spacer.add_run("")
            _apply_run_style(
                spacer_run,
                font_name=rules.font.name,
                color_hex=rules.font.color,
                size_pt=float(_ONE_SPACE),
            )


def _load_storage_image_bytes(
    storage: Optional[StorageBackend],
    storage_key: Optional[str],
    label: str,
) -> Optional[bytes]:
    if not storage_key or not storage_key.strip():
        return None
    if storage is None:
        raise ValueError(
            f"Yêu cầu StorageBackend hợp lệ để nạp ảnh {label} ('{storage_key}'); không đọc đường dẫn ngoài."
        )
    with storage.open(storage_key.strip()) as handle:
        data = handle.read()
    if not data:
        raise ValueError(f"Tập tin ảnh {label} tại '{storage_key}' bị rỗng.")
    return data


def _build_signature_block(
    doc: Document,
    draft: DraftData,
    rules: RuleSet,
    printable_width_mm: float,
    *,
    storage: Optional[StorageBackend],
) -> None:
    sig_cfg = rules.layout["signature_table"]
    left_w = printable_width_mm * float(sig_cfg["left_ratio"])
    right_w = printable_width_mm * float(sig_cfg["right_ratio"])

    table = doc.add_table(rows=1, cols=2)
    table.alignment = WD_TABLE_ALIGNMENT.CENTER
    _set_table_borders(
        table,
        border_val="none",
        sz_eighth_pt=_ZERO_BORDER_WIDTH,
        color_hex=rules.font.color,
    )
    _set_table_fixed_widths(table, (left_w, right_w))
    _mark_row_cant_split(table.rows[0])

    left_cell = table.cell(0, 0)
    right_cell = table.cell(0, 1)
    for cell in (left_cell, right_cell):
        cell.vertical_alignment = WD_ALIGN_VERTICAL.TOP
        _set_cell_margins(cell, _ZERO_BORDER_WIDTH)

    # Cột trái: Nơi nhận (tiêu đề nghiêng đậm 12, danh sách gạch đầu dòng 11, kết thúc "- Lưu: VT, ...")
    nn_rule = rules.elements["noi_nhan"]
    nn_header = nn_rule.extra["header"]
    nn_fmt = rules.layout["noi_nhan_format"]
    bullet_prefix = str(nn_fmt["bullet_prefix"])
    luu_prefix = str(nn_fmt["luu_prefix"])
    luu_default = str(nn_fmt["luu_default"])

    raw_recipients = [item.strip() for item in draft.noi_nhan if item and item.strip()]
    regular_lines: list[str] = []
    luu_line: Optional[str] = None
    for item in raw_recipients:
        clean_item = item.lstrip("- ").strip()
        if clean_item.lower().startswith("lưu:"):
            luu_line = f"{bullet_prefix}{clean_item}"
        else:
            regular_lines.append(f"{bullet_prefix}{clean_item}")

    if luu_line is None:
        if draft.nguoi_soan_so_ban and draft.nguoi_soan_so_ban.strip():
            luu_line = f"{luu_prefix}{luu_default}, {draft.nguoi_soan_so_ban.strip()}."
        else:
            luu_line = f"{luu_prefix}{luu_default}."

    all_nn_lines = [*regular_lines, luu_line]

    p_hdr = _add_element_paragraph(
        left_cell,
        str(nn_header["text"]),
        nn_rule,
        rules,
        size_pt_override=float(nn_header["size_pt"]["default"]),
        bold_override=bool(nn_header["bold"]),
        italic_override=bool(nn_header["italic"]),
        keep_with_next=True,
        first_paragraph=left_cell.paragraphs[0],
    )
    p_hdr.paragraph_format.keep_together = True

    for idx, line in enumerate(all_nn_lines):
        is_last_line = idx == len(all_nn_lines) - 1
        p_item = _add_element_paragraph(
            left_cell,
            line,
            nn_rule,
            rules,
            keep_with_next=not is_last_line,
        )
        p_item.paragraph_format.keep_together = True

    # Cột phải: Quyền hạn ký (nếu có) -> Chức vụ ký IN HOA đậm -> Khoảng ký / ảnh chữ ký & dấu -> Họ tên ký đậm
    qh_ky = _normalize_quyen_han_ky(draft.quyen_han_ky, rules)
    chuc_vu_rule = rules.elements["chuc_vu_ky"]
    ho_ten_rule = rules.elements["ho_ten_ky"]
    qh_cfg = rules.layout["quyen_han_ky"]

    chuc_vu_raw = draft.chuc_vu_ky.strip()
    chuc_vu_lines = [ln.strip() for ln in chuc_vu_raw.splitlines() if ln.strip()] or [""]

    right_first_used = False
    first_right_p = right_cell.paragraphs[0]

    if qh_ky and not chuc_vu_lines[0].upper().startswith(qh_ky):
        p_qh = right_cell.paragraphs[0]
        p_qh.text = ""
        p_qh.alignment = _ALIGN_MAP[qh_cfg["align"]]
        p_qh.paragraph_format.first_line_indent = Mm(_ZERO_BORDER_WIDTH)
        p_qh.paragraph_format.space_before = Pt(_ZERO_BORDER_WIDTH)
        p_qh.paragraph_format.space_after = Pt(float(qh_cfg["space_after_pt"]))
        p_qh.paragraph_format.keep_with_next = True
        p_qh.paragraph_format.keep_together = True
        qh_run = p_qh.add_run(qh_ky.upper() if qh_cfg["uppercase"] else qh_ky)
        _apply_run_style(
            qh_run,
            font_name=rules.font.name,
            color_hex=rules.font.color,
            size_pt=float(qh_cfg["size_pt"]["default"]),
            bold=bool(qh_cfg["bold"]),
            italic=bool(qh_cfg["italic"]),
        )
        right_first_used = True

    sig_bytes = _load_storage_image_bytes(storage, draft.signature_image_key, "chữ ký")
    stamp_bytes = _load_storage_image_bytes(storage, draft.stamp_image_key, "con dấu")
    has_media = bool(sig_bytes or stamp_bytes)

    for idx, line in enumerate(chuc_vu_lines):
        is_last_cv = idx == len(chuc_vu_lines) - 1
        space_after = (
            float(_ZERO_BORDER_WIDTH)
            if (has_media or not is_last_cv)
            else chuc_vu_rule.space_after_pt
        )
        p_cv = _add_element_paragraph(
            right_cell,
            line,
            chuc_vu_rule,
            rules,
            space_after_override=space_after,
            keep_with_next=True,
            first_paragraph=None if right_first_used else first_right_p,
        )
        p_cv.paragraph_format.keep_together = True
        right_first_used = True

    if has_media:
        media_cfg = rules.layout["signature_media"]
        p_media = right_cell.add_paragraph()
        p_media.alignment = _ALIGN_MAP[chuc_vu_rule.align]
        p_media.paragraph_format.first_line_indent = Mm(_ZERO_BORDER_WIDTH)
        p_media.paragraph_format.space_before = Pt(float(_ONE_SPACE))
        p_media.paragraph_format.space_after = Pt(float(_ONE_SPACE))
        p_media.paragraph_format.keep_with_next = True
        p_media.paragraph_format.keep_together = True
        if stamp_bytes:
            r_stamp = p_media.add_run()
            _apply_run_style(
                r_stamp,
                font_name=rules.font.name,
                color_hex=rules.font.color,
                size_pt=ho_ten_rule.size_pt.default,
            )
            r_stamp.add_picture(
                io.BytesIO(stamp_bytes),
                width=Mm(float(media_cfg["stamp_width_mm"])),
            )
        if sig_bytes:
            r_sig = p_media.add_run()
            _apply_run_style(
                r_sig,
                font_name=rules.font.name,
                color_hex=rules.font.color,
                size_pt=ho_ten_rule.size_pt.default,
            )
            r_sig.add_picture(
                io.BytesIO(sig_bytes),
                width=Mm(float(media_cfg["signature_width_mm"])),
            )

    p_ht = _add_element_paragraph(
        right_cell,
        draft.ho_ten_ky.strip(),
        ho_ten_rule,
        rules,
        keep_with_next=False,
    )
    p_ht.paragraph_format.keep_together = True


def build_docx(
    draft: DraftData,
    *,
    rules: Optional[RuleSet] = None,
    storage: Optional[StorageBackend] = None,
) -> bytes:
    """
    Dựng tập tin .docx (bytes) thuần python-docx theo thể thức Nghị định 30/2020/NĐ-CP.
    Không gọi CSDL, mọi thông số thể thức đọc từ RuleSet.
    """
    active_rules = rules or load_rules()
    doc_type_rule = active_rules.get_doc_type(draft.doc_type)

    if isinstance(draft.ngay_ban_hanh, str):
        ngay = date.fromisoformat(draft.ngay_ban_hanh.strip())
    elif isinstance(draft.ngay_ban_hanh, date):
        ngay = draft.ngay_ban_hanh
    else:
        ngay = date.today()

    doc = Document()
    _configure_base_styles(doc, active_rules)
    printable_width_mm = _configure_page_and_header_footer(doc, active_rules, draft)

    _build_header_block(
        doc,
        draft,
        active_rules,
        printable_width_mm,
        ngay=ngay,
        doc_type_rule=doc_type_rule,
    )
    _build_title_and_trich_yeu(
        doc,
        draft,
        active_rules,
        printable_width_mm,
        doc_type_rule=doc_type_rule,
    )
    _build_can_cu(doc, draft.can_cu, active_rules)
    _build_decision_command_line(
        doc,
        active_rules,
        draft.noi_dung,
        doc_type_rule=doc_type_rule,
    )
    _build_body_blocks(doc, draft.noi_dung, active_rules, printable_width_mm)
    _build_signature_block(
        doc,
        draft,
        active_rules,
        printable_width_mm,
        storage=storage,
    )

    buffer = io.BytesIO()
    doc.save(buffer)
    return buffer.getvalue()

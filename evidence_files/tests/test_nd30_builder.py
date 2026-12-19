from datetime import date
import io
import shutil
import subprocess
from unittest.mock import patch

from docx import Document
from docx.oxml.ns import qn
import pytest

from evidence_files.nd30.builder import (
    Block,
    DraftData,
    build_docx,
    format_date_vn,
    format_so_ky_hieu,
)
from evidence_files.nd30.loader import load_rules
from evidence_files.services.render_service import PdfConversionError, render_docx, render_pdf


def _make_sample_draft(doc_type: str = "QD", **overrides) -> DraftData:
    base = DraftData(
        doc_type=doc_type,
        co_quan_chu_quan="BỘ GIÁO DỤC VÀ ĐÀO TẠO",
        co_quan_ban_hanh="TRƯỜNG ĐẠI HỌC CÔNG NGHỆ THÔNG TIN",
        so=5,
        ky_hieu=f"{doc_type}-ĐHCNTT",
        dia_danh="TP. Hồ Chí Minh",
        ngay_ban_hanh=date(2026, 1, 5),
        trich_yeu="Về việc ban hành quy chế đánh giá chuẩn đầu ra chương trình đào tạo",
        can_cu=[
            "Căn cứ Luật Giáo dục đại học ngày 18 tháng 6 năm 2012",
            "Căn cứ Thông tư số 04/2016/TT-BGDĐT ngày 14 tháng 3 năm 2016",
        ],
        kinh_gui="Phòng Đảm bảo chất lượng" if doc_type in {"CV", "TTR", "BC"} else None,
        noi_dung=[
            Block(type="heading", level=1, text="Điều 1. Phạm vi điều chỉnh và đối tượng áp dụng"),
            Block(type="paragraph", text="Văn bản này quy định quy trình rà soát minh chứng theo chuẩn kiểm định."),
            Block(type="bullet", text="Áp dụng đối với toàn bộ chương trình đào tạo trình độ đại học."),
            Block(
                type="table",
                rows=[
                    ["STT", "Mã minh chứng", "Đơn vị phụ trách"],
                    ["1", "H1.01.01.01", "Phòng Đào tạo"],
                    ["2", "H1.01.01.02", "Khoa CNTT"],
                ],
                has_header=True,
            ),
        ],
        quyen_han_ky="KT.",
        chuc_vu_ky="PHÓ HIỆU TRƯỞNG",
        ho_ten_ky="Nguyễn Văn An",
        noi_nhan=["Như Điều 1", "Các Khoa trực thuộc", "Lưu: VT, ĐBCL"],
    )
    for k, v in overrides.items():
        setattr(base, k, v)
    return base


def _iter_all_document_paragraphs(doc: Document):
    for p in doc.paragraphs:
        yield p
    for table in doc.tables:
        for row in table.rows:
            for cell in row.cells:
                for p in cell.paragraphs:
                    yield p
    for section in doc.sections:
        for container in (
            section.header,
            section.first_page_header,
            section.footer,
            section.first_page_footer,
        ):
            for p in container.paragraphs:
                yield p


def test_page_is_a4_and_margins_in_range():
    rules = load_rules()
    docx_bytes = build_docx(_make_sample_draft("QD"), rules=rules)
    doc = Document(io.BytesIO(docx_bytes))
    section = doc.sections[0]

    width_mm = round(section.page_width.mm, 1)
    height_mm = round(section.page_height.mm, 1)
    assert width_mm == pytest.approx(rules.page.width_mm, abs=0.5)
    assert height_mm == pytest.approx(rules.page.height_mm, abs=0.5)

    margins = {
        "top": round(section.top_margin.mm, 1),
        "bottom": round(section.bottom_margin.mm, 1),
        "left": round(section.left_margin.mm, 1),
        "right": round(section.right_margin.mm, 1),
    }
    for side in ("top", "bottom", "left", "right"):
        low, high = getattr(rules.page.margins_mm, side)
        assert low <= margins[side] <= high


def test_font_is_times_new_roman_black_everywhere():
    rules = load_rules()
    docx_bytes = build_docx(_make_sample_draft("QD"), rules=rules)
    doc = Document(io.BytesIO(docx_bytes))

    expected_font = rules.font.name
    expected_color = rules.font.color.upper()

    normal_style = doc.styles["Normal"]
    assert normal_style.font.name == expected_font
    assert str(normal_style.font.color.rgb).upper() == expected_color
    rFonts = normal_style._element.get_or_add_rPr().find(qn("w:rFonts"))
    assert rFonts is not None
    for attr in ("ascii", "hAnsi", "cs", "eastAsia"):
        assert rFonts.get(qn(f"w:{attr}")) == expected_font

    for p in _iter_all_document_paragraphs(doc):
        for run in p.runs:
            assert run.font.name == expected_font
            assert str(run.font.color.rgb).upper() == expected_color
            run_fonts = run._r.get_or_add_rPr().find(qn("w:rFonts"))
            assert run_fonts is not None
            assert run_fonts.get(qn("w:eastAsia")) == expected_font
            assert run_fonts.get(qn("w:cs")) == expected_font


def test_first_page_has_no_page_number_other_pages_do():
    docx_bytes = build_docx(_make_sample_draft("QD"))
    doc = Document(io.BytesIO(docx_bytes))
    section = doc.sections[0]

    assert section.different_first_page_header_footer is True

    first_header_xml = "".join(p._p.xml for p in section.first_page_header.paragraphs)
    assert "PAGE" not in first_header_xml

    other_header_xml = "".join(p._p.xml for p in section.header.paragraphs)
    assert "PAGE" in other_header_xml
    assert section.header.paragraphs[0].alignment == 1  # WD_ALIGN_PARAGRAPH.CENTER


def test_date_format_pads_day_and_month():
    assert format_date_vn(date(2026, 1, 5)) == "ngày 05 tháng 01 năm 2026"
    assert format_date_vn(date(2026, 2, 9), "Hà Nội") == "Hà Nội, ngày 09 tháng 02 năm 2026"
    assert format_date_vn(date(2026, 3, 5), "TP. Hồ Chí Minh") == "TP. Hồ Chí Minh, ngày 05 tháng 3 năm 2026"
    assert format_date_vn(date(2026, 12, 18), "Đà Nẵng") == "Đà Nẵng, ngày 18 tháng 12 năm 2026"


def test_so_ky_hieu_format():
    rules = load_rules()
    assert format_so_ky_hieu(5, "QĐ-ĐHCNTT", rules=rules) == "Số: 05/QĐ-ĐHCNTT"
    assert format_so_ky_hieu("9", "CV-ĐBCL", rules=rules) == "Số: 09/CV-ĐBCL"
    assert format_so_ky_hieu(10, "TB-HĐT", rules=rules) == "Số: 10/TB-HĐT"
    assert format_so_ky_hieu(125, "KH-CNTT", rules=rules) == "Số: 125/KH-CNTT"


def test_signature_block_kept_together():
    docx_bytes = build_docx(_make_sample_draft("QD"))
    doc = Document(io.BytesIO(docx_bytes))
    signature_table = doc.tables[-1]
    sig_row = signature_table.rows[0]

    trPr = sig_row._tr.trPr
    assert trPr is not None and trPr.find(qn("w:cantSplit")) is not None

    right_paragraphs = sig_row.cells[1].paragraphs
    assert len(right_paragraphs) >= 3
    for p in right_paragraphs[:-1]:
        assert p.paragraph_format.keep_with_next is True

    left_paragraphs = sig_row.cells[0].paragraphs
    assert len(left_paragraphs) >= 2
    for p in left_paragraphs[:-1]:
        assert p.paragraph_format.keep_with_next is True


@pytest.mark.skipif(
    not (shutil.which("libreoffice") or shutil.which("soffice")),
    reason="Cần cài đặt LibreOffice (libreoffice-writer) để chuyển đổi PDF thực tế.",
)
def test_all_doc_types_render_and_convert_to_pdf():
    rules = load_rules()
    for code in rules.doc_types:
        draft = _make_sample_draft(code)
        docx_bytes = render_docx(draft, rules=rules)
        assert len(docx_bytes) > 0
        doc = Document(io.BytesIO(docx_bytes))
        assert len(doc.tables) >= 2

        pdf_bytes = render_pdf(docx_bytes, rules=rules)
        assert pdf_bytes.startswith(b"%PDF")


def test_pdf_conversion_timeout_raises_error():
    docx_bytes = build_docx(_make_sample_draft("CV"))
    with patch("evidence_files.services.render_service.shutil.which", return_value="/usr/bin/libreoffice"):
        with patch(
            "evidence_files.services.render_service.subprocess.run",
            side_effect=subprocess.TimeoutExpired(cmd="libreoffice", timeout=60),
        ):
            with pytest.raises(PdfConversionError, match="60s"):
                render_pdf(docx_bytes, timeout_seconds=60)


def test_decision_contains_centered_bold_quyet_dinh_after_can_cu():
    docx_bytes = build_docx(_make_sample_draft("QD"))
    doc = Document(io.BytesIO(docx_bytes))
    texts = [p.text.strip() for p in doc.paragraphs]

    idx_can_cu = max(i for i, t in enumerate(texts) if t.startswith("Căn cứ"))
    idx_cmd = texts.index("QUYẾT ĐỊNH:")
    idx_dieu1 = next(i for i, t in enumerate(texts) if t.startswith("Điều 1."))

    assert idx_can_cu < idx_cmd < idx_dieu1
    cmd_p = doc.paragraphs[idx_cmd]
    assert cmd_p.alignment == 1  # WD_ALIGN_PARAGRAPH.CENTER
    assert cmd_p.runs[0].bold is True

    dieu_p = doc.paragraphs[idx_dieu1]
    assert dieu_p.runs[0].text.strip() == "Điều 1."
    assert dieu_p.runs[0].bold is True
    assert dieu_p.runs[1].bold is False


from datetime import date
import io

from docx import Document
from docx.shared import Mm, Pt, RGBColor
import pytest

from evidence_files.constants import (
    AuditAction,
    EvidenceVersionSource,
    EvidenceVersionStatus,
)
from evidence_files.models import AuditLog, EvidenceCurrentVersion, EvidenceVersion, StoredFile
from evidence_files.nd30.builder import Block, DraftData, build_docx
from evidence_files.nd30.checker import autofix_docx, check_docx
from evidence_files.nd30.loader import load_rules
from evidence_files.services.compliance_service import apply_autofix, run_check
from evidence_files.services.storage import LocalStorage


def _build_valid_qd_bytes() -> bytes:
    draft = DraftData(
        doc_type="QD",
        co_quan_chu_quan="BỘ GIÁO DỤC VÀ ĐÀO TẠO",
        co_quan_ban_hanh="TRƯỜNG ĐẠI HỌC CÔNG NGHỆ THÔNG TIN",
        so=5,
        ky_hieu="QĐ-ĐHCNTT",
        dia_danh="TP. Hồ Chí Minh",
        ngay_ban_hanh=date(2026, 1, 5),
        trich_yeu="Về việc ban hành quy trình đánh giá chuẩn đầu ra",
        can_cu=[
            "Căn cứ Luật Giáo dục đại học năm 2012",
            "Căn cứ Nghị định 30/2020/NĐ-CP ngày 05 tháng 3 năm 2020",
        ],
        noi_dung=[
            Block(type="heading", level=1, text="Điều 1. Phạm vi điều chỉnh"),
            Block(type="paragraph", text="Quy trình này áp dụng cho toàn bộ các khoa chuyên môn."),
        ],
        quyen_han_ky="KT.",
        chuc_vu_ky="PHÓ HIỆU TRƯỞNG",
        ho_ten_ky="Nguyễn Văn An",
        noi_nhan=["Như Điều 1", "Lưu: VT, ĐBCL"],
    )
    return build_docx(draft)


def test_generated_docx_scores_at_least_95():
    rules = load_rules()
    docx_bytes = _build_valid_qd_bytes()
    report = check_docx(docx_bytes, doc_type="QD", rules=rules)

    assert report.rule_set_version == rules.rule_set_version
    assert report.score >= 95
    assert report.grade == "A"
    assert report.counts["error"] == 0


def test_wrong_font_detected_and_autofixable():
    rules = load_rules()
    doc = Document(io.BytesIO(_build_valid_qd_bytes()))
    for p in doc.paragraphs:
        for run in p.runs:
            if run.text.strip():
                run.font.name = "Arial"
                run.font.color.rgb = RGBColor(0xFF, 0x00, 0x00)
                break
    buf = io.BytesIO()
    doc.save(buf)

    report = check_docx(buf.getvalue(), doc_type="QD", rules=rules)
    font_issues = [i for i in report.issues if i.rule_id == rules.font.rule_id]
    assert len(font_issues) >= 1
    assert all(i.auto_fixable for i in font_issues)
    assert "tìm thấy" in font_issues[0].message_vi.lower()
    assert "yêu cầu" in font_issues[0].message_vi.lower()


def test_margin_out_of_range_detected():
    rules = load_rules()
    doc = Document(io.BytesIO(_build_valid_qd_bytes()))
    doc.sections[0].left_margin = Mm(10)
    buf = io.BytesIO()
    doc.save(buf)

    report = check_docx(buf.getvalue(), doc_type="QD", rules=rules)
    left_margin_rule = rules.page.margin_rules["left"].rule_id
    margin_issues = [i for i in report.issues if i.rule_id == left_margin_rule]
    assert len(margin_issues) == 1
    assert margin_issues[0].auto_fixable is True


def test_missing_page_number_detected():
    rules = load_rules()
    doc = Document(io.BytesIO(_build_valid_qd_bytes()))
    for p in doc.sections[0].header.paragraphs:
        p._p.clear_content()
    buf = io.BytesIO()
    doc.save(buf)

    report = check_docx(buf.getvalue(), doc_type="QD", rules=rules)
    page_num_rule = rules.elements["so_trang"].rule_id
    issues = [i for i in report.issues if i.rule_id == page_num_rule]
    assert len(issues) >= 1
    assert issues[0].auto_fixable is True


def test_first_page_number_shown_is_error():
    rules = load_rules()
    doc = Document(io.BytesIO(_build_valid_qd_bytes()))
    doc.sections[0].different_first_page_header_footer = False
    buf = io.BytesIO()
    doc.save(buf)

    report = check_docx(buf.getvalue(), doc_type="QD", rules=rules)
    page_num_rule = rules.elements["so_trang"].rule_id
    first_page_errors = [
        i for i in report.issues if i.rule_id == page_num_rule and i.severity == "error"
    ]
    assert len(first_page_errors) == 1
    assert first_page_errors[0].auto_fixable is True


def test_date_without_leading_zero_detected():
    rules = load_rules()
    doc = Document(io.BytesIO(_build_valid_qd_bytes()))
    replaced = False
    for row in doc.tables[0].rows:
        for cell in row.cells:
            for p in cell.paragraphs:
                if "ngày 05 tháng 01" in p.text:
                    for run in p.runs:
                        if "ngày 05 tháng 01" in run.text:
                            run.text = run.text.replace("ngày 05 tháng 01", "ngày 5 tháng 1")
                            replaced = True
    assert replaced
    buf = io.BytesIO()
    doc.save(buf)

    report = check_docx(buf.getvalue(), doc_type="QD", rules=rules)
    date_rule = rules.elements["dia_danh_ngay"].rule_id
    date_issues = [i for i in report.issues if i.rule_id == date_rule]
    assert len(date_issues) >= 1
    assert any(i.auto_fixable for i in date_issues)


def test_score_never_below_zero():
    rules = load_rules()
    doc = Document()
    sec = doc.sections[0]
    sec.page_width = Mm(150)
    sec.page_height = Mm(200)
    sec.top_margin = Mm(5)
    sec.bottom_margin = Mm(5)
    sec.left_margin = Mm(5)
    sec.right_margin = Mm(5)
    for idx in range(5):
        p = doc.add_paragraph()
        r = p.add_run(f"Đoạn sai toàn bộ {idx}")
        r.font.name = "Calibri"
        r.font.size = Pt(9)
        r.font.color.rgb = RGBColor(0x00, 0x00, 0xFF)
    tbl = doc.add_table(rows=1, cols=2)
    r_tbl = tbl.cell(0, 0).paragraphs[0].add_run("Sai bảng")
    r_tbl.font.name = "Arial"
    buf = io.BytesIO()
    doc.save(buf)

    report = check_docx(buf.getvalue(), doc_type="QD", rules=rules)
    assert report.score == 0
    assert report.grade == "D"


def test_autofix_creates_new_version_keeps_original_and_current_unchanged(
    db, sample_user, sample_evidence_draft, tmp_path
):
    rules = load_rules()
    storage = LocalStorage(root_dir=str(tmp_path / "storage"))

    doc = Document(io.BytesIO(_build_valid_qd_bytes()))
    doc.sections[0].left_margin = Mm(12)
    doc.sections[0].different_first_page_header_footer = False
    for p in doc.paragraphs:
        for run in p.runs:
            if run.text.strip():
                run.font.name = "Arial"
    bad_buf = io.BytesIO()
    doc.save(bad_buf)
    bad_bytes = bad_buf.getvalue()

    evidence = sample_evidence_draft["evidence"]
    orig_version: EvidenceVersion = sample_evidence_draft["version"]
    orig_ptr: EvidenceCurrentVersion = sample_evidence_draft["current_pointer"]

    saved = storage.save(bad_bytes, "docx")
    orig_stored = StoredFile.objects.create(
        original_filename="H1.01.01.01_v1_bad.docx",
        storage_key=saved.storage_key,
        mime_type="application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        size_bytes=saved.size_bytes,
        sha256_hash=saved.sha256_hash,
        uploaded_by_id=sample_user["id"],
    )
    orig_version.docx_file = orig_stored
    orig_version.file_sha256 = saved.sha256_hash
    orig_version.save(update_fields=["docx_file", "file_sha256"])

    checked_before = run_check(orig_version.id, user=sample_user, doc_type="QD", rules=rules, storage=storage)
    assert checked_before.score < 95
    assert AuditLog.objects.filter(
        record_id=orig_version.id, action=AuditAction.FORMAT_CHECK
    ).exists()

    orig_version.refresh_from_db()
    assert orig_version.format_score == checked_before.score
    assert orig_version.format_check_json is not None

    result = apply_autofix(
        orig_version.id, user=sample_user, doc_type="QD", rules=rules, storage=storage, convert_pdf=False
    )

    assert result.new_version.id != orig_version.id
    assert result.new_version.version_no == orig_version.version_no + 1
    assert result.new_version.source == EvidenceVersionSource.AUTOFIX
    assert result.new_version.status == EvidenceVersionStatus.DRAFT
    assert result.after_report.score > result.before_report.score

    # Tập tin gốc và bản gốc không đổi
    with storage.open(orig_stored.storage_key) as stream:
        assert stream.read() == bad_bytes

    # evidence_current_version không đổi
    current_after = EvidenceCurrentVersion.objects.get(evidence=evidence, language_code="vi")
    assert current_after.current_version_id == orig_ptr.current_version_id


def test_autofix_does_not_change_text_content():
    rules = load_rules()
    doc = Document(io.BytesIO(_build_valid_qd_bytes()))
    doc.sections[0].left_margin = Mm(10)
    for p in doc.paragraphs:
        for run in p.runs:
            if run.text.strip():
                run.font.name = "Calibri"
    buf = io.BytesIO()
    doc.save(buf)

    original_texts = [p.text for p in doc.paragraphs]
    report = check_docx(buf.getvalue(), doc_type="QD", rules=rules)
    fixed_bytes, fixed_ids, _skipped = autofix_docx(buf.getvalue(), report.issues, rules=rules)
    assert len(fixed_ids) >= 2

    fixed_doc = Document(io.BytesIO(fixed_bytes))
    assert [p.text for p in fixed_doc.paragraphs] == original_texts


def test_unknown_doc_type_runs_generic_rules_only():
    rules = load_rules()
    doc = Document()
    sec = doc.sections[0]
    sec.page_width = Mm(rules.page.width_mm)
    sec.page_height = Mm(rules.page.height_mm)
    sec.top_margin = Mm(rules.page.default_margins_mm.top)
    sec.bottom_margin = Mm(rules.page.default_margins_mm.bottom)
    sec.left_margin = Mm(rules.page.default_margins_mm.left)
    sec.right_margin = Mm(rules.page.default_margins_mm.right)
    sec.different_first_page_header_footer = True

    p = doc.add_paragraph()
    run = p.add_run("Tài liệu minh chứng tổng hợp không theo mẫu hành chính cụ thể.")
    run.font.name = rules.font.name
    run.font.size = Pt(rules.elements["noi_dung"].size_pt.default)
    run.font.color.rgb = RGBColor.from_string(rules.font.color)

    buf = io.BytesIO()
    doc.save(buf)

    report = check_docx(buf.getvalue(), doc_type=None, rules=rules)
    assert report.detected_doc_type is None
    doc_specific_rule_ids = {
        rules.elements["quoc_hieu"].rule_id,
        rules.elements["tieu_ngu"].rule_id,
        rules.elements["so_ky_hieu"].rule_id,
        rules.elements["ten_loai"].rule_id,
        rules.elements["noi_nhan"].rule_id,
        *[dt.rule_id for dt in rules.doc_types.values()],
    }
    assert all(issue.rule_id not in doc_specific_rule_ids for issue in report.issues)

from datetime import date
import io
import time
import unicodedata

from docx import Document

from evidence_files.nd30.builder import Block, DraftData, build_docx
from evidence_files.nd30.loader import load_rules
from evidence_files.nd30.proofread import (
    autofix_text,
    full_report,
    proofread_docx,
    proofread_text,
)


def _doc_bytes_from_paragraphs(paragraphs: list[str]) -> bytes:
    doc = Document()
    for text in paragraphs:
        doc.add_paragraph(text)
    buf = io.BytesIO()
    doc.save(buf)
    return buf.getvalue()


def test_double_space_and_space_before_comma():
    rules = load_rules()
    ws_rule_id = rules.layout["proofread"]["rules"]["whitespace"]["rule_id"]
    docx_bytes = _doc_bytes_from_paragraphs(
        ["Văn bản  này có khoảng trắng thừa , cần chỉnh lại cho chuẩn."]
    )

    report = proofread_docx(docx_bytes, rules=rules)
    ws_issues = [i for i in report.issues if i.rule_id == ws_rule_id]
    loc_types = {i.location_type for i in ws_issues}

    assert "ws_double" in loc_types
    assert "ws_before_punct" in loc_types
    assert all(i.auto_fixable is True for i in ws_issues)
    assert any("ký tự" in i.location and "Đoạn 1" in i.location for i in ws_issues)

    fixed_bytes, fixed_ids, _skipped = autofix_text(docx_bytes, report.issues, rules=rules)
    assert ws_rule_id in fixed_ids
    fixed_doc = Document(io.BytesIO(fixed_bytes))
    assert fixed_doc.paragraphs[0].text == "Văn bản này có khoảng trắng thừa, cần chỉnh lại cho chuẩn."


def test_missing_space_after_period():
    rules = load_rules()
    ws_rule_id = rules.layout["proofread"]["rules"]["whitespace"]["rule_id"]
    docx_bytes = _doc_bytes_from_paragraphs(
        ["Câu thứ nhất kết thúc.Câu thứ hai viết dính liền."]
    )

    report = proofread_docx(docx_bytes, rules=rules)
    period_issues = [
        i for i in report.issues if i.rule_id == ws_rule_id and i.location_type == "ws_after_period"
    ]
    assert len(period_issues) == 1
    assert period_issues[0].found == ".C"
    assert period_issues[0].expected == ". C"
    assert period_issues[0].auto_fixable is True

    fixed_bytes, fixed_ids, _ = autofix_text(docx_bytes, report.issues, rules=rules)
    assert ws_rule_id in fixed_ids
    fixed_doc = Document(io.BytesIO(fixed_bytes))
    assert fixed_doc.paragraphs[0].text == "Câu thứ nhất kết thúc. Câu thứ hai viết dính liền."


def test_unbalanced_parentheses():
    rules = load_rules()
    punct_rule_id = rules.layout["proofread"]["rules"]["punctuation"]["rule_id"]
    docx_bytes = _doc_bytes_from_paragraphs(
        [
            "a) Điểm hợp lệ vẫn không bị báo nhầm dù có dấu ngoặc đơn đóng.",
            "Nội dung này mở ngoặc (nhưng quên đóng ngoặc ở cuối câu.",
        ]
    )

    report = proofread_docx(docx_bytes, rules=rules)
    bracket_issues = [
        i
        for i in report.issues
        if i.rule_id == punct_rule_id and i.location_type == "punct_unbalanced_bracket"
    ]
    assert len(bracket_issues) == 1
    assert "Đoạn 2" in bracket_issues[0].location
    assert bracket_issues[0].found == "("
    assert bracket_issues[0].auto_fixable is False


def test_unknown_abbreviation_warns_once():
    rules = load_rules()
    abbr_rule_id = rules.layout["proofread"]["rules"]["abbreviations"]["rule_id"]
    report = proofread_text(
        "\n".join(
            [
                "UBND và AUN-QA cùng CTĐT, GD&ĐT thuộc danh sách cho phép.",
                "Báo cáo ĐBCL phải nộp đúng hạn về Phòng Đảm bảo chất lượng.",
                "Ngoài ra đề tài NCKH cấp cơ sở sẽ nghiệm thu cuối năm.",
                "Mọi hồ sơ NCKH tiếp theo đều phải cập nhật vào hệ thống NCKH.",
            ]
        ),
        rules=rules,
    )

    abbr_issues = [i for i in report.issues if i.rule_id == abbr_rule_id]
    found_abbrs = [i.found for i in abbr_issues]

    assert "NCKH" in found_abbrs
    assert found_abbrs.count("NCKH") == 1
    for allowed in ("UBND", "AUN-QA", "CTĐT", "GD&ĐT"):
        assert allowed not in found_abbrs


def test_date_inline_numeric_format_warns():
    rules = load_rules()
    num_rule_id = rules.layout["proofread"]["rules"]["numbers_dates"]["rule_id"]
    report = proofread_text(
        "Cuộc họp tổ chức vào 5/3/2026 tại hội trường chính với tổng kinh phí 15,000,000 đồng.",
        rules=rules,
    )

    num_issues = [i for i in report.issues if i.rule_id == num_rule_id]
    date_issues = [i for i in num_issues if i.location_type == "date_inline_numeric"]
    thousand_issues = [i for i in num_issues if i.location_type == "number_thousand_comma"]

    assert len(date_issues) == 1
    assert date_issues[0].severity == "warning"
    assert date_issues[0].found == "5/3/2026"
    assert date_issues[0].expected == "ngày 05 tháng 3 năm 2026"
    assert len(thousand_issues) == 1
    assert thousand_issues[0].expected == "15.000.000"


def test_nfd_text_detected_and_nfc_fix_available():
    rules = load_rules()
    uni_rule_id = rules.layout["proofread"]["rules"]["unicode"]["rule_id"]
    nfd_sentence = unicodedata.normalize(
        "NFD", "Cộng hòa Xã hội Chủ nghĩa Việt Nam là tiêu chuẩn kiểm định."
    )
    assert unicodedata.normalize("NFC", nfd_sentence) != nfd_sentence

    docx_bytes = _doc_bytes_from_paragraphs([nfd_sentence])
    report = proofread_docx(docx_bytes, rules=rules)

    nfd_issues = [
        i for i in report.issues if i.rule_id == uni_rule_id and i.location_type == "unicode_nfd"
    ]
    assert len(nfd_issues) >= 1
    assert all(i.auto_fixable is True for i in nfd_issues)

    # Không tự sửa các lỗi chính tả khi gọi autofix_text
    fixed_bytes, fixed_ids, _skipped = autofix_text(docx_bytes, report.issues, rules=rules)
    assert uni_rule_id in fixed_ids
    fixed_doc = Document(io.BytesIO(fixed_bytes))
    fixed_text = fixed_doc.paragraphs[0].text
    assert unicodedata.normalize("NFC", fixed_text) == fixed_text


def test_misspelled_syllable_reported_as_info():
    rules = load_rules()
    spell_rule_id = rules.layout["proofread"]["rules"]["spelling"]["rule_id"]
    docx_bytes = _doc_bytes_from_paragraphs(
        ["Văn bản này có lỗi gõ tieengs Việt và quyet sai dấu thanh."]
    )

    report = proofread_docx(docx_bytes, rules=rules)
    spell_issues = [i for i in report.issues if i.rule_id == spell_rule_id]
    found_words = {i.found.lower() for i in spell_issues}

    assert {"tieengs", "quyet"}.issubset(found_words)
    assert all(i.severity == "info" for i in spell_issues)
    assert all(i.auto_fixable is False for i in spell_issues)

    # Autofix chỉ xử lý NFC và khoảng trắng, không đụng chính tả
    fixed_bytes, fixed_ids, skipped_ids = autofix_text(docx_bytes, report.issues, rules=rules)
    assert spell_rule_id not in fixed_ids
    assert spell_rule_id in skipped_ids
    assert Document(io.BytesIO(fixed_bytes)).paragraphs[0].text == (
        "Văn bản này có lỗi gõ tieengs Việt và quyet sai dấu thanh."
    )


def test_ignore_list_suppresses_proper_nouns():
    rules = load_rules()
    spell_rule_id = rules.layout["proofread"]["rules"]["spelling"]["rule_id"]
    sentence = "Đoàn đánh giá ngoài làm việc với đơn vị Bologna và Coursera tại cơ sở."

    report_default = proofread_text(sentence, rules=rules)
    flagged_default = {i.found for i in report_default.issues if i.rule_id == spell_rule_id}
    assert {"Bologna", "Coursera"}.issubset(flagged_default)

    report_ignored = proofread_text(
        sentence,
        rules=rules,
        ignore_words=["Bologna", "Coursera"],
    )
    flagged_ignored = {i.found for i in report_ignored.issues if i.rule_id == spell_rule_id}
    assert "Bologna" not in flagged_ignored
    assert "Coursera" not in flagged_ignored


def test_30_pages_under_5_seconds():
    rules = load_rules()
    paragraph_sample = (
        "Quy trình đánh giá chuẩn đầu ra chương trình đào tạo được áp dụng thống nhất "
        "trong toàn trường nhằm nâng cao chất lượng giảng dạy, nghiên cứu khoa học và phục vụ cộng đồng."
    )
    # ~30 trang hành chính (~480 đoạn văn, ~14.000 từ)
    blocks = [Block(type="heading", level=1, text="Điều 1. Phạm vi điều chỉnh và đối tượng áp dụng")]
    for _ in range(480):
        blocks.append(Block(type="paragraph", text=paragraph_sample))

    draft = DraftData(
        doc_type="QD",
        co_quan_chu_quan="BỘ GIÁO DỤC VÀ ĐÀO TẠO",
        co_quan_ban_hanh="TRƯỜNG ĐẠI HỌC CÔNG NGHỆ THÔNG TIN",
        so=12,
        ky_hieu="QĐ-ĐHCNTT",
        dia_danh="TP. Hồ Chí Minh",
        ngay_ban_hanh=date(2026, 3, 5),
        trich_yeu="Về việc ban hành quy trình đảm bảo chất lượng",
        can_cu=["Căn cứ Luật Giáo dục đại học ngày 18 tháng 6 năm 2012"],
        noi_dung=blocks,
        quyen_han_ky="KT.",
        chuc_vu_ky="PHÓ HIỆU TRƯỞNG",
        ho_ten_ky="Nguyễn Văn An",
        noi_nhan=["Như Điều 1", "Lưu: VT, ĐBCL"],
    )
    docx_bytes = build_docx(draft, rules=rules)

    start = time.perf_counter()
    combined = full_report(docx_bytes, doc_type="QD", rules=rules)
    elapsed = time.perf_counter() - start

    assert elapsed < 5.0
    assert combined.format_score == combined.format_report.score
    assert combined.text_score == combined.text_report.score
    expected_total = int(
        round(
            combined.format_score * rules.layout["proofread"]["score_weights"]["format"]
            + combined.text_score * rules.layout["proofread"]["score_weights"]["text"]
        )
    )
    assert combined.total_score == expected_total
    assert combined.score_weights["format"] == 0.7
    assert combined.score_weights["text"] == 0.3

from datetime import date
import hashlib
import json
from pathlib import Path
import subprocess
import sys
from types import SimpleNamespace
import pytest
from django.core.files.uploadedfile import SimpleUploadedFile
from rest_framework.test import APIClient

from evidence_files.constants import (
    AuditAction,
    EvidenceVersionSource,
    EvidenceVersionStatus,
)
from evidence_files.models import (
    AuditLog,
    EvidenceCurrentVersion,
    EvidenceVersion,
    StoredFile,
)
from evidence_files.nd30.builder import Block, DraftData, build_docx
from evidence_files.services import render_service
from evidence_files.services.nd30_service import reset_preview_rate_limits
from evidence_files.services.storage import LocalStorage


def _make_auth_user(user_dict: dict):
    return SimpleNamespace(
        id=user_dict["user_id"],
        user_id=user_dict["user_id"],
        is_authenticated=True,
    )


def _sample_draft_payload() -> dict:
    return {
        "doc_type": "QD",
        "co_quan_chu_quan": "BỘ GIÁO DỤC VÀ ĐÀO TẠO",
        "co_quan_ban_hanh": "TRƯỜNG ĐẠI HỌC CÔNG NGHỆ THÔNG TIN",
        "so": 7,
        "ky_hieu": "QĐ-ĐHCNTT",
        "dia_danh": "TP. Hồ Chí Minh",
        "ngay_ban_hanh": "2026-03-05",
        "ten_loai": "QUYẾT ĐỊNH",
        "trich_yeu": "Về việc ban hành quy trình kiểm định chất lượng chương trình đào tạo",
        "can_cu": [
            "Căn cứ Luật Giáo dục đại học ngày 18 tháng 6 năm 2012",
            "Căn cứ Nghị định số 30/2020/NĐ-CP ngày 05 tháng 3 năm 2020",
        ],
        "noi_dung": [
            {"type": "heading", "level": 1, "text": "Điều 1. Phạm vi điều chỉnh"},
            {
                "type": "paragraph",
                "text": "Quyết định này quy định quy trình rà soát và lưu trữ minh chứng kiểm định.",
            },
        ],
        "quyen_han_ky": "KT.",
        "chuc_vu_ky": "PHÓ HIỆU TRƯỞNG",
        "ho_ten_ky": "Nguyễn Văn An",
        "noi_nhan": ["Như Điều 1", "Lưu: VT, ĐBCL"],
    }


def _mock_libreoffice_success(monkeypatch):
    monkeypatch.setattr(render_service.shutil, "which", lambda cmd: "/usr/bin/libreoffice")

    def _fake_run(cmd, *args, **kwargs):
        outdir = Path(cmd[cmd.index("--outdir") + 1])
        (outdir / "document.pdf").write_bytes(b"%PDF-1.4\n% ND30 preview/compose test PDF\n%%EOF")
        return subprocess.CompletedProcess(cmd, 0, stdout="ok", stderr="")

    monkeypatch.setattr(render_service.subprocess, "run", _fake_run)


@pytest.mark.django_db
def test_compose_creates_new_version_with_docx_pdf_and_report(
    tmp_path,
    settings,
    monkeypatch,
    sample_user,
    sample_evidence_draft,
):
    """compose tạo evidence_version MỚI (TEMPLATE/DRAFT), lưu DOCX+PDF+sha256+full_report, không ghi text vào audit_log."""
    storage_dir = tmp_path / "nd30_storage"
    settings.STORAGE_ROOT = str(storage_dir)
    settings.EVIDENCE_STORAGE_ROOT = str(storage_dir)
    _mock_libreoffice_success(monkeypatch)

    evidence = sample_evidence_draft["evidence"]
    orig_version = sample_evidence_draft["version"]
    orig_ptr = sample_evidence_draft["current_pointer"]
    versions_before = EvidenceVersion.objects.filter(evidence=evidence).count()
    files_before = StoredFile.objects.count()

    client = APIClient()
    client.force_authenticate(user=_make_auth_user(sample_user))
    payload = _sample_draft_payload()

    resp = client.post(
        f"/api/evidences/{evidence.id}/compose/",
        data=payload,
        format="json",
    )

    assert resp.status_code == 201
    body = resp.json()
    assert body["version_no"] == orig_version.version_no + 1
    assert body["source"] == EvidenceVersionSource.TEMPLATE
    assert body["status"] == EvidenceVersionStatus.DRAFT
    assert body["format_score"] is not None
    assert "format_report" in body["report"]
    assert "text_report" in body["report"]

    assert EvidenceVersion.objects.filter(evidence=evidence).count() == versions_before + 1
    assert StoredFile.objects.count() == files_before + 2

    new_ver = EvidenceVersion.objects.get(id=body["version_id"])
    assert new_ver.docx_file_id is not None and new_ver.pdf_file_id is not None
    assert new_ver.format_check_json is not None
    assert new_ver.format_score == body["report"]["total_score"]

    storage = LocalStorage(str(storage_dir))
    docx_disk = storage.resolve_safe_path(new_ver.docx_file.storage_key)
    pdf_disk = storage.resolve_safe_path(new_ver.pdf_file.storage_key)
    assert docx_disk.is_file() and pdf_disk.is_file()
    assert hashlib.sha256(docx_disk.read_bytes()).hexdigest() == new_ver.file_sha256

    # Không thay đổi phiên bản hiện hành
    current_after = EvidenceCurrentVersion.objects.get(evidence=evidence, language_code="vi")
    assert current_after.current_version_id == orig_ptr.current_version_id

    # Audit log không chứa nội dung văn bản
    audit = AuditLog.objects.get(action=AuditAction.ND30_COMPOSE, record_id=new_ver.id)
    serialized_audit = json.dumps(audit.new_values or {}, ensure_ascii=False)
    assert "Quyết định này quy định quy trình rà soát" not in serialized_audit
    assert "Về việc ban hành quy trình kiểm định" not in serialized_audit


@pytest.mark.django_db(transaction=True)
def test_compose_pdf_failure_rolls_back_no_version(
    tmp_path,
    settings,
    monkeypatch,
    sample_user,
    sample_evidence_draft,
):
    """PDF dựng lỗi khi compose -> rollback toàn bộ giao dịch, không tạo version/stored_file/file rác."""
    storage_dir = tmp_path / "nd30_rollback_storage"
    settings.STORAGE_ROOT = str(storage_dir)
    settings.EVIDENCE_STORAGE_ROOT = str(storage_dir)

    monkeypatch.setattr(render_service.shutil, "which", lambda cmd: "/usr/bin/libreoffice")

    def _failing_run(cmd, *args, **kwargs):
        raise subprocess.CalledProcessError(returncode=1, cmd=cmd, stderr="LibreOffice conversion error")

    monkeypatch.setattr(render_service.subprocess, "run", _failing_run)

    evidence = sample_evidence_draft["evidence"]
    versions_before = EvidenceVersion.objects.count()
    files_before = StoredFile.objects.count()

    client = APIClient()
    client.force_authenticate(user=_make_auth_user(sample_user))
    resp = client.post(
        f"/api/evidences/{evidence.id}/compose/",
        data=_sample_draft_payload(),
        format="json",
    )

    assert resp.status_code == 502
    err = resp.json()
    assert err["code"] == "PDF_CONVERSION_FAILED"
    assert "message_vi" in err and "details" in err

    assert EvidenceVersion.objects.count() == versions_before
    assert StoredFile.objects.count() == files_before
    leftover_files = [p for p in storage_dir.rglob("*") if p.is_file()]
    assert leftover_files == []


@pytest.mark.django_db
def test_import_docx_extracts_core_fields(sample_user):
    """POST /api/nd30/import/ với .docx trích xuất đầy đủ các trường cốt lõi thành DraftData."""
    draft = DraftData(
        doc_type="QD",
        co_quan_chu_quan="BỘ GIÁO DỤC VÀ ĐÀO TẠO",
        co_quan_ban_hanh="TRƯỜNG ĐẠI HỌC CÔNG NGHỆ THÔNG TIN",
        so=8,
        ky_hieu="QĐ-ĐHCNTT",
        dia_danh="TP. Hồ Chí Minh",
        ngay_ban_hanh=date(2026, 2, 9),
        trich_yeu="Về việc ban hành kế hoạch tự đánh giá chương trình đào tạo",
        can_cu=["Căn cứ Thông tư số 04/2016/TT-BGDĐT ngày 14 tháng 3 năm 2016"],
        noi_dung=[
            Block(type="heading", level=1, text="Điều 1. Tổ chức thực hiện"),
            Block(type="paragraph", text="Các đơn vị chuyên môn báo cáo tiến độ trước ngày 30 tháng 6 năm 2026."),
        ],
        quyen_han_ky="KT.",
        chuc_vu_ky="PHÓ HIỆU TRƯỞNG",
        ho_ten_ky="Trần Minh Tuấn",
        noi_nhan=["Như Điều 1", "Lưu: VT, ĐBCL"],
    )
    docx_bytes = build_docx(draft)
    upload = SimpleUploadedFile(
        "quyet_dinh_mau.docx",
        docx_bytes,
        content_type="application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    )

    client = APIClient()
    client.force_authenticate(user=_make_auth_user(sample_user))
    resp = client.post("/api/nd30/import/", data={"file": upload}, format="multipart")

    assert resp.status_code == 200
    body = resp.json()
    assert body["source_format"] == "docx"
    extracted = body["draft_data"]
    assert extracted["doc_type"] == "QD"
    assert extracted["co_quan_chu_quan"] == "BỘ GIÁO DỤC VÀ ĐÀO TẠO"
    assert extracted["co_quan_ban_hanh"] == "TRƯỜNG ĐẠI HỌC CÔNG NGHỆ THÔNG TIN"
    assert extracted["so"] == 8
    assert extracted["ky_hieu"] == "QĐ-ĐHCNTT"
    assert extracted["dia_danh"] == "TP. Hồ Chí Minh"
    assert extracted["ngay_ban_hanh"] == "2026-02-09"
    assert extracted["ten_loai"] == "QUYẾT ĐỊNH"
    assert "kế hoạch tự đánh giá" in extracted["trich_yeu"]
    assert extracted["chuc_vu_ky"] == "PHÓ HIỆU TRƯỞNG"
    assert extracted["ho_ten_ky"] == "Trần Minh Tuấn"
    assert any("Lưu: VT, ĐBCL" in item for item in extracted["noi_nhan"])
    assert len(extracted["noi_dung"]) >= 2
    assert body["confidence"]["quoc_hieu"] >= 0.9


@pytest.mark.django_db
def test_import_scanned_pdf_returns_422(monkeypatch, sample_user):
    """PDF scan (không có lớp chữ) -> HTTP 422 với thông báo chuẩn yêu cầu OCR ngoài hệ thống."""

    class _FakePage:
        def extract_text(self):
            return ""

    class _FakePdf:
        pages = [_FakePage()]

        def __enter__(self):
            return self

        def __exit__(self, exc_type, exc_val, exc_tb):
            return False

    fake_pdfplumber = SimpleNamespace(open=lambda stream: _FakePdf())
    monkeypatch.setitem(sys.modules, "pdfplumber", fake_pdfplumber)

    scanned_pdf = SimpleUploadedFile(
        "scan_document.pdf",
        b"%PDF-1.4\n% Image-only scanned PDF\n%%EOF",
        content_type="application/pdf",
    )

    client = APIClient()
    client.force_authenticate(user=_make_auth_user(sample_user))
    resp = client.post("/api/nd30/import/", data={"file": scanned_pdf}, format="multipart")

    assert resp.status_code == 422
    body = resp.json()
    assert body["code"] == "SCANNED_PDF_NO_TEXT"
    assert body["message_vi"] == "PDF chưa có lớp chữ, hãy dùng OCR ngoài hệ thống hoặc tải .docx"
    assert "details" in body


@pytest.mark.django_db
def test_import_doc_returns_415(sample_user):
    """Tải tệp .doc cũ -> HTTP 415 kèm hướng dẫn lưu lại thành .docx và cấu trúc lỗi chuẩn."""
    legacy_doc = SimpleUploadedFile(
        "cong_van_cu.doc",
        b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1Legacy OLE2 DOC content",
        content_type="application/msword",
    )

    client = APIClient()
    client.force_authenticate(user=_make_auth_user(sample_user))
    resp = client.post("/api/nd30/import/", data={"file": legacy_doc}, format="multipart")

    assert resp.status_code == 415
    body = resp.json()
    assert body["code"] == "UNSUPPORTED_DOCUMENT_FORMAT"
    assert ".docx" in body["message_vi"]
    assert "details" in body


@pytest.mark.django_db
def test_preview_rate_limited_after_10_requests(monkeypatch, sample_user):
    """10 lần POST /api/nd30/preview/ trong 1 phút thành công, lần thứ 11 trả HTTP 429."""
    reset_preview_rate_limits()
    _mock_libreoffice_success(monkeypatch)

    client = APIClient()
    client.force_authenticate(user=_make_auth_user(sample_user))
    payload = _sample_draft_payload()
    versions_before = EvidenceVersion.objects.count()

    for _ in range(10):
        resp = client.post("/api/nd30/preview/", data=payload, format="json")
        assert resp.status_code == 200
        assert resp["Content-Type"].startswith("application/pdf")
        assert resp.content.startswith(b"%PDF-")

    assert EvidenceVersion.objects.count() == versions_before

    blocked = client.post("/api/nd30/preview/", data=payload, format="json")
    assert blocked.status_code == 429
    err = blocked.json()
    assert err["code"] == "PREVIEW_RATE_LIMITED"
    assert "message_vi" in err and "details" in err
    reset_preview_rate_limits()


@pytest.mark.django_db
def test_compose_requires_edit_permission_403(
    tmp_path,
    settings,
    monkeypatch,
    sample_user_no_perm,
    sample_evidence_draft,
):
    """Người dùng không có quyền soạn của minh chứng gọi compose -> HTTP 403 {code, message_vi, details}."""
    storage_dir = tmp_path / "nd30_perm_storage"
    settings.STORAGE_ROOT = str(storage_dir)
    settings.EVIDENCE_STORAGE_ROOT = str(storage_dir)
    _mock_libreoffice_success(monkeypatch)

    evidence = sample_evidence_draft["evidence"]
    versions_before = EvidenceVersion.objects.count()

    client = APIClient()
    client.force_authenticate(user=_make_auth_user(sample_user_no_perm))
    resp = client.post(
        f"/api/evidences/{evidence.id}/compose/",
        data=_sample_draft_payload(),
        format="json",
    )

    assert resp.status_code == 403
    body = resp.json()
    assert body["code"] == "PERMISSION_DENIED"
    assert "message_vi" in body and "details" in body
    assert EvidenceVersion.objects.count() == versions_before

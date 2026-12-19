from decimal import Decimal
import io
import subprocess
from types import SimpleNamespace
import uuid
import pytest
from django.core.files.uploadedfile import SimpleUploadedFile
from docx import Document
from rest_framework.test import APIClient

from evidence_files.constants import (
    AuditAction,
    DuplicateCandidateStatus,
    EvidenceVersionSource,
    EvidenceVersionStatus,
)
from evidence_files.models import (
    AuditLog,
    EvidenceCurrentVersion,
    EvidenceDuplicateCandidate,
    EvidenceVersion,
)
from evidence_files.services import download_service
from evidence_files.services.storage import LocalStorage


def _make_auth_user(user_dict: dict):
    return SimpleNamespace(
        id=user_dict["user_id"],
        user_id=user_dict["user_id"],
        is_authenticated=True,
    )


def _build_docx_bytes(paragraphs: list[str]) -> bytes:
    doc = Document()
    for text in paragraphs:
        doc.add_paragraph(text)
    buf = io.BytesIO()
    doc.save(buf)
    return buf.getvalue()


def _seed_disk_file_for_version(storage_dir, version: EvidenceVersion, content: bytes) -> None:
    storage = LocalStorage(str(storage_dir))
    saved = storage.save(content, "docx")
    stored = version.docx_file
    stored.storage_key = saved.storage_key
    stored.size_bytes = saved.size_bytes
    stored.sha256_hash = saved.sha256_hash
    stored.save(update_fields=["storage_key", "size_bytes", "sha256_hash"])
    version.file_sha256 = saved.sha256_hash
    version.save(update_fields=["file_sha256"])


@pytest.mark.django_db
def test_download_requires_permission(
    tmp_path,
    settings,
    sample_user_no_perm,
    sample_evidence_draft,
):
    """Người dùng không có quyền phân hệ A tải phiên bản minh chứng → HTTP 403."""
    storage_dir = tmp_path / "dl_perm_storage"
    settings.STORAGE_ROOT = str(storage_dir)
    settings.EVIDENCE_STORAGE_ROOT = str(storage_dir)

    version = sample_evidence_draft["version"]
    _seed_disk_file_for_version(storage_dir, version, _build_docx_bytes(["Minh chung bao mat"]))

    client = APIClient()
    client.force_authenticate(user=_make_auth_user(sample_user_no_perm))
    resp = client.get(f"/api/evidence-versions/{version.id}/download/?format=docx")
    assert resp.status_code == 403


@pytest.mark.django_db
def test_download_filename_uses_evidence_code(
    tmp_path,
    settings,
    sample_user,
    sample_evidence_draft,
):
    """Tải tập tin trả Content-Disposition dạng <Mã MC>_v<version_no>.<ext>, stream đúng bytes và ghi audit DOWNLOAD."""
    storage_dir = tmp_path / "dl_filename_storage"
    settings.STORAGE_ROOT = str(storage_dir)
    settings.EVIDENCE_STORAGE_ROOT = str(storage_dir)

    version = sample_evidence_draft["version"]
    docx_bytes = _build_docx_bytes(["Quyet dinh ban hanh CDR 2026"])
    _seed_disk_file_for_version(storage_dir, version, docx_bytes)

    client = APIClient()
    client.force_authenticate(user=_make_auth_user(sample_user))
    resp = client.get(f"/api/evidence-versions/{version.id}/download/?format=docx")

    assert resp.status_code == 200
    disposition = resp["Content-Disposition"]
    assert 'filename="H1.01.01.01_v1.docx"' in disposition
    assert b"".join(resp.streaming_content) == docx_bytes
    assert AuditLog.objects.filter(
        action=AuditAction.DOWNLOAD,
        table_name="evidence_version",
        record_id=version.id,
    ).exists()


@pytest.mark.django_db
def test_restore_creates_new_version_keeps_old_and_current_unchanged(
    tmp_path,
    settings,
    sample_user,
    sample_evidence_draft,
):
    """Khôi phục v1 tạo phiên bản mới v2 (source='RESTORE', status='DRAFT'); giữ nguyên v1 và evidence_current_version."""
    storage_dir = tmp_path / "restore_storage"
    settings.STORAGE_ROOT = str(storage_dir)
    settings.EVIDENCE_STORAGE_ROOT = str(storage_dir)

    evidence = sample_evidence_draft["evidence"]
    v1 = sample_evidence_draft["version"]
    orig_bytes = _build_docx_bytes(["Phien ban goc v1"])
    _seed_disk_file_for_version(storage_dir, v1, orig_bytes)
    orig_v1_sha256 = v1.file_sha256
    orig_v1_file_id = v1.docx_file_id
    current_before = EvidenceCurrentVersion.objects.get(evidence=evidence, language_code="vi")

    client = APIClient()
    client.force_authenticate(user=_make_auth_user(sample_user))
    resp = client.post(f"/api/evidence-versions/{v1.id}/restore/")

    assert resp.status_code == 201
    body = resp.json()
    assert body["version_no"] == 2
    assert body["source"] == EvidenceVersionSource.RESTORE
    assert body["status"] == EvidenceVersionStatus.DRAFT
    assert body["file_sha256"] == orig_v1_sha256

    v1.refresh_from_db()
    assert v1.version_no == 1
    assert v1.docx_file_id == orig_v1_file_id
    assert v1.file_sha256 == orig_v1_sha256

    v2 = EvidenceVersion.objects.get(id=body["version_id"])
    assert v2.docx_file_id != orig_v1_file_id
    assert v2.docx_file.sha256_hash == orig_v1_sha256

    current_after = EvidenceCurrentVersion.objects.get(evidence=evidence, language_code="vi")
    assert current_after.current_version_id == current_before.current_version_id == v1.id


@pytest.mark.django_db
def test_compare_returns_metadata_and_text_diff(
    tmp_path,
    settings,
    sample_user,
    sample_evidence_draft,
):
    """So sánh 2 phiên bản DOCX trả đủ metadata và text_diff unified JSON từ python-docx + difflib."""
    storage_dir = tmp_path / "compare_storage"
    settings.STORAGE_ROOT = str(storage_dir)
    settings.EVIDENCE_STORAGE_ROOT = str(storage_dir)

    evidence = sample_evidence_draft["evidence"]
    v1 = sample_evidence_draft["version"]
    _seed_disk_file_for_version(
        storage_dir,
        v1,
        _build_docx_bytes(["Dieu 1: Muc tieu chung", "Dieu 2: Chuan dau ra cu"]),
    )

    client = APIClient()
    client.force_authenticate(user=_make_auth_user(sample_user))
    v2_bytes = _build_docx_bytes(["Dieu 1: Muc tieu chung", "Dieu 2: Chuan dau ra cap nhat 2026"])
    up_resp = client.post(
        f"/api/evidences/{evidence.id}/upload/",
        data={
            "file": SimpleUploadedFile(
                "H1.01.01.01_v2.docx",
                v2_bytes,
                content_type="application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            )
        },
        format="multipart",
    )
    assert up_resp.status_code == 201
    v2_id = up_resp.json()["version_id"]

    cmp_resp = client.get(f"/api/evidence-versions/compare/?a={v1.id}&b={v2_id}")
    assert cmp_resp.status_code == 200
    body = cmp_resp.json()

    assert body["version_a"]["version_no"] == 1
    assert body["version_b"]["version_no"] == 2
    assert body["version_a"]["created_by_name"] == sample_user["full_name"]
    assert body["version_b"]["size_bytes"] == len(v2_bytes)
    assert body["version_b"]["source"] == EvidenceVersionSource.UPLOAD
    assert body["same_sha256"] is False

    diff = body["text_diff"]
    assert diff["supported"] is True
    assert diff["truncated"] is False
    assert len(diff["lines"]) <= 2000
    assert any(line == "-Dieu 2: Chuan dau ra cu" for line in diff["lines"])
    assert any(line == "+Dieu 2: Chuan dau ra cap nhat 2026" for line in diff["lines"])


@pytest.mark.django_db
def test_duplicate_sha256_creates_candidate_no_block(
    tmp_path,
    settings,
    sample_user,
    sample_program,
    sample_requirement,
    sample_evidence_draft,
):
    """Upload tệp trùng SHA-256 trong cùng CTĐT không chặn (HTTP 201), ghi evidence_duplicate_candidate (1.0, SAME_SHA256)."""
    storage_dir = tmp_path / "dup_storage"
    settings.STORAGE_ROOT = str(storage_dir)
    settings.EVIDENCE_STORAGE_ROOT = str(storage_dir)

    existing_v1 = sample_evidence_draft["version"]
    shared_docx_bytes = _build_docx_bytes(["Noi dung minh chung trung lap SHA256"])
    _seed_disk_file_for_version(storage_dir, existing_v1, shared_docx_bytes)

    client = APIClient()
    client.force_authenticate(user=_make_auth_user(sample_user))
    other_evidence_id = uuid.uuid4()

    resp = client.post(
        f"/api/evidences/{other_evidence_id}/upload/",
        data={
            "file": SimpleUploadedFile(
                "H1.01.01.02_dup.docx",
                shared_docx_bytes,
                content_type="application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            ),
            "program_id": str(sample_program["training_program_id"]),
            "standard_set_version_id": str(sample_program["standard_set_version_id"]),
            "requirement_id": str(sample_requirement["evidence_requirement_id"]),
            "code": "H1.01.01.02",
            "title": "Minh chung trung lap de canh bao",
        },
        format="multipart",
    )

    assert resp.status_code == 201
    new_version_id = resp.json()["version_id"]

    candidate = EvidenceDuplicateCandidate.objects.get(
        evidence_version_id=new_version_id,
        matched_version_id=existing_v1.id,
    )
    assert candidate.similarity_score == Decimal("1.0000")
    assert candidate.reason == "SAME_SHA256"
    assert candidate.status == DuplicateCandidateStatus.PENDING
    assert EvidenceVersion.objects.filter(id=existing_v1.id).exists()
    assert EvidenceVersion.objects.filter(id=new_version_id).exists()


@pytest.mark.django_db
def test_preview_pdf_failure_returns_502_version_intact(
    tmp_path,
    settings,
    monkeypatch,
    sample_user,
    sample_evidence_draft,
):
    """Lỗi sinh PDF xem trước qua LibreOffice trả HTTP 502 và giữ nguyên vẹn evidence_version (không hỏng dữ liệu)."""
    storage_dir = tmp_path / "preview_fail_storage"
    settings.STORAGE_ROOT = str(storage_dir)
    settings.EVIDENCE_STORAGE_ROOT = str(storage_dir)

    version = sample_evidence_draft["version"]
    assert version.pdf_file_id is None
    _seed_disk_file_for_version(storage_dir, version, _build_docx_bytes(["DOCX preview fail"]))
    orig_docx_id = version.docx_file_id
    orig_sha = version.file_sha256
    orig_status = version.status

    def _failing_convert(docx_bytes):
        raise subprocess.CalledProcessError(returncode=1, cmd=["libreoffice"], stderr="conversion failed")

    monkeypatch.setattr(download_service, "_convert_docx_bytes_to_pdf", _failing_convert)

    client = APIClient()
    client.force_authenticate(user=_make_auth_user(sample_user))
    resp = client.get(f"/api/evidence-versions/{version.id}/preview/")

    assert resp.status_code == 502
    version.refresh_from_db()
    assert version.pdf_file_id is None
    assert version.docx_file_id == orig_docx_id
    assert version.file_sha256 == orig_sha
    assert version.status == orig_status

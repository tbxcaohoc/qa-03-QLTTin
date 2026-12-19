import hashlib
from pathlib import Path
import subprocess
from types import SimpleNamespace
import uuid
import pytest
from django.core.exceptions import ValidationError
from rest_framework.test import APIClient

from evidence_files.constants import AuditAction, EvidenceVersionSource, EvidenceVersionStatus
from evidence_files.models import (
    AuditLog,
    EvidenceCurrentVersion,
    EvidenceVersion,
    StoredFile,
)
from evidence_files.services import generate_service
from evidence_files.services.generate_service import generate_evidence_from_template
from evidence_files.services.storage import LocalStorage


def _make_auth_user(sample_user: dict):
    return SimpleNamespace(
        id=sample_user["user_id"],
        user_id=sample_user["user_id"],
        is_authenticated=True,
    )


def _mock_libreoffice_success(monkeypatch):
    monkeypatch.setattr(generate_service.shutil, "which", lambda cmd: "/usr/bin/libreoffice")

    def _fake_run(cmd, *args, **kwargs):
        outdir = Path(cmd[cmd.index("--outdir") + 1])
        (outdir / "source.pdf").write_bytes(b"%PDF-1.4\n% QEMS generated PDF test payload\n%%EOF")
        return subprocess.CompletedProcess(cmd, 0, stdout="ok", stderr="")

    monkeypatch.setattr(generate_service.subprocess, "run", _fake_run)


@pytest.mark.django_db
def test_generate_creates_two_files(
    tmp_path,
    settings,
    monkeypatch,
    sample_user,
    sample_program,
    sample_requirement,
    sample_template,
):
    """Tạo đúng 2 stored_file (DOCX+PDF), 1 evidence_version, sha256 khớp đĩa, không đổi current_version."""
    storage_dir = tmp_path / "private_storage"
    settings.STORAGE_ROOT = str(storage_dir)
    settings.EVIDENCE_STORAGE_ROOT = str(storage_dir)
    _mock_libreoffice_success(monkeypatch)

    files_before = StoredFile.objects.count()
    versions_before = EvidenceVersion.objects.count()
    current_before = EvidenceCurrentVersion.objects.count()

    result = generate_evidence_from_template(
        requirement_id=sample_requirement["evidence_requirement_id"],
        user=_make_auth_user(sample_user),
        context={
            "program_id": sample_program["training_program_id"],
            "evidence_code": "H1.01.01.01",
            "title": "Quyết định ban hành chuẩn đầu ra CTĐT",
            "issued_date": "2026-12-17",
        },
        storage=LocalStorage(str(storage_dir)),
    )

    assert StoredFile.objects.count() == files_before + 2
    assert EvidenceVersion.objects.count() == versions_before + 1
    assert EvidenceCurrentVersion.objects.count() == current_before

    ver = result.version
    assert ver.version_no == 1
    assert ver.language_code == "vi"
    assert ver.status == EvidenceVersionStatus.DRAFT
    assert ver.source == EvidenceVersionSource.TEMPLATE
    assert ver.template_id == sample_template.id
    assert ver.docx_file_id == result.docx_file.id
    assert ver.pdf_file_id == result.pdf_file.id

    storage = LocalStorage(str(storage_dir))
    docx_disk = storage.resolve_safe_path(result.docx_file.storage_key)
    pdf_disk = storage.resolve_safe_path(result.pdf_file.storage_key)
    assert docx_disk.is_file() and pdf_disk.is_file()
    assert hashlib.sha256(docx_disk.read_bytes()).hexdigest() == result.docx_file.sha256_hash
    assert hashlib.sha256(pdf_disk.read_bytes()).hexdigest() == result.pdf_file.sha256_hash

    assert AuditLog.objects.filter(
        action=AuditAction.GENERATE_FROM_TEMPLATE,
        table_name="evidence_version",
        record_id=ver.id,
    ).exists()


@pytest.mark.django_db
def test_missing_template_400(sample_user, sample_program):
    """Thiếu document_template APPROVED cho requirement_id → ValidationError và API trả HTTP 400."""
    missing_req_id = uuid.uuid4()
    auth_user = _make_auth_user(sample_user)

    with pytest.raises(ValidationError):
        generate_evidence_from_template(
            requirement_id=missing_req_id,
            user=auth_user,
            context={"program_id": str(sample_program["training_program_id"])},
        )

    client = APIClient()
    client.force_authenticate(user=auth_user)
    resp = client.post(
        "/generate/",
        data={
            "requirement_id": str(missing_req_id),
            "context": {"program_id": str(sample_program["training_program_id"])},
        },
        format="json",
    )
    assert resp.status_code == 400


@pytest.mark.django_db(transaction=True)
def test_pdf_failure_rolls_back(
    tmp_path,
    settings,
    monkeypatch,
    sample_user,
    sample_program,
    sample_requirement,
    sample_template,
):
    """Mock subprocess LibreOffice lỗi → rollback toàn bộ transaction, không còn version/stored_file/file đĩa."""
    storage_dir = tmp_path / "private_storage"
    settings.STORAGE_ROOT = str(storage_dir)
    settings.EVIDENCE_STORAGE_ROOT = str(storage_dir)

    monkeypatch.setattr(generate_service.shutil, "which", lambda cmd: "/usr/bin/libreoffice")

    def _failing_run(cmd, *args, **kwargs):
        raise subprocess.CalledProcessError(returncode=1, cmd=cmd, stderr="LibreOffice crash")

    monkeypatch.setattr(generate_service.subprocess, "run", _failing_run)

    files_before = StoredFile.objects.count()
    versions_before = EvidenceVersion.objects.count()

    with pytest.raises(subprocess.CalledProcessError):
        generate_evidence_from_template(
            requirement_id=sample_requirement["evidence_requirement_id"],
            user=_make_auth_user(sample_user),
            context={
                "program_id": sample_program["training_program_id"],
                "evidence_code": "H1.01.01.99",
            },
            storage=LocalStorage(str(storage_dir)),
        )

    assert EvidenceVersion.objects.count() == versions_before
    assert StoredFile.objects.count() == files_before
    leftover_files = [p for p in storage_dir.rglob("*") if p.is_file()]
    assert leftover_files == []


@pytest.mark.django_db
def test_controller_returns_links(
    tmp_path,
    settings,
    monkeypatch,
    sample_user,
    sample_program,
    sample_requirement,
    sample_template,
):
    """Gọi GenerateEvidenceController qua DRF APIClient → HTTP 200 kèm version_id và link tải DOCX/PDF."""
    storage_dir = tmp_path / "private_storage"
    settings.STORAGE_ROOT = str(storage_dir)
    settings.EVIDENCE_STORAGE_ROOT = str(storage_dir)
    _mock_libreoffice_success(monkeypatch)

    client = APIClient()
    client.force_authenticate(user=_make_auth_user(sample_user))

    resp = client.post(
        "/generate/",
        data={
            "requirement_id": str(sample_requirement["evidence_requirement_id"]),
            "context": {
                "program_id": str(sample_program["training_program_id"]),
                "evidence_code": "H1.01.01.01",
                "title": "Quyết định ban hành chuẩn đầu ra",
                "issued_date": "2026-12-17",
            },
        },
        format="json",
    )

    assert resp.status_code == 200
    body = resp.json()
    assert body["version_id"]
    assert body["evidence_code"] == "H1.01.01.01"
    assert body["status"] == EvidenceVersionStatus.DRAFT
    assert "/files/" in body["docx_download_url"] and body["docx_download_url"].endswith("/download/")
    assert "/files/" in body["pdf_download_url"] and body["pdf_download_url"].endswith("/download/")

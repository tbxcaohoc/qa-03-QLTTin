import hashlib
import io
from types import SimpleNamespace
import uuid
import zipfile
import pytest
from django.core.files.uploadedfile import SimpleUploadedFile
from rest_framework.test import APIClient

from evidence_files.constants import AuditAction, EvidenceVersionStatus
from evidence_files.models import (
    AuditLog,
    Evidence,
    EvidenceCurrentVersion,
    EvidenceVersion,
    StoredFile,
)


def _make_auth_user(user_dict: dict):
    return SimpleNamespace(
        id=user_dict["user_id"],
        user_id=user_dict["user_id"],
        is_authenticated=True,
    )


def _build_valid_docx_bytes(body_text: str = "Noi dung minh chung QEMS") -> bytes:
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        zf.writestr(
            "[Content_Types].xml",
            '<?xml version="1.0" encoding="UTF-8"?>'
            '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
            '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
            '<Default Extension="xml" ContentType="application/xml"/>'
            '<Override PartName="/word/document.xml" '
            'ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>'
            "</Types>",
        )
        zf.writestr(
            "_rels/.rels",
            '<?xml version="1.0" encoding="UTF-8"?>'
            '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
            '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" '
            'Target="word/document.xml"/>'
            "</Relationships>",
        )
        zf.writestr(
            "word/document.xml",
            f'<?xml version="1.0" encoding="UTF-8"?>'
            f'<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">'
            f"<w:body><w:p><w:r><w:t>{body_text}</w:t></w:r></w:p></w:body></w:document>",
        )
    return buf.getvalue()


def _build_valid_pdf_bytes(note: str = "QEMS PDF") -> bytes:
    return (
        f"%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n% {note}\n%%EOF\n"
    ).encode("utf-8")


@pytest.mark.django_db
def test_upload_two_docx_version_no_1_and_2(
    tmp_path,
    settings,
    sample_user,
    sample_program,
    sample_requirement,
):
    """Upload 2 DOCX liên tiếp tạo version_no=1 và 2 (DRAFT), evidence_current_version không bị thay đổi."""
    storage_dir = tmp_path / "upload_private_storage"
    settings.STORAGE_ROOT = str(storage_dir)
    settings.EVIDENCE_STORAGE_ROOT = str(storage_dir)
    settings.ALLOW_DOCM = False

    new_evidence_id = uuid.uuid4()
    client = APIClient()
    client.force_authenticate(user=_make_auth_user(sample_user))

    docx_v1_bytes = _build_valid_docx_bytes("Minh chung lan tai 1")
    file_v1 = SimpleUploadedFile(
        "H1.01.01.01_v1.docx",
        docx_v1_bytes,
        content_type="application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    )
    resp_1 = client.post(
        f"/api/evidences/{new_evidence_id}/upload/",
        data={
            "file": file_v1,
            "requirement_id": str(sample_requirement["evidence_requirement_id"]),
            "program_id": str(sample_program["training_program_id"]),
            "language_code": "vi",
        },
        format="multipart",
    )

    assert resp_1.status_code == 201
    body_1 = resp_1.json()
    assert body_1["version_no"] == 1
    assert body_1["status"] == EvidenceVersionStatus.DRAFT
    assert body_1["evidence_created"] is True
    assert body_1["sha256"] == hashlib.sha256(docx_v1_bytes).hexdigest()
    assert EvidenceCurrentVersion.objects.filter(evidence_id=new_evidence_id).count() == 0

    # Gắn current pointer vào v1 rồi upload v2 để xác nhận upload KHÔNG đổi evidence_current_version
    evidence = Evidence.objects.get(id=new_evidence_id)
    v1 = EvidenceVersion.objects.get(id=body_1["version_id"])
    EvidenceCurrentVersion.objects.create(
        evidence=evidence,
        language_code="vi",
        current_version=v1,
        updated_by_id=sample_user["id"],
    )

    docx_v2_bytes = _build_valid_docx_bytes("Minh chung lan tai 2")
    file_v2 = SimpleUploadedFile(
        "H1.01.01.01_v2.docx",
        docx_v2_bytes,
        content_type="application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    )
    resp_2 = client.post(
        f"/api/evidences/{new_evidence_id}/upload/",
        data={"file": file_v2, "language_code": "vi"},
        format="multipart",
    )

    assert resp_2.status_code == 201
    body_2 = resp_2.json()
    assert body_2["version_no"] == 2
    assert body_2["evidence_created"] is False
    assert body_2["status"] == EvidenceVersionStatus.DRAFT
    assert body_2["sha256"] == hashlib.sha256(docx_v2_bytes).hexdigest()

    pointer = EvidenceCurrentVersion.objects.get(evidence_id=new_evidence_id, language_code="vi")
    assert pointer.current_version_id == v1.id


@pytest.mark.django_db
def test_upload_rejects_exe_mime(
    tmp_path,
    settings,
    sample_user,
    sample_evidence_draft,
):
    """Từ chối tập tin giả mạo .docx mang magic bytes/MIME của file thực thi .exe (HTTP 400) và .docm khi cấm."""
    storage_dir = tmp_path / "upload_reject_storage"
    settings.STORAGE_ROOT = str(storage_dir)
    settings.EVIDENCE_STORAGE_ROOT = str(storage_dir)
    settings.ALLOW_DOCM = False

    evidence = sample_evidence_draft["evidence"]
    files_before = StoredFile.objects.count()
    versions_before = EvidenceVersion.objects.count()

    client = APIClient()
    client.force_authenticate(user=_make_auth_user(sample_user))

    fake_exe_as_docx = SimpleUploadedFile(
        "fake_report.docx",
        b"MZ\x90\x00\x03\x00\x00\x00\x04\x00\x00\x00\xff\xff\x00\x00PE_EXE_PAYLOAD",
        content_type="application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    )
    resp_exe = client.post(
        f"/api/evidences/{evidence.id}/upload/",
        data={"file": fake_exe_as_docx},
        format="multipart",
    )
    assert resp_exe.status_code == 400

    docm_file = SimpleUploadedFile(
        "macro_enabled.docm",
        _build_valid_docx_bytes("Macro test"),
        content_type="application/vnd.ms-word.document.macroEnabled.12",
    )
    resp_docm = client.post(
        f"/api/evidences/{evidence.id}/upload/",
        data={"file": docm_file},
        format="multipart",
    )
    assert resp_docm.status_code == 400

    assert StoredFile.objects.count() == files_before
    assert EvidenceVersion.objects.count() == versions_before


@pytest.mark.django_db
def test_audit_log_written(
    tmp_path,
    settings,
    sample_user,
    sample_evidence_draft,
):
    """Upload 2 tập tin hợp lệ (DOCX + PDF) ghi đúng 2 bản ghi audit_log action='UPLOAD_EVIDENCE' có old/new JSONB."""
    storage_dir = tmp_path / "upload_audit_storage"
    settings.STORAGE_ROOT = str(storage_dir)
    settings.EVIDENCE_STORAGE_ROOT = str(storage_dir)

    evidence = sample_evidence_draft["evidence"]
    client = APIClient()
    client.force_authenticate(user=_make_auth_user(sample_user))

    resp_docx = client.post(
        f"/api/evidences/{evidence.id}/upload/",
        data={
            "file": SimpleUploadedFile(
                "audit_upload_1.docx",
                _build_valid_docx_bytes("Audit DOCX"),
                content_type="application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            ),
            "language_code": "vi",
        },
        format="multipart",
    )
    assert resp_docx.status_code == 201

    resp_pdf = client.post(
        f"/api/evidences/{evidence.id}/upload/",
        data={
            "file": SimpleUploadedFile(
                "audit_upload_2.pdf",
                _build_valid_pdf_bytes("Audit PDF"),
                content_type="application/pdf",
            ),
            "language_code": "en",
        },
        format="multipart",
    )
    assert resp_pdf.status_code == 201

    v_ids = [resp_docx.json()["version_id"], resp_pdf.json()["version_id"]]
    logs = list(
        AuditLog.objects.filter(
            action=AuditAction.UPLOAD_EVIDENCE,
            table_name="evidence_version",
            record_id__in=v_ids,
        ).order_by("created_at")
    )
    assert len(logs) == 2
    for log in logs:
        assert log.action == "UPLOAD_EVIDENCE"
        assert isinstance(log.old_values, dict)
        assert isinstance(log.new_values, dict)
        assert "sha256" in log.new_values
        assert "version_no" in log.new_values


@pytest.mark.django_db
def test_versions_endpoint_returns_ordered_list(
    tmp_path,
    settings,
    sample_user,
    sample_evidence_draft,
):
    """GET /api/evidences/<id>/versions/ trả danh sách sắp xếp theo version_no giảm dần đủ trường cho VersionTable."""
    storage_dir = tmp_path / "upload_versions_storage"
    settings.STORAGE_ROOT = str(storage_dir)
    settings.EVIDENCE_STORAGE_ROOT = str(storage_dir)

    evidence = sample_evidence_draft["evidence"]
    client = APIClient()
    client.force_authenticate(user=_make_auth_user(sample_user))

    resp_v2 = client.post(
        f"/api/evidences/{evidence.id}/upload/",
        data={
            "file": SimpleUploadedFile(
                "ordered_v2.pdf",
                _build_valid_pdf_bytes("Ordered v2"),
                content_type="application/pdf",
            ),
            "language_code": "en",
        },
        format="multipart",
    )
    assert resp_v2.status_code == 201

    resp_list = client.get(f"/api/evidences/{evidence.id}/versions/")
    assert resp_list.status_code == 200
    items = resp_list.json()
    assert [item["version_no"] for item in items] == [2, 1]

    latest = items[0]
    assert latest["language_code"] == "en"
    assert latest["status"] == EvidenceVersionStatus.DRAFT
    assert latest["created_by_name"] == sample_user["full_name"]
    assert latest["created_at"]
    assert latest["pdf_download_url"]

import hashlib
from types import SimpleNamespace
import uuid
import jwt
import pytest
from django.db import connection
from rest_framework.test import APIClient

from evidence_files.constants import (
    AuditAction,
    DocEditSessionStatus,
    EvidenceVersionSource,
    EvidenceVersionStatus,
)
from evidence_files.models import (
    AuditLog,
    DocEditSession,
    EvidenceVersion,
    StoredFile,
)
from evidence_files.services import onlyoffice_service
from evidence_files.services.onlyoffice_service import compute_document_key


def _make_auth_user(user_dict: dict):
    return SimpleNamespace(
        id=user_dict["user_id"],
        user_id=user_dict["user_id"],
        is_authenticated=True,
    )


def _create_second_editor_in_org(org_unit_id: uuid.UUID) -> dict:
    profile_id = uuid.uuid4()
    user_id = uuid.uuid4()
    role_id = uuid.uuid4()
    email = f"editor2.{profile_id.hex[:6]}@qems.local"
    role_code = f"EVIDENCE_OWNER_{role_id.hex[:4]}"
    with connection.cursor() as cursor:
        cursor.execute(
            """
            INSERT INTO profiles (id, user_id, full_name, email, org_unit_id, is_active)
            VALUES (%s, %s, %s, %s, %s, TRUE)
            """,
            [str(profile_id), str(user_id), "Trần Thu Hà", email, str(org_unit_id)],
        )
        cursor.execute(
            "INSERT INTO roles (id, code, name) VALUES (%s, %s, %s)",
            [str(role_id), role_code, "Biên tập viên minh chứng"],
        )
        cursor.execute(
            "INSERT INTO user_roles (id, profile_id, role_id, org_unit_id) VALUES (%s, %s, %s, %s)",
            [str(uuid.uuid4()), str(profile_id), str(role_id), str(org_unit_id)],
        )
    return {
        "id": profile_id,
        "user_id": user_id,
        "full_name": "Trần Thu Hà",
        "email": email,
        "org_unit_id": org_unit_id,
        "role_code": role_code,
    }


def _sign_callback_token(payload: dict, secret: str) -> str:
    return jwt.encode({"payload": payload}, secret, algorithm="HS256")


@pytest.mark.django_db
def test_editor_config_key_formula(settings, sample_user, sample_evidence_draft):
    """document.key phải đúng công thức sha256(f'{version.id}:{version.file_sha256}')[:32] và có chữ ký HS256 JWT."""
    settings.ONLYOFFICE_JWT_SECRET = "test-onlyoffice-hs256-secret-key"
    settings.ONLYOFFICE_SERVER_URL = "https://onlyoffice.test.local"

    version = sample_evidence_draft["version"]
    expected_key = hashlib.sha256(
        f"{version.id}:{version.file_sha256}".encode("utf-8")
    ).hexdigest()[:32]

    client = APIClient()
    client.force_authenticate(user=_make_auth_user(sample_user))
    resp = client.get(f"/api/evidence-versions/{version.id}/editor-config/")

    assert resp.status_code == 200
    body = resp.json()
    doc_key = body["config"]["document"]["key"]
    assert doc_key == expected_key
    assert len(doc_key) == 32
    assert compute_document_key(version) == expected_key

    # Xác thực chữ ký JWT HS256 trên editor config
    token = body["config"]["token"]
    decoded = jwt.decode(token, settings.ONLYOFFICE_JWT_SECRET, algorithms=["HS256"])
    assert decoded["document"]["key"] == expected_key
    assert decoded["editorConfig"]["lang"] == "vi"

    # Đã tạo phiên doc_edit_session trạng thái OPENED
    session = DocEditSession.objects.get(version=version, document_key=expected_key)
    assert session.status == DocEditSessionStatus.OPENED
    assert session.editor_id == sample_user["id"]


@pytest.mark.django_db
def test_conflict_when_session_opened_by_other(
    settings,
    sample_user,
    sample_org_unit,
    sample_evidence_draft,
):
    """Đã có doc_edit_session OPENED bởi user khác → trả HTTP 409 Conflict."""
    settings.ONLYOFFICE_JWT_SECRET = "test-onlyoffice-hs256-secret-key"
    settings.ONLYOFFICE_SERVER_URL = "https://onlyoffice.test.local"

    version = sample_evidence_draft["version"]
    other_editor = _create_second_editor_in_org(sample_org_unit["id"])

    client_a = APIClient()
    client_a.force_authenticate(user=_make_auth_user(sample_user))
    resp_a = client_a.get(f"/api/evidence-versions/{version.id}/editor-config/")
    assert resp_a.status_code == 200

    client_b = APIClient()
    client_b.force_authenticate(user=_make_auth_user(other_editor))
    resp_b = client_b.get(f"/api/evidence-versions/{version.id}/editor-config/")
    assert resp_b.status_code == 409


@pytest.mark.django_db
def test_callback_creates_new_version(
    tmp_path,
    settings,
    monkeypatch,
    sample_user,
    sample_evidence_draft,
):
    """Callback status=2 hợp lệ tạo stored_file mới + evidence_version mới (v2), giữ nguyên v1, cập nhật session SAVED."""
    storage_dir = tmp_path / "onlyoffice_private_storage"
    settings.STORAGE_ROOT = str(storage_dir)
    settings.EVIDENCE_STORAGE_ROOT = str(storage_dir)
    settings.ONLYOFFICE_JWT_SECRET = "test-onlyoffice-hs256-secret-key"
    settings.ONLYOFFICE_SERVER_URL = "https://onlyoffice.test.local"

    version_v1 = sample_evidence_draft["version"]
    orig_v1_sha256 = version_v1.file_sha256
    orig_v1_file_id = version_v1.docx_file_id

    # User mở phiên biên tập trước
    client = APIClient()
    client.force_authenticate(user=_make_auth_user(sample_user))
    open_resp = client.get(f"/api/evidence-versions/{version_v1.id}/editor-config/")
    assert open_resp.status_code == 200
    doc_key = open_resp.json()["config"]["document"]["key"]

    edited_bytes = b"PK\x03\x04qems-onlyoffice-edited-docx-v2-content"
    edited_sha256 = hashlib.sha256(edited_bytes).hexdigest()
    monkeypatch.setattr(onlyoffice_service, "_download_onlyoffice_file", lambda url: edited_bytes)

    callback_payload = {
        "status": 2,
        "key": doc_key,
        "url": "https://onlyoffice.test.local/cache/files/edited_v2.docx",
        "fileHash": edited_sha256,
    }
    token = _sign_callback_token(callback_payload, settings.ONLYOFFICE_JWT_SECRET)

    files_before = StoredFile.objects.count()
    versions_before = EvidenceVersion.objects.count()

    cb_client = APIClient()
    cb_resp = cb_client.post(
        f"/onlyoffice/callback/{version_v1.id}/",
        data=callback_payload,
        format="json",
        HTTP_AUTHORIZATION=f"Bearer {token}",
    )

    assert cb_resp.status_code == 200
    cb_body = cb_resp.json()
    assert cb_body["error"] == 0
    assert cb_body["idempotent"] is False
    assert cb_body["new_version_id"]

    assert StoredFile.objects.count() == files_before + 1
    assert EvidenceVersion.objects.count() == versions_before + 1

    # Phiên bản cũ v1 tuyệt đối không bị sửa
    version_v1.refresh_from_db()
    assert version_v1.version_no == 1
    assert version_v1.file_sha256 == orig_v1_sha256
    assert version_v1.docx_file_id == orig_v1_file_id

    # Phiên bản mới v2 được tạo đúng dữ liệu
    version_v2 = EvidenceVersion.objects.get(id=cb_body["new_version_id"])
    assert version_v2.version_no == 2
    assert version_v2.source == EvidenceVersionSource.EDITOR
    assert version_v2.status == EvidenceVersionStatus.DRAFT
    assert version_v2.file_sha256 == edited_sha256
    assert version_v2.docx_file_id != orig_v1_file_id

    # Session chuyển sang SAVED
    session = DocEditSession.objects.get(version=version_v1, document_key=doc_key)
    assert session.status == DocEditSessionStatus.SAVED
    assert session.ended_at is not None

    assert AuditLog.objects.filter(
        action=AuditAction.ONLYOFFICE_CALLBACK_SAVED,
        table_name="evidence_version",
        record_id=version_v2.id,
    ).exists()


@pytest.mark.django_db(transaction=True)
def test_callback_rejects_mismatched_hash(
    tmp_path,
    settings,
    monkeypatch,
    sample_user,
    sample_evidence_draft,
):
    """fileHash sai → từ chối HTTP 400, rollback không tạo version/stored_file mới, vẫn ghi audit_log; JWT sai → 403 + audit_log."""
    storage_dir = tmp_path / "onlyoffice_mismatch_storage"
    settings.STORAGE_ROOT = str(storage_dir)
    settings.EVIDENCE_STORAGE_ROOT = str(storage_dir)
    settings.ONLYOFFICE_JWT_SECRET = "test-onlyoffice-hs256-secret-key"
    settings.ONLYOFFICE_SERVER_URL = "https://onlyoffice.test.local"

    version_v1 = sample_evidence_draft["version"]

    client = APIClient()
    client.force_authenticate(user=_make_auth_user(sample_user))
    open_resp = client.get(f"/api/evidence-versions/{version_v1.id}/editor-config/")
    assert open_resp.status_code == 200
    doc_key = open_resp.json()["config"]["document"]["key"]

    monkeypatch.setattr(
        onlyoffice_service,
        "_download_onlyoffice_file",
        lambda url: b"tampered-docx-payload-bytes",
    )

    callback_payload = {
        "status": 6,
        "key": doc_key,
        "url": "https://onlyoffice.test.local/cache/files/tampered.docx",
        "fileHash": "0" * 64,
    }

    # 1. Sai chữ ký JWT → 403 + audit_log ONLYOFFICE_JWT_INVALID
    bad_token = _sign_callback_token(callback_payload, "wrong-secret-key")
    cb_client = APIClient()
    bad_jwt_resp = cb_client.post(
        f"/onlyoffice/callback/{version_v1.id}/",
        data=callback_payload,
        format="json",
        HTTP_AUTHORIZATION=f"Bearer {bad_token}",
    )
    assert bad_jwt_resp.status_code == 403
    assert AuditLog.objects.filter(
        action=AuditAction.ONLYOFFICE_JWT_INVALID,
        table_name="evidence_version",
        record_id=version_v1.id,
    ).exists()

    # 2. Đúng JWT nhưng sai fileHash → 400, rollback toàn bộ DB, vẫn lưu audit_log ONLYOFFICE_HASH_MISMATCH
    files_before = StoredFile.objects.count()
    versions_before = EvidenceVersion.objects.count()
    valid_token = _sign_callback_token(callback_payload, settings.ONLYOFFICE_JWT_SECRET)

    mismatch_resp = cb_client.post(
        f"/onlyoffice/callback/{version_v1.id}/",
        data=callback_payload,
        format="json",
        HTTP_AUTHORIZATION=f"Bearer {valid_token}",
    )

    assert mismatch_resp.status_code == 400
    assert StoredFile.objects.count() == files_before
    assert EvidenceVersion.objects.count() == versions_before

    session = DocEditSession.objects.get(version=version_v1, document_key=doc_key)
    assert session.status == DocEditSessionStatus.OPENED

    assert AuditLog.objects.filter(
        action=AuditAction.ONLYOFFICE_HASH_MISMATCH,
        table_name="evidence_version",
        record_id=version_v1.id,
    ).exists()


@pytest.mark.django_db
def test_callback_idempotent(
    tmp_path,
    settings,
    monkeypatch,
    sample_user,
    sample_evidence_draft,
):
    """Gọi callback 2 lần cùng (key, version_id) chỉ tạo duy nhất 1 evidence_version mới."""
    storage_dir = tmp_path / "onlyoffice_idempotent_storage"
    settings.STORAGE_ROOT = str(storage_dir)
    settings.EVIDENCE_STORAGE_ROOT = str(storage_dir)
    settings.ONLYOFFICE_JWT_SECRET = "test-onlyoffice-hs256-secret-key"
    settings.ONLYOFFICE_SERVER_URL = "https://onlyoffice.test.local"

    version_v1 = sample_evidence_draft["version"]

    client = APIClient()
    client.force_authenticate(user=_make_auth_user(sample_user))
    open_resp = client.get(f"/api/evidence-versions/{version_v1.id}/editor-config/")
    assert open_resp.status_code == 200
    doc_key = open_resp.json()["config"]["document"]["key"]

    edited_bytes = b"PK\x03\x04idempotent-callback-docx-bytes"
    edited_sha256 = hashlib.sha256(edited_bytes).hexdigest()
    monkeypatch.setattr(onlyoffice_service, "_download_onlyoffice_file", lambda url: edited_bytes)

    callback_payload = {
        "status": 2,
        "key": doc_key,
        "url": "https://onlyoffice.test.local/cache/files/idempotent.docx",
        "fileHash": edited_sha256,
    }
    token = _sign_callback_token(callback_payload, settings.ONLYOFFICE_JWT_SECRET)

    versions_before = EvidenceVersion.objects.count()
    files_before = StoredFile.objects.count()

    cb_client = APIClient()
    resp_1 = cb_client.post(
        f"/onlyoffice/callback/{version_v1.id}/",
        data=callback_payload,
        format="json",
        HTTP_AUTHORIZATION=f"Bearer {token}",
    )
    resp_2 = cb_client.post(
        f"/onlyoffice/callback/{version_v1.id}/",
        data=callback_payload,
        format="json",
        HTTP_AUTHORIZATION=f"Bearer {token}",
    )

    assert resp_1.status_code == 200
    assert resp_2.status_code == 200
    assert resp_1.json()["idempotent"] is False
    assert resp_2.json()["idempotent"] is True
    assert resp_1.json()["new_version_id"] == resp_2.json()["new_version_id"]
    assert EvidenceVersion.objects.count() == versions_before + 1
    assert StoredFile.objects.count() == files_before + 1

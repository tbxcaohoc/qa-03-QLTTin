from datetime import timedelta
from types import SimpleNamespace
import uuid
from freezegun import freeze_time
import jwt
import pytest
from django.core.management import call_command
from django.db import connection
from rest_framework.test import APIClient

from evidence_files.constants import AuditAction, DocEditSessionStatus
from evidence_files.models import (
    AuditLog,
    DocEditSession,
    EvidenceVersion,
    StoredFile,
)
from evidence_files.services.edit_session_service import compute_document_key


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


@pytest.mark.django_db
def test_conflict_returns_409_with_holder_name(
    sample_user,
    sample_org_unit,
    sample_evidence_draft,
):
    """Phiên OPENED còn hạn (heartbeat ≤ 15 phút) của user A chặn user B bằng HTTP 409 kèm tên holder."""
    version = sample_evidence_draft["version"]
    other_editor = _create_second_editor_in_org(sample_org_unit["id"])

    with freeze_time("2026-12-17T08:00:00Z") as frozen:
        client_a = APIClient()
        client_a.force_authenticate(user=_make_auth_user(sample_user))
        open_resp = client_a.post(f"/api/evidence-versions/{version.id}/edit-sessions/", format="json")
        assert open_resp.status_code == 201
        session_id = open_resp.json()["session_id"]

        frozen.tick(delta=timedelta(minutes=5))  # +5 phút: gửi heartbeat gia hạn
        hb_resp = client_a.post(f"/api/edit-sessions/{session_id}/heartbeat/", format="json")
        assert hb_resp.status_code == 200

        frozen.tick(delta=timedelta(minutes=10))  # +10 phút sau heartbeat cuối (≤ 15 phút) → vẫn còn hạn
        client_b = APIClient()
        client_b.force_authenticate(user=_make_auth_user(other_editor))
        conflict_resp = client_b.post(
            f"/api/evidence-versions/{version.id}/edit-sessions/",
            format="json",
        )

        assert conflict_resp.status_code == 409
        body = conflict_resp.json()
        assert body["holder_name"] == sample_user["full_name"]
        assert body["detail"] == f"Đang được {sample_user['full_name']} chỉnh sửa"
        assert body["session_id"] == session_id


@pytest.mark.django_db
def test_stale_session_does_not_block(
    sample_user,
    sample_org_unit,
    sample_evidence_draft,
):
    """Session OPENED quá hạn heartbeat > 15 phút không chặn user khác mở lại; tự chuyển phiên cũ sang ABORTED."""
    version = sample_evidence_draft["version"]
    other_editor = _create_second_editor_in_org(sample_org_unit["id"])

    with freeze_time("2026-12-17T08:00:00Z") as frozen:
        client_a = APIClient()
        client_a.force_authenticate(user=_make_auth_user(sample_user))
        resp_a = client_a.post(f"/api/evidence-versions/{version.id}/edit-sessions/", format="json")
        assert resp_a.status_code == 201
        session_a_id = resp_a.json()["session_id"]

        # Tiến thời gian 16 phút (> 15 phút TTL) không có heartbeat
        frozen.tick(delta=timedelta(minutes=16))

        client_b = APIClient()
        client_b.force_authenticate(user=_make_auth_user(other_editor))
        resp_b = client_b.post(f"/api/evidence-versions/{version.id}/edit-sessions/", format="json")
        assert resp_b.status_code == 201
        session_b_id = resp_b.json()["session_id"]
        assert session_b_id != session_a_id

        session_a = DocEditSession.objects.get(id=session_a_id)
        session_b = DocEditSession.objects.get(id=session_b_id)
        assert session_a.status == DocEditSessionStatus.ABORTED
        assert session_a.ended_at is not None
        assert session_b.status == DocEditSessionStatus.OPENED
        assert session_b.editor_id == other_editor["id"]

        assert AuditLog.objects.filter(
            action=AuditAction.EXPIRE_EDIT_SESSION,
            table_name="doc_edit_session",
            record_id=session_a.id,
        ).exists()
        assert AuditLog.objects.filter(
            action=AuditAction.OPEN_EDIT_SESSION,
            table_name="doc_edit_session",
            record_id=session_b.id,
        ).exists()


@pytest.mark.django_db
def test_expire_command_marks_aborted(
    sample_user,
    sample_evidence_draft,
):
    """Management command expire_stale_sessions chỉ UPDATE session quá hạn sang ABORTED, không xóa, có audit_log."""
    version = sample_evidence_draft["version"]

    with freeze_time("2026-12-17T09:00:00Z") as frozen:
        client = APIClient()
        client.force_authenticate(user=_make_auth_user(sample_user))
        resp = client.post(f"/api/evidence-versions/{version.id}/edit-sessions/", format="json")
        assert resp.status_code == 201
        session_id = resp.json()["session_id"]
        total_before = DocEditSession.objects.count()

        frozen.tick(delta=timedelta(minutes=20))  # +20 phút (> 15 phút TTL)
        call_command("expire_stale_sessions")

        # Chỉ UPDATE, tuyệt đối không DELETE
        assert DocEditSession.objects.count() == total_before
        session = DocEditSession.objects.get(id=session_id)
        assert session.status == DocEditSessionStatus.ABORTED
        assert session.ended_at is not None

        assert AuditLog.objects.filter(
            action=AuditAction.EXPIRE_EDIT_SESSION,
            table_name="doc_edit_session",
            record_id=session.id,
        ).exists()


@pytest.mark.django_db
def test_status4_callback_creates_no_version(
    settings,
    sample_user,
    sample_evidence_draft,
):
    """Callback OnlyOffice status=4 (đóng không thay đổi) → chuyển session sang ABORTED, KHÔNG tạo version mới."""
    settings.ONLYOFFICE_JWT_SECRET = "test-onlyoffice-hs256-secret-key"
    settings.ONLYOFFICE_SERVER_URL = "https://onlyoffice.test.local"

    version = sample_evidence_draft["version"]

    client = APIClient()
    client.force_authenticate(user=_make_auth_user(sample_user))
    open_resp = client.post(f"/api/evidence-versions/{version.id}/edit-sessions/", format="json")
    assert open_resp.status_code == 201
    session_id = open_resp.json()["session_id"]

    doc_key = compute_document_key(version)
    callback_payload = {
        "status": 4,
        "key": doc_key,
    }
    token = jwt.encode(
        {"payload": callback_payload},
        settings.ONLYOFFICE_JWT_SECRET,
        algorithm="HS256",
    )

    versions_before = EvidenceVersion.objects.count()
    files_before = StoredFile.objects.count()

    cb_client = APIClient()
    cb_resp = cb_client.post(
        f"/onlyoffice/callback/{version.id}/",
        data=callback_payload,
        format="json",
        HTTP_AUTHORIZATION=f"Bearer {token}",
    )

    assert cb_resp.status_code == 200
    body = cb_resp.json()
    assert body["error"] == 0
    assert body["aborted"] is True
    assert body["new_version_id"] is None

    assert EvidenceVersion.objects.count() == versions_before
    assert StoredFile.objects.count() == files_before

    session = DocEditSession.objects.get(id=session_id)
    assert session.status == DocEditSessionStatus.ABORTED
    assert session.ended_at is not None

    assert AuditLog.objects.filter(
        action=AuditAction.ABORT_EDIT_SESSION,
        table_name="doc_edit_session",
        record_id=session.id,
    ).exists()

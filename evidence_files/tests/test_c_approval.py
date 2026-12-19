import hashlib
from types import SimpleNamespace
import uuid
import pytest
from django.db import connection
from rest_framework.test import APIClient

from evidence_files.constants import (
    ApprovalAction,
    EvidenceVersionSource,
    EvidenceVersionStatus,
)
from evidence_files.models import (
    ApprovalEvent,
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


def _create_approver_user(org_unit_id: uuid.UUID) -> dict:
    profile_id = uuid.uuid4()
    user_id = uuid.uuid4()
    role_id = uuid.uuid4()
    email = f"approver.{profile_id.hex[:6]}@qems.local"
    with connection.cursor() as cursor:
        cursor.execute(
            """
            INSERT INTO profiles (id, user_id, full_name, email, org_unit_id, is_active)
            VALUES (%s, %s, %s, %s, %s, TRUE)
            """,
            [str(profile_id), str(user_id), "PGS.TS Lê Minh Hoàng", email, str(org_unit_id)],
        )
        cursor.execute(
            """
            INSERT INTO roles (id, code, name) VALUES (%s, 'APPROVER', 'Người phê duyệt')
            ON CONFLICT (code) DO NOTHING
            """,
            [str(role_id)],
        )
        cursor.execute("SELECT id FROM roles WHERE code = 'APPROVER'")
        actual_role_id = cursor.fetchone()[0]
        cursor.execute(
            "INSERT INTO user_roles (id, profile_id, role_id, org_unit_id) VALUES (%s, %s, %s, %s)",
            [str(uuid.uuid4()), str(profile_id), str(actual_role_id), str(org_unit_id)],
        )
    return {
        "id": profile_id,
        "user_id": user_id,
        "full_name": "PGS.TS Lê Minh Hoàng",
        "email": email,
        "org_unit_id": org_unit_id,
    }


def _create_draft_version(evidence, version_no: int, created_by_id: uuid.UUID) -> EvidenceVersion:
    digest = hashlib.sha256(f"evidence-{evidence.id}-v{version_no}".encode()).hexdigest()
    stored = StoredFile.objects.create(
        original_filename=f"{evidence.code}_v{version_no}.docx",
        storage_key=f"2026/12/{digest[:2]}/{digest}_{uuid.uuid4().hex}.docx",
        mime_type="application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        size_bytes=4096,
        sha256_hash=digest,
        uploaded_by_id=created_by_id,
    )
    return EvidenceVersion.objects.create(
        evidence=evidence,
        version_no=version_no,
        language_code="vi",
        docx_file=stored,
        status=EvidenceVersionStatus.DRAFT,
        file_sha256=digest,
        source=EvidenceVersionSource.UPLOAD,
        created_by_id=created_by_id,
    )


@pytest.mark.django_db
def test_submit_approve_flow(
    sample_user,
    sample_org_unit,
    sample_evidence_draft,
):
    """Luồng SUBMIT → APPROVE cập nhật evidence_current_version đúng version, tạo đúng 2 approval_event và supersede bản cũ."""
    evidence = sample_evidence_draft["evidence"]
    v1 = sample_evidence_draft["version"]
    EvidenceCurrentVersion.objects.filter(evidence=evidence).delete()
    approver = _create_approver_user(sample_org_unit["id"])

    editor_client = APIClient()
    editor_client.force_authenticate(user=_make_auth_user(sample_user))
    submit_resp = editor_client.post(
        f"/api/evidence-versions/{v1.id}/submit/",
        data={"comment": "Gửi duyệt bản v1"},
        format="json",
    )
    assert submit_resp.status_code == 201
    submit_event_id = submit_resp.json()["approval_event_id"]

    # Sau SUBMIT chưa thay đổi evidence_current_version
    assert not EvidenceCurrentVersion.objects.filter(evidence=evidence, language_code="vi").exists()
    v1.refresh_from_db()
    assert v1.status == EvidenceVersionStatus.SUBMITTED

    approver_client = APIClient()
    approver_client.force_authenticate(user=_make_auth_user(approver))
    approve_resp = approver_client.post(
        f"/api/approval-events/{submit_event_id}/approve/",
        data={"comment": "Đạt yêu cầu minh chứng"},
        format="json",
    )
    assert approve_resp.status_code == 200
    assert approve_resp.json()["current_version_id"] == str(v1.id)

    v1.refresh_from_db()
    assert v1.status == EvidenceVersionStatus.APPROVED
    pointer = EvidenceCurrentVersion.objects.get(evidence=evidence, language_code="vi")
    assert pointer.current_version_id == v1.id

    events_v1 = list(
        ApprovalEvent.objects.filter(entity_type="evidence_version", entity_id=v1.id).order_by("created_at")
    )
    assert len(events_v1) == 2
    assert [e.action for e in events_v1] == [ApprovalAction.SUBMIT, ApprovalAction.APPROVE]

    # Phê duyệt v2 → v1 tự động chuyển SUPERSEDED, current_version chuyển sang v2
    v2 = _create_draft_version(evidence, version_no=2, created_by_id=sample_user["id"])
    sub2 = editor_client.post(f"/api/evidence-versions/{v2.id}/submit/", format="json")
    assert sub2.status_code == 201
    app2 = approver_client.post(
        f"/api/approval-events/{sub2.json()['approval_event_id']}/approve/",
        format="json",
    )
    assert app2.status_code == 200
    v1.refresh_from_db()
    v2.refresh_from_db()
    assert v1.status == EvidenceVersionStatus.SUPERSEDED
    assert v2.status == EvidenceVersionStatus.APPROVED
    pointer.refresh_from_db()
    assert pointer.current_version_id == v2.id


@pytest.mark.django_db
def test_submit_twice_409(
    sample_user,
    sample_org_unit,
    sample_evidence_draft,
):
    """Gửi duyệt 2 lần hoặc phê duyệt lại bản đã APPROVED đều trả HTTP 409 Conflict."""
    v1 = sample_evidence_draft["version"]
    approver = _create_approver_user(sample_org_unit["id"])

    editor_client = APIClient()
    editor_client.force_authenticate(user=_make_auth_user(sample_user))
    resp_1 = editor_client.post(f"/api/evidence-versions/{v1.id}/submit/", format="json")
    assert resp_1.status_code == 201
    submit_event_id = resp_1.json()["approval_event_id"]

    resp_2 = editor_client.post(f"/api/evidence-versions/{v1.id}/submit/", format="json")
    assert resp_2.status_code == 409

    approver_client = APIClient()
    approver_client.force_authenticate(user=_make_auth_user(approver))
    assert approver_client.post(f"/api/approval-events/{submit_event_id}/approve/", format="json").status_code == 200
    assert approver_client.post(f"/api/approval-events/{submit_event_id}/approve/", format="json").status_code == 409
    assert editor_client.post(f"/api/evidence-versions/{v1.id}/submit/", format="json").status_code == 409


@pytest.mark.django_db
def test_replace_keeps_old_version(
    sample_user,
    sample_org_unit,
    sample_evidence_draft,
):
    """replace_evidence KHÔNG xóa old_version, cập nhật current_version và ghi approval_event action='REPLACE'."""
    evidence = sample_evidence_draft["evidence"]
    v1 = sample_evidence_draft["version"]
    v1.status = EvidenceVersionStatus.APPROVED
    v1.save(update_fields=["status"])
    v2 = _create_draft_version(evidence, version_no=2, created_by_id=sample_user["id"])
    approver = _create_approver_user(sample_org_unit["id"])

    approver_client = APIClient()
    approver_client.force_authenticate(user=_make_auth_user(approver))
    resp = approver_client.post(
        f"/api/evidences/{evidence.id}/replace/",
        data={
            "old_version_id": str(v1.id),
            "new_version_id": str(v2.id),
            "reason": "Thay thế bằng bản đóng dấu chính thức",
        },
        format="json",
    )

    assert resp.status_code == 200
    body = resp.json()
    assert body["action"] == ApprovalAction.REPLACE
    assert body["current_version_id"] == str(v2.id)

    assert EvidenceVersion.objects.filter(id=v1.id).exists()
    v1.refresh_from_db()
    v2.refresh_from_db()
    assert v1.status == EvidenceVersionStatus.SUPERSEDED
    assert v2.status == EvidenceVersionStatus.APPROVED

    replace_event = ApprovalEvent.objects.get(id=body["approval_event_id"])
    assert replace_event.action == ApprovalAction.REPLACE
    assert replace_event.new_values["old_version_id"] == str(v1.id)
    assert replace_event.new_values["new_version_id"] == str(v2.id)


@pytest.mark.django_db
def test_approve_requires_permission(
    sample_user,
    sample_user_no_perm,
    sample_evidence_draft,
):
    """Người dùng không có quyền phê duyệt (sample_user_no_perm hoặc editor thường) gọi approve → HTTP 403."""
    v1 = sample_evidence_draft["version"]

    editor_client = APIClient()
    editor_client.force_authenticate(user=_make_auth_user(sample_user))
    sub_resp = editor_client.post(f"/api/evidence-versions/{v1.id}/submit/", format="json")
    assert sub_resp.status_code == 201
    submit_event_id = sub_resp.json()["approval_event_id"]

    # 1. Tài khoản không quyền → 403
    no_perm_client = APIClient()
    no_perm_client.force_authenticate(user=_make_auth_user(sample_user_no_perm))
    resp_no_perm = no_perm_client.post(f"/api/approval-events/{submit_event_id}/approve/", format="json")
    assert resp_no_perm.status_code == 403

    # 2. Chính người soạn (chỉ có role EVIDENCE_OWNER, không có quyền phê duyệt) → 403
    resp_editor = editor_client.post(f"/api/approval-events/{submit_event_id}/approve/", format="json")
    assert resp_editor.status_code == 403

    v1.refresh_from_db()
    assert v1.status == EvidenceVersionStatus.SUBMITTED


@pytest.mark.django_db
def test_reject_requires_reason_and_keeps_current_version(
    sample_user,
    sample_org_unit,
    sample_evidence_draft,
):
    """Từ chối bắt buộc có lý do (thiếu → 400); khi từ chối hợp lệ giữ nguyên evidence_current_version và ghi REJECT."""
    evidence = sample_evidence_draft["evidence"]
    v1 = sample_evidence_draft["version"]
    v1.status = EvidenceVersionStatus.APPROVED
    v1.save(update_fields=["status"])
    current_before = EvidenceCurrentVersion.objects.get(evidence=evidence, language_code="vi")
    assert current_before.current_version_id == v1.id

    v2 = _create_draft_version(evidence, version_no=2, created_by_id=sample_user["id"])
    approver = _create_approver_user(sample_org_unit["id"])

    editor_client = APIClient()
    editor_client.force_authenticate(user=_make_auth_user(sample_user))
    sub_resp = editor_client.post(f"/api/evidence-versions/{v2.id}/submit/", format="json")
    assert sub_resp.status_code == 201
    submit_event_id = sub_resp.json()["approval_event_id"]

    approver_client = APIClient()
    approver_client.force_authenticate(user=_make_auth_user(approver))

    # Thiếu lý do → HTTP 400
    bad_resp = approver_client.post(
        f"/api/approval-events/{submit_event_id}/reject/",
        data={"reason": "   "},
        format="json",
    )
    assert bad_resp.status_code == 400

    # Có lý do hợp lệ → HTTP 200, status='REJECTED', current_version không đổi
    reason_text = "Thiếu chữ ký và dấu xác nhận của trưởng đơn vị"
    ok_resp = approver_client.post(
        f"/api/approval-events/{submit_event_id}/reject/",
        data={"reason": reason_text},
        format="json",
    )
    assert ok_resp.status_code == 200
    assert ok_resp.json()["action"] == ApprovalAction.REJECT
    assert ok_resp.json()["status"] == EvidenceVersionStatus.REJECTED

    v2.refresh_from_db()
    assert v2.status == EvidenceVersionStatus.REJECTED

    current_after = EvidenceCurrentVersion.objects.get(evidence=evidence, language_code="vi")
    assert current_after.current_version_id == v1.id

    reject_event = ApprovalEvent.objects.get(id=ok_resp.json()["approval_event_id"])
    assert reject_event.action == ApprovalAction.REJECT
    assert reject_event.comment == reason_text

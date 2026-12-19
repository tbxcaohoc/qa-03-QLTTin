import hashlib
import io
from types import SimpleNamespace
import uuid
import zipfile

import jwt
import pytest
from django.core.files.uploadedfile import SimpleUploadedFile
from django.db import connection
from rest_framework.test import APIClient

from evidence_files.constants import (
    AuditAction,
    EvidenceVersionSource,
    EvidenceVersionStatus,
)
from evidence_files.models import (
    AuditLog,
    Evidence,
    EvidenceCurrentVersion,
    EvidenceLink,
    EvidenceVersion,
    StoredFile,
)
from evidence_files.services.edit_session_service import compute_document_key, open_session
from evidence_files.services.generate_service import generate_evidence_from_template
from evidence_files.services.storage import LocalStorage


def _make_auth_user(user_dict: dict):
    return SimpleNamespace(
        id=user_dict["user_id"],
        user_id=user_dict["user_id"],
        is_authenticated=True,
    )


def _make_valid_docx_bytes(text: str = "Minh chung QEMS") -> bytes:
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as zf:
        zf.writestr(
            "[Content_Types].xml",
            '<?xml version="1.0" encoding="UTF-8"?>'
            '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
            '<Default Extension="xml" ContentType="application/xml"/></Types>',
        )
        zf.writestr(
            "word/document.xml",
            f'<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>{text}</w:t></w:r></w:p></w:body></w:document>',
        )
    return buf.getvalue()


def _create_approver_user(org_unit_id: uuid.UUID) -> dict:
    profile_id = uuid.uuid4()
    user_id = uuid.uuid4()
    role_id = uuid.uuid4()
    email = f"approver.int.{profile_id.hex[:6]}@qems.local"
    with connection.cursor() as cursor:
        cursor.execute(
            """
            INSERT INTO profiles (id, user_id, full_name, email, org_unit_id, is_active)
            VALUES (%s, %s, %s, %s, %s, TRUE)
            """,
            [str(profile_id), str(user_id), "PGS.TS Trần Văn Duyệt", email, str(org_unit_id)],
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
        "full_name": "PGS.TS Trần Văn Duyệt",
        "email": email,
        "org_unit_id": org_unit_id,
    }


@pytest.mark.django_db
def test_permission_denied_returns_403(
    db_schema_dependencies,
    sample_user,
    sample_user_no_perm,
    sample_program,
    sample_evidence_draft,
):
    """Phân hệ A: mọi endpoint kiểm tra permission_code cụ thể và trả 403 khi thiếu quyền."""
    evidence = sample_evidence_draft["evidence"]
    version = sample_evidence_draft["version"]

    no_perm_client = APIClient()
    no_perm_client.force_authenticate(user=_make_auth_user(sample_user_no_perm))

    tree_resp = no_perm_client.get(
        f"/api/evidences/tree/?standard_set_version_id={sample_program['standard_set_version_id']}&program_id={sample_program['training_program_id']}"
    )
    assert tree_resp.status_code == 403

    list_resp = no_perm_client.get("/api/evidences/?q=H1")
    assert list_resp.status_code == 403

    submit_resp = no_perm_client.post(f"/api/evidence-versions/{version.id}/submit/", format="json")
    assert submit_resp.status_code == 403

    dl_resp = no_perm_client.get(f"/api/evidence-versions/{version.id}/download/?format=docx")
    assert dl_resp.status_code == 403

    upload_file = SimpleUploadedFile(
        "test.docx",
        _make_valid_docx_bytes(),
        content_type="application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    )
    upload_resp = no_perm_client.post(
        f"/api/evidences/{evidence.id}/upload/",
        data={"file": upload_file},
        format="multipart",
    )
    assert upload_resp.status_code == 403

    # Người soạn (EVIDENCE_OWNER) được submit nhưng KHÔNG có quyền evidence.approve → 403
    owner_client = APIClient()
    owner_client.force_authenticate(user=_make_auth_user(sample_user))
    ok_submit = owner_client.post(f"/api/evidence-versions/{version.id}/submit/", format="json")
    assert ok_submit.status_code == 201
    event_id = ok_submit.json()["approval_event_id"]

    deny_approve = owner_client.post(f"/api/approval-events/{event_id}/approve/", format="json")
    assert deny_approve.status_code == 403


@pytest.mark.django_db
def test_mandatory_requirement_blocks_submit(
    db_schema_dependencies,
    sample_user,
    sample_program,
    sample_requirement,
    sample_template,
    sample_evidence_draft,
    monkeypatch,
    tmp_path,
):
    """Phân hệ B: requirement mandatory bắt buộc có >=1 evidence_link is_primary=True trước submit_for_approval."""
    evidence = sample_evidence_draft["evidence"]
    version = sample_evidence_draft["version"]

    # Gỡ cờ is_primary trên link duy nhất của requirement mandatory → submit phải bị chặn (400)
    EvidenceLink.objects.filter(evidence=evidence).update(is_primary=False)

    client = APIClient()
    client.force_authenticate(user=_make_auth_user(sample_user))
    blocked = client.post(f"/api/evidence-versions/{version.id}/submit/", format="json")
    assert blocked.status_code == 400
    assert "is_primary" in blocked.json()["detail"]

    version.refresh_from_db()
    assert version.status == EvidenceVersionStatus.DRAFT

    # Khôi phục is_primary=True → submit thành công
    EvidenceLink.objects.filter(evidence=evidence).update(is_primary=True)
    ok = client.post(f"/api/evidence-versions/{version.id}/submit/", format="json")
    assert ok.status_code == 201
    version.refresh_from_db()
    assert version.status == EvidenceVersionStatus.SUBMITTED

    # Kiểm tra sinh từ mẫu luôn gắn evidence_link trỏ evidence_requirement hợp lệ với is_primary=True
    monkeypatch.setattr(
        "evidence_files.services.generate_service._convert_docx_bytes_to_pdf",
        lambda _b: b"%PDF-1.4\n%%EOF\n",
    )
    gen_res = generate_evidence_from_template(
        requirement_id=sample_requirement["evidence_requirement_id"],
        user=_make_auth_user(sample_user),
        context={"program_id": str(sample_program["training_program_id"])},
        storage=LocalStorage(root=str(tmp_path)),
    )
    assert EvidenceLink.objects.filter(
        evidence=gen_res.version.evidence,
        evidence_requirement_id=sample_requirement["evidence_requirement_id"],
        is_primary=True,
    ).exists()


@pytest.mark.django_db
def test_tree_endpoint_returns_nested_structure(
    db_schema_dependencies,
    sample_user,
    sample_program,
    sample_requirement,
    sample_evidence_draft,
):
    """GET /api/evidences/tree/ trả cây lồng nhau TC -> Tiêu chí -> danh sách minh chứng đủ trường UI QEMS."""
    client = APIClient()
    client.force_authenticate(user=_make_auth_user(sample_user))

    resp = client.get(
        "/api/evidences/tree/",
        data={
            "standard_set_version_id": str(sample_program["standard_set_version_id"]),
            "program_id": str(sample_program["training_program_id"]),
        },
    )
    assert resp.status_code == 200
    body = resp.json()
    assert len(body["standards"]) == 1

    std_node = body["standards"][0]
    assert std_node["code"] == "TC 01"
    assert len(std_node["criteria"]) == 1

    crit_node = std_node["criteria"][0]
    assert crit_node["code"] == "1.1"
    assert len(crit_node["evidences"]) == 1

    ev_node = crit_node["evidences"][0]
    assert ev_node["code"] == "H1.01.01.01"
    assert ev_node["title"] == sample_evidence_draft["evidence"].title
    assert ev_node["assignee_name"] == sample_user["full_name"]
    assert ev_node["status_label"] == "Đang soạn"


@pytest.mark.django_db
def test_filter_by_program_major_standard(
    db_schema_dependencies,
    sample_user,
    sample_org_unit,
    sample_program,
    sample_evidence_draft,
):
    """GET /api/evidences/ lọc chuẩn theo program_id, major_id, standard_set_version_id và tìm nhanh q."""
    # Tạo thêm 1 ngành + CTĐT + bộ tiêu chuẩn khác và 1 minh chứng thuộc bộ đó
    major2_id = uuid.uuid4()
    prog2_id = uuid.uuid4()
    ssv2_id = uuid.uuid4()
    suffix = prog2_id.hex[:6]
    with connection.cursor() as cursor:
        cursor.execute(
            "INSERT INTO major (id, code, name, education_level) VALUES (%s, %s, %s, %s)",
            [str(major2_id), f"7340101-{suffix}", "Quản trị kinh doanh", "Đại học"],
        )
        cursor.execute(
            """
            INSERT INTO training_program (id, code, name, major_id, org_unit_id)
            VALUES (%s, %s, %s, %s, %s)
            """,
            [str(prog2_id), f"CTDT-QTKD-{suffix}", "CTĐT QTKD 2024", str(major2_id), str(sample_org_unit["id"])],
        )
        cursor.execute(
            """
            INSERT INTO standard_set_version (id, code, name, version_label, education_level, is_active)
            VALUES (%s, %s, %s, %s, %s, TRUE)
            """,
            [str(ssv2_id), f"AUN-QA-{suffix}", "Bộ tiêu chuẩn AUN-QA", "v4.0", "Đại học"],
        )

    ev2 = Evidence.objects.create(
        code="H2.05.01.09",
        title="Báo cáo khảo sát nhà tuyển dụng QTKD",
        program_id=prog2_id,
        standard_set_version_id=ssv2_id,
        org_unit_id=sample_org_unit["id"],
        owner_id=sample_user["id"],
    )

    client = APIClient()
    client.force_authenticate(user=_make_auth_user(sample_user))

    by_program = client.get("/api/evidences/", data={"program_id": str(prog2_id)})
    assert by_program.status_code == 200
    assert [r["id"] for r in by_program.json()["results"]] == [str(ev2.id)]

    by_major = client.get("/api/evidences/", data={"major_id": str(sample_program["major_id"])})
    assert by_major.status_code == 200
    assert [r["code"] for r in by_major.json()["results"]] == ["H1.01.01.01"]

    by_ssv = client.get("/api/evidences/", data={"standard_set_version_id": str(ssv2_id)})
    assert by_ssv.status_code == 200
    assert [r["code"] for r in by_ssv.json()["results"]] == ["H2.05.01.09"]

    by_code_q = client.get("/api/evidences/", data={"q": "H2.05"})
    assert by_code_q.status_code == 200
    assert [r["code"] for r in by_code_q.json()["results"]] == ["H2.05.01.09"]

    by_title_q = client.get("/api/evidences/", data={"q": "nhà tuyển dụng"})
    assert by_title_q.status_code == 200
    assert [r["code"] for r in by_title_q.json()["results"]] == ["H2.05.01.09"]


@pytest.mark.django_db
def test_audit_log_on_all_writes(
    db_schema_dependencies,
    sample_user,
    sample_org_unit,
    sample_evidence_draft,
    settings,
    monkeypatch,
    tmp_path,
):
    """Phân hệ G + H: mọi thao tác ghi (upload, callback, submit, approve, replace) đều ghi audit_log JSONB và không tự xếp hộp."""
    settings.STORAGE_ROOT = str(tmp_path)
    settings.ONLYOFFICE_JWT_SECRET = "integration-jwt-secret"
    settings.ONLYOFFICE_SERVER_URL = "http://onlyoffice.local"

    evidence = sample_evidence_draft["evidence"]
    EvidenceCurrentVersion.objects.filter(evidence=evidence).delete()
    approver = _create_approver_user(sample_org_unit["id"])

    owner_client = APIClient()
    owner_client.force_authenticate(user=_make_auth_user(sample_user))
    approver_client = APIClient()
    approver_client.force_authenticate(user=_make_auth_user(approver))

    # 1. UPLOAD
    upload_bytes = _make_valid_docx_bytes("Ban tai len v2")
    upload_resp = owner_client.post(
        f"/api/evidences/{evidence.id}/upload/",
        data={
            "file": SimpleUploadedFile(
                "H1.01.01.01_v2.docx",
                upload_bytes,
                content_type="application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            )
        },
        format="multipart",
    )
    assert upload_resp.status_code == 201
    v2_id = uuid.UUID(upload_resp.json()["version_id"])
    v2 = EvidenceVersion.objects.get(id=v2_id)

    # 2. ONLYOFFICE CALLBACK (status=2)
    open_session(version_id=v2.id, user=_make_auth_user(sample_user))
    edited_bytes = _make_valid_docx_bytes("Ban sua OnlyOffice v3")
    edited_sha = hashlib.sha256(edited_bytes).hexdigest()
    monkeypatch.setattr(
        "evidence_files.services.onlyoffice_service._download_onlyoffice_file",
        lambda _url: edited_bytes,
    )
    cb_payload = {
        "status": 2,
        "key": compute_document_key(v2),
        "url": "http://onlyoffice.local/cache/files/edited.docx",
        "fileHash": edited_sha,
    }
    cb_token = jwt.encode({"payload": cb_payload}, settings.ONLYOFFICE_JWT_SECRET, algorithm="HS256")
    cb_resp = APIClient().post(
        f"/onlyoffice/callback/{v2.id}/",
        data={**cb_payload, "token": cb_token},
        format="json",
        HTTP_AUTHORIZATION=f"Bearer {cb_token}",
    )
    assert cb_resp.status_code == 200
    assert cb_resp.json()["error"] == 0
    v3_id = uuid.UUID(cb_resp.json()["new_version_id"])

    # 3. SUBMIT (v2)
    sub_resp = owner_client.post(f"/api/evidence-versions/{v2.id}/submit/", format="json")
    assert sub_resp.status_code == 201
    submit_event_id = sub_resp.json()["approval_event_id"]

    # 4. APPROVE (v2)
    app_resp = approver_client.post(f"/api/approval-events/{submit_event_id}/approve/", format="json")
    assert app_resp.status_code == 200

    # 5. REPLACE (v2 → v3)
    rep_resp = approver_client.post(
        f"/api/evidences/{evidence.id}/replace/",
        data={"old_version_id": str(v2.id), "new_version_id": str(v3_id), "reason": "Thay bằng bản OnlyOffice"},
        format="json",
    )
    assert rep_resp.status_code == 200

    # Kiểm tra audit_log JSONB old_values & new_values cho đủ 5 thao tác ghi
    expected_actions = [
        AuditAction.UPLOAD_EVIDENCE,
        AuditAction.ONLYOFFICE_CALLBACK_SAVED,
        AuditAction.APPROVAL_SUBMIT,
        AuditAction.APPROVAL_APPROVE,
        AuditAction.APPROVAL_REPLACE,
    ]
    for action in expected_actions:
        log = AuditLog.objects.filter(action=action).order_by("-created_at").first()
        assert log is not None, f"Thiếu audit_log cho action={action}"
        assert isinstance(log.old_values, dict), f"old_values không phải JSONB dict cho {action}"
        assert isinstance(log.new_values, dict), f"new_values không phải JSONB dict cho {action}"

    # Phân hệ C/H: đổi current_version KHÔNG tự gắn box/storage_location hay tạo evidence_placement
    evidence.refresh_from_db()
    assert evidence.box_id is None
    assert evidence.storage_location_id is None
    with connection.cursor() as cursor:
        cursor.execute("SELECT to_regclass('public.evidence_placement')")
        if cursor.fetchone()[0] is not None:
            cursor.execute("SELECT COUNT(*) FROM evidence_placement WHERE evidence_id = %s", [str(evidence.id)])
            assert cursor.fetchone()[0] == 0

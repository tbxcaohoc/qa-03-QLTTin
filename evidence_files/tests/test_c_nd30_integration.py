from dataclasses import replace
from datetime import date
import hashlib
import json
from pathlib import Path
import subprocess
from types import SimpleNamespace
import uuid
import jwt
import pytest
from django.test.utils import capture_on_commit_callbacks
from rest_framework.test import APIClient

from evidence_files.constants import (
    ApprovalAction,
    AuditAction,
    DocEditSessionStatus,
    EvidenceVersionSource,
    EvidenceVersionStatus,
)
from evidence_files.models import (
    ApprovalEvent,
    AuditLog,
    DocEditSession,
    EvidenceCurrentVersion,
    EvidenceVersion,
)
from evidence_files.nd30.builder import Block, DraftData, build_docx
from evidence_files.nd30.loader import load_rules
from evidence_files.services import (
    compliance_service,
    nd30_service,
    onlyoffice_service,
    render_service,
)
from evidence_files.services.storage import LocalStorage


def _make_auth_user(user_dict: dict):
    return SimpleNamespace(
        id=user_dict["user_id"],
        user_id=user_dict["user_id"],
        is_authenticated=True,
    )


def _sample_docx_bytes() -> bytes:
    draft = DraftData(
        doc_type="QD",
        co_quan_chu_quan="BỘ GIÁO DỤC VÀ ĐÀO TẠO",
        co_quan_ban_hanh="TRƯỜNG ĐẠI HỌC CÔNG NGHỆ THÔNG TIN",
        so=12,
        ky_hieu="QĐ-ĐHCNTT",
        dia_danh="TP. Hồ Chí Minh",
        ngay_ban_hanh=date(2026, 3, 5),
        ten_loai="QUYẾT ĐỊNH",
        trich_yeu="Về việc ban hành quy trình kiểm định chất lượng",
        can_cu=["Căn cứ Nghị định số 30/2020/NĐ-CP ngày 05 tháng 3 năm 2020"],
        noi_dung=[
            Block(type="heading", level=1, text="Điều 1. Phạm vi áp dụng"),
            Block(type="paragraph", text="Quy định này áp dụng cho các đơn vị trong trường."),
        ],
        quyen_han_ky="KT.",
        chuc_vu_ky="PHÓ HIỆU TRƯỞNG",
        ho_ten_ky="Nguyễn Văn An",
        noi_nhan=["Như Điều 1", "Lưu: VT"],
    )
    return build_docx(draft)


def _attach_docx_bytes(version: EvidenceVersion, storage: LocalStorage, docx_bytes: bytes) -> None:
    saved = storage.save(docx_bytes, "docx")
    stored = version.docx_file
    stored.storage_key = saved.storage_key
    stored.size_bytes = saved.size_bytes
    stored.sha256_hash = saved.sha256_hash
    stored.save(update_fields=["storage_key", "size_bytes", "sha256_hash"])
    version.file_sha256 = saved.sha256_hash
    version.save(update_fields=["file_sha256"])


def _mock_libreoffice_success(monkeypatch):
    monkeypatch.setattr(render_service.shutil, "which", lambda cmd: "/usr/bin/libreoffice")

    def _fake_run(cmd, *args, **kwargs):
        outdir = Path(cmd[cmd.index("--outdir") + 1])
        (outdir / "document.pdf").write_bytes(b"%PDF-1.4\n% ND30 integration test PDF\n%%EOF")
        return subprocess.CompletedProcess(cmd, 0, stdout="ok", stderr="")

    monkeypatch.setattr(render_service.subprocess, "run", _fake_run)


@pytest.mark.django_db
def test_editor_callback_enqueues_check_and_failure_does_not_break_version(
    tmp_path,
    settings,
    monkeypatch,
    sample_user,
    sample_evidence_draft,
):
    """Callback status=2 từ OnlyOffice đưa run_check vào hàng đợi nền; lỗi kiểm tra không làm hỏng phiên bản mới."""
    storage_dir = tmp_path / "oo_nd30_cb"
    settings.STORAGE_ROOT = str(storage_dir)
    settings.EVIDENCE_STORAGE_ROOT = str(storage_dir)
    settings.ONLYOFFICE_JWT_SECRET = "test-onlyoffice-nd30-secret"
    settings.ONLYOFFICE_SERVER_URL = "https://onlyoffice.test.local"
    settings.ND30_USE_CELERY = False

    v1 = sample_evidence_draft["version"]
    client = APIClient()
    client.force_authenticate(user=_make_auth_user(sample_user))
    open_resp = client.get(f"/api/evidence-versions/{v1.id}/editor-config/")
    assert open_resp.status_code == 200
    doc_key = open_resp.json()["config"]["document"]["key"]

    edited_bytes = _sample_docx_bytes()
    edited_sha256 = hashlib.sha256(edited_bytes).hexdigest()
    monkeypatch.setattr(onlyoffice_service, "_download_onlyoffice_file", lambda url: edited_bytes)

    called_version_ids: list[uuid.UUID] = []

    def _failing_run_check(*, version_id, user=None, doc_type=None, storage=None, **kwargs):
        called_version_ids.append(version_id)
        raise RuntimeError("Simulated background ND30 checker failure")

    monkeypatch.setattr(compliance_service, "run_check", _failing_run_check)

    callback_payload = {
        "status": 2,
        "key": doc_key,
        "url": "https://onlyoffice.test.local/cache/files/edited.docx",
        "fileHash": edited_sha256,
    }
    token = jwt.encode({"payload": callback_payload}, settings.ONLYOFFICE_JWT_SECRET, algorithm="HS256")

    with capture_on_commit_callbacks(execute=True):
        resp = APIClient().post(
            f"/onlyoffice/callback/{v1.id}/",
            data={**callback_payload, "token": token},
            format="json",
        )
    compliance_service.wait_for_pending_checks(timeout=5.0)

    assert resp.status_code == 200
    assert resp.json() == {"error": 0}

    new_version = (
        EvidenceVersion.objects.filter(
            evidence=v1.evidence,
            source=EvidenceVersionSource.EDITOR,
        )
        .order_by("-version_no")
        .first()
    )
    assert new_version is not None
    assert new_version.version_no == v1.version_no + 1
    assert new_version.status == EvidenceVersionStatus.DRAFT
    assert new_version.file_sha256 == edited_sha256
    assert called_version_ids == [new_version.id]
    assert DocEditSession.objects.get(version=v1, document_key=doc_key).status == DocEditSessionStatus.SAVED


@pytest.mark.django_db
def test_submit_warn_mode_requires_reason_below_threshold(
    settings,
    sample_user,
    sample_evidence_draft,
):
    """Chế độ warn: điểm < ngưỡng hoặc còn lỗi error bắt buộc nhập lý do >= 10 ký tự và lưu vào approval_event + audit_log."""
    settings.ND30_SUBMIT_GATE = {"mode": "warn", "min_score": 75, "min_reason_length": 10}
    v1 = sample_evidence_draft["version"]
    v1.format_score = 68
    v1.format_check_json = {
        "rule_set_version": "ND30-2020.1",
        "total_score": 68,
        "grade": "C",
        "counts": {"error": 1, "warning": 1, "info": 0},
        "issues": [{"rule_id": "ND30.MARGIN.03", "severity": "error", "message": "Lề trái chưa đạt"}],
    }
    v1.save(update_fields=["format_score", "format_check_json"])

    client = APIClient()
    client.force_authenticate(user=_make_auth_user(sample_user))

    # Không có lý do hoặc lý do ngắn < 10 ký tự -> bị từ chối 400
    bad_resp = client.post(
        f"/api/evidence-versions/{v1.id}/submit/",
        data={"comment": "Ngắn"},
        format="json",
    )
    assert bad_resp.status_code == 400
    v1.refresh_from_db()
    assert v1.status == EvidenceVersionStatus.DRAFT

    reason_text = "Bản scan gốc từ đơn vị ngoài, cần gửi duyệt gấp trong ngày"
    ok_resp = client.post(
        f"/api/evidence-versions/{v1.id}/submit/",
        data={"comment": reason_text},
        format="json",
    )
    assert ok_resp.status_code == 201
    v1.refresh_from_db()
    assert v1.status == EvidenceVersionStatus.SUBMITTED

    event = ApprovalEvent.objects.get(id=ok_resp.json()["approval_event_id"])
    assert event.action == ApprovalAction.SUBMIT
    assert event.comment == reason_text
    assert event.new_values["submit_gate"]["reason"] == reason_text
    assert event.new_values["submit_gate"]["triggered"] is True

    audit = AuditLog.objects.filter(
        action=AuditAction.SUBMIT,
        table_name="evidence_version",
        record_id=v1.id,
    ).order_by("-created_at").first()
    assert audit is not None
    assert audit.new_values["submit_gate"]["reason"] == reason_text


@pytest.mark.django_db
def test_submit_block_mode_returns_409_with_error_issues(
    settings,
    sample_user,
    sample_evidence_draft,
):
    """Chế độ block: từ chối gửi duyệt (HTTP 409) khi phiên bản còn lỗi thể thức mức 'error'."""
    settings.ND30_SUBMIT_GATE = {"mode": "block", "min_score": 75, "min_reason_length": 10}
    v1 = sample_evidence_draft["version"]
    v1.format_score = 82
    v1.format_check_json = {
        "rule_set_version": "ND30-2020.1",
        "total_score": 82,
        "grade": "B",
        "counts": {"error": 2, "warning": 0, "info": 0},
        "issues": [{"rule_id": "ND30.ELEM.01", "severity": "error", "message": "Thiếu Quốc hiệu"}],
    }
    v1.save(update_fields=["format_score", "format_check_json"])

    client = APIClient()
    client.force_authenticate(user=_make_auth_user(sample_user))
    resp = client.post(
        f"/api/evidence-versions/{v1.id}/submit/",
        data={"comment": "Đã giải trình rất dài để xin gửi duyệt"},
        format="json",
    )
    assert resp.status_code == 409
    v1.refresh_from_db()
    assert v1.status == EvidenceVersionStatus.DRAFT
    assert not ApprovalEvent.objects.filter(entity_id=v1.id, action=ApprovalAction.SUBMIT).exists()


@pytest.mark.django_db
def test_submit_off_mode_skips_check(
    settings,
    sample_user,
    sample_evidence_draft,
):
    """Chế độ off: bỏ qua kiểm tra thể thức khi gửi duyệt ngay cả khi điểm thấp và có lỗi error."""
    settings.ND30_SUBMIT_GATE = {"mode": "off", "min_score": 75, "min_reason_length": 10}
    v1 = sample_evidence_draft["version"]
    v1.format_score = 40
    v1.format_check_json = {
        "rule_set_version": "ND30-2020.1",
        "total_score": 40,
        "grade": "D",
        "counts": {"error": 5, "warning": 2, "info": 0},
        "issues": [{"rule_id": "ND30.PAGE.01", "severity": "error", "message": "Sai khổ giấy"}],
    }
    v1.save(update_fields=["format_score", "format_check_json"])

    client = APIClient()
    client.force_authenticate(user=_make_auth_user(sample_user))
    resp = client.post(f"/api/evidence-versions/{v1.id}/submit/", data={}, format="json")

    assert resp.status_code == 201
    body = resp.json()
    assert body["submit_gate"]["mode"] == "off"
    assert body["submit_gate"]["triggered"] is False
    v1.refresh_from_db()
    assert v1.status == EvidenceVersionStatus.SUBMITTED


@pytest.mark.django_db
def test_recheck_with_new_rule_set_creates_new_report_not_new_version(
    tmp_path,
    settings,
    monkeypatch,
    sample_user,
    sample_evidence_draft,
):
    """Kiểm tra lại với rule_set_version mới tạo báo cáo mới ngay trên phiên bản đích, không sinh version mới."""
    storage_dir = tmp_path / "nd30_recheck_storage"
    settings.STORAGE_ROOT = str(storage_dir)
    settings.EVIDENCE_STORAGE_ROOT = str(storage_dir)

    storage = LocalStorage()
    evidence = sample_evidence_draft["evidence"]
    v1 = sample_evidence_draft["version"]
    _attach_docx_bytes(v1, storage, _sample_docx_bytes())
    v1.format_score = 70
    v1.format_check_json = {"rule_set_version": "ND30-2020.0", "total_score": 70, "grade": "C"}
    v1.save(update_fields=["format_score", "format_check_json"])

    base_rules = load_rules()
    upgraded_rules = replace(base_rules, rule_set_version="ND30-2020.2")
    monkeypatch.setattr(nd30_service, "load_rules", lambda *args, **kwargs: upgraded_rules)

    versions_before = EvidenceVersion.objects.filter(evidence=evidence).count()

    client = APIClient()
    client.force_authenticate(user=_make_auth_user(sample_user))
    resp = client.post(f"/api/evidence-versions/{v1.id}/format-check/", data={}, format="json")

    assert resp.status_code == 200
    body = resp.json()
    assert body["version_id"] == str(v1.id)
    assert body["report"]["rule_set_version"] == "ND30-2020.2"
    assert EvidenceVersion.objects.filter(evidence=evidence).count() == versions_before

    v1.refresh_from_db()
    assert v1.format_check_json["rule_set_version"] == "ND30-2020.2"
    assert v1.format_score == body["format_score"]


@pytest.mark.django_db
def test_current_version_unchanged_by_any_check(
    tmp_path,
    settings,
    monkeypatch,
    sample_user,
    sample_evidence_draft,
):
    """Không bước kiểm tra/soát lại/autofix/submit nào được phép đổi evidence_current_version."""
    storage_dir = tmp_path / "nd30_current_ptr_storage"
    settings.STORAGE_ROOT = str(storage_dir)
    settings.EVIDENCE_STORAGE_ROOT = str(storage_dir)
    settings.ND30_SUBMIT_GATE = {"mode": "warn", "min_score": 75, "min_reason_length": 10}
    _mock_libreoffice_success(monkeypatch)

    storage = LocalStorage()
    evidence = sample_evidence_draft["evidence"]
    v1 = sample_evidence_draft["version"]
    v1.status = EvidenceVersionStatus.APPROVED
    v1.save(update_fields=["status"])

    pointer = EvidenceCurrentVersion.objects.get(evidence=evidence, language_code="vi")
    assert pointer.current_version_id == v1.id

    docx_bytes = _sample_docx_bytes()
    saved = storage.save(docx_bytes, "docx")
    from evidence_files.models import StoredFile

    stored_v2 = StoredFile.objects.create(
        original_filename=f"{evidence.code}_v2.docx",
        storage_key=saved.storage_key,
        mime_type="application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        size_bytes=saved.size_bytes,
        sha256_hash=saved.sha256_hash,
        uploaded_by_id=sample_user["id"],
    )
    v2 = EvidenceVersion.objects.create(
        evidence=evidence,
        version_no=2,
        language_code="vi",
        docx_file=stored_v2,
        status=EvidenceVersionStatus.DRAFT,
        file_sha256=saved.sha256_hash,
        source=EvidenceVersionSource.EDITOR,
        created_by_id=sample_user["id"],
    )

    auth_user = _make_auth_user(sample_user)
    client = APIClient()
    client.force_authenticate(user=auth_user)

    # 1. compliance_service.run_check
    compliance_service.run_check(version_id=v2.id, user=auth_user, storage=storage)
    pointer.refresh_from_db()
    assert pointer.current_version_id == v1.id

    # 2. POST /format-check/
    recheck_resp = client.post(f"/api/evidence-versions/{v2.id}/format-check/", data={}, format="json")
    assert recheck_resp.status_code == 200
    pointer.refresh_from_db()
    assert pointer.current_version_id == v1.id

    # 3. POST /autofix/
    autofix_resp = client.post(f"/api/evidence-versions/{v2.id}/autofix/", data={}, format="json")
    assert autofix_resp.status_code == 201
    pointer.refresh_from_db()
    assert pointer.current_version_id == v1.id

    # 4. POST /submit/
    submit_resp = client.post(
        f"/api/evidence-versions/{v2.id}/submit/",
        data={"comment": "Gửi duyệt phiên bản v2 sau khi kiểm tra thể thức"},
        format="json",
    )
    assert submit_resp.status_code == 201
    pointer.refresh_from_db()
    assert pointer.current_version_id == v1.id

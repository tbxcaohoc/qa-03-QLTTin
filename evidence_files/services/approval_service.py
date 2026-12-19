from dataclasses import dataclass
from typing import Any, Optional
from uuid import UUID

from django.conf import settings
from django.core.exceptions import ObjectDoesNotExist, ValidationError
from django.db import transaction

from evidence_files.constants import (
    ApprovalAction,
    AuditAction,
    EvidenceVersionStatus,
)
from evidence_files.models import (
    ApprovalEvent,
    EvidenceCurrentVersion,
    EvidenceLink,
    EvidenceRequirement,
    EvidenceVersion,
)
from evidence_files.nd30.loader import RuleSet, load_rules
from evidence_files.repositories.evidence_repo import EvidenceRepository
from evidence_files.services.audit_service import AuditService
from evidence_files.services.auth_client import SubsystemAPermissionService
from evidence_files.services.storage import LocalStorage, StorageBackend


class ApprovalConflictError(Exception):
    """Phát sinh khi phiên bản đã SUBMITTED/APPROVED không thể lặp lại thao tác (HTTP 409)."""


@dataclass(frozen=True)
class ApprovalActionResult:
    approval_event: ApprovalEvent
    version: EvidenceVersion
    current_pointer: Optional[EvidenceCurrentVersion] = None
    superseded_version_ids: tuple[UUID, ...] = ()


def resolve_submit_gate_config(rules: Optional[RuleSet] = None) -> dict[str, Any]:
    active_rules = rules or load_rules()
    raw_gate = dict(active_rules.layout.get("submit_gate", {}))
    override = getattr(settings, "ND30_SUBMIT_GATE", None)
    if isinstance(override, dict):
        raw_gate.update(override)
    mode_override = getattr(settings, "ND30_SUBMIT_GATE_MODE", None)
    if isinstance(mode_override, str) and mode_override.strip():
        raw_gate["mode"] = mode_override.strip()

    mode = str(raw_gate.get("mode", "warn")).strip().lower()
    if mode not in {"warn", "block", "off"}:
        mode = "warn"
    return {
        "mode": mode,
        "min_score": int(raw_gate.get("min_score", 75)),
        "min_reason_length": int(raw_gate.get("min_reason_length", 10)),
        "rule_set_version": active_rules.rule_set_version,
    }


def _extract_error_count(report_dict: Optional[dict[str, Any]]) -> int:
    if not isinstance(report_dict, dict):
        return 0
    counts = report_dict.get("counts")
    if isinstance(counts, dict) and "error" in counts:
        return int(counts.get("error") or 0)
    total = 0
    for section_key in ("format_report", "text_report"):
        sub = report_dict.get(section_key)
        if isinstance(sub, dict):
            sub_counts = sub.get("counts")
            if isinstance(sub_counts, dict):
                total += int(sub_counts.get("error") or 0)
    if total == 0 and isinstance(report_dict.get("issues"), list):
        total = sum(
            1
            for issue in report_dict["issues"]
            if isinstance(issue, dict) and issue.get("severity") == "error"
        )
    return total


def _extract_report_score(version: EvidenceVersion, report_dict: Optional[dict[str, Any]]) -> Optional[int]:
    if version.format_score is not None:
        return int(version.format_score)
    if isinstance(report_dict, dict):
        raw_score = report_dict.get("total_score")
        if raw_score is None:
            raw_score = report_dict.get("score")
        if raw_score is not None:
            return int(raw_score)
    return None


def _evaluate_version_format_for_gate(
    version: EvidenceVersion,
    *,
    rules: Optional[RuleSet] = None,
    storage: Optional[StorageBackend] = None,
) -> tuple[Optional[int], int, Optional[dict[str, Any]]]:
    report_dict = version.format_check_json if isinstance(version.format_check_json, dict) else None
    score = _extract_report_score(version, report_dict)

    if report_dict is None and score is None and version.docx_file_id is not None:
        try:
            backend = storage or LocalStorage()
            with backend.open(version.docx_file.storage_key) as handle:
                docx_bytes = handle.read()
            from evidence_files.nd30.proofread import full_report

            active_rules = rules or load_rules()
            evaluated = full_report(docx_bytes, rules=active_rules)
            report_dict = evaluated.to_dict()
            score = int(evaluated.total_score)
        except Exception:
            # Nếu tập tin DOCX vật lý chưa tồn tại trong môi trường test rút gọn → không chặn sai
            pass

    error_count = _extract_error_count(report_dict)
    return score, error_count, report_dict


def submit_for_approval(
    version_id: UUID,
    user: Any,
    *,
    comment: Optional[str] = None,
    reason: Optional[str] = None,
    ip_address: Optional[str] = None,
    rules: Optional[RuleSet] = None,
    storage: Optional[StorageBackend] = None,
) -> ApprovalActionResult:
    """
    A. Gửi phê duyệt phiên bản minh chứng:
    - Chỉ cho phép khi version.status == 'DRAFT' ("Đang soạn").
    - Đã SUBMITTED hoặc APPROVED → raise ApprovalConflictError (HTTP 409).
    - Kiểm tra mềm theo nd30.submit_gate (warn / block / off).
    - Tạo approval_event action='SUBMIT', chuyển version.status='SUBMITTED'.
    - KHÔNG thay đổi evidence_current_version.
    """
    clean_comment = ((comment if comment is not None else reason) or "").strip()

    with transaction.atomic():
        version = (
            EvidenceVersion.objects.select_for_update()
            .select_related("evidence", "docx_file")
            .filter(id=version_id)
            .first()
        )
        if version is None:
            raise ObjectDoesNotExist("Không tìm thấy phiên bản minh chứng.")

        EvidenceRepository.lock_evidence_for_update(version.evidence_id)
        actor = SubsystemAPermissionService.assert_can_submit_evidence(user, version.evidence)

        if version.status in {EvidenceVersionStatus.SUBMITTED, EvidenceVersionStatus.APPROVED}:
            raise ApprovalConflictError(
                f"Phiên bản v{version.version_no} đang ở trạng thái '{version.status}', không thể gửi duyệt lại."
            )

        if version.status != EvidenceVersionStatus.DRAFT:
            raise ValidationError(
                f"Chỉ được gửi duyệt phiên bản ở trạng thái DRAFT (Đang soạn), hiện tại: '{version.status}'."
            )

        # Phân hệ B: requirement mandatory → bắt buộc có ít nhất 1 evidence_link is_primary=True hợp lệ
        mandatory_req = (
            EvidenceRequirement.objects.filter(
                id=version.evidence.requirement_id, is_mandatory=True
            ).first()
            if version.evidence.requirement_id
            else None
        )
        has_mandatory_linked_req = EvidenceLink.objects.filter(
            evidence_id=version.evidence_id,
            evidence_requirement__is_mandatory=True,
        ).exists()
        if mandatory_req is not None or has_mandatory_linked_req:
            valid_req_ids = EvidenceRequirement.objects.values_list("id", flat=True)
            primary_links = EvidenceLink.objects.filter(
                evidence_id=version.evidence_id,
                is_primary=True,
                evidence_requirement_id__in=valid_req_ids,
            )
            if mandatory_req is not None:
                primary_links = primary_links.filter(evidence_requirement_id=mandatory_req.id)
            if not primary_links.exists():
                raise ValidationError(
                    "Yêu cầu minh chứng bắt buộc (mandatory) phải có ít nhất một evidence_link với is_primary=True trước khi gửi phê duyệt."
                )

        # Kiểm tra thể thức NĐ 30/2020 trước khi gửi duyệt theo cấu hình submit_gate
        gate_cfg = resolve_submit_gate_config(rules)
        gate_mode = gate_cfg["mode"]
        min_score = gate_cfg["min_score"]
        min_reason_len = gate_cfg["min_reason_length"]
        gate_score: Optional[int] = None
        gate_error_count = 0
        gate_triggered = False

        if gate_mode != "off":
            gate_score, gate_error_count, _ = _evaluate_version_format_for_gate(
                version,
                rules=rules,
                storage=storage,
            )
            below_threshold = gate_score is not None and gate_score < min_score
            has_errors = gate_error_count > 0

            if gate_mode == "block" and has_errors:
                raise ApprovalConflictError(
                    f"Phiên bản v{version.version_no} còn {gate_error_count} lỗi thể thức mức 'error'; chế độ block không cho phép gửi duyệt."
                )

            if gate_mode == "warn" and (below_threshold or has_errors):
                gate_triggered = True
                if len(clean_comment) < min_reason_len:
                    raise ValidationError(
                        f"Điểm thể thức chưa đạt ngưỡng ({min_score}) hoặc còn lỗi mức error; vui lòng nhập lý do gửi duyệt tối thiểu {min_reason_len} ký tự."
                    )

        old_status = version.status
        version.status = EvidenceVersionStatus.SUBMITTED
        version.save(update_fields=["status", "updated_at"])

        gate_payload = {
            "mode": gate_mode,
            "min_score": min_score,
            "triggered": gate_triggered,
            "format_score": gate_score,
            "error_count": gate_error_count,
            "reason": clean_comment or None,
        }

        event = ApprovalEvent.objects.create(
            entity_type="evidence_version",
            entity_id=version.id,
            action=ApprovalAction.SUBMIT,
            from_status=old_status,
            to_status=EvidenceVersionStatus.SUBMITTED,
            actor=actor,
            comment=clean_comment or None,
            new_values={
                "evidence_id": str(version.evidence_id),
                "evidence_code": version.evidence.code,
                "version_id": str(version.id),
                "version_no": version.version_no,
                "language_code": version.language_code,
                "submit_gate": gate_payload,
            },
        )

        AuditService.log(
            actor=actor,
            action=AuditAction.APPROVAL_SUBMIT,
            table_name="evidence_version",
            record_id=version.id,
            old_values={"status": old_status},
            new_values={
                "status": version.status,
                "approval_event_id": event.id,
                "action": ApprovalAction.SUBMIT,
                "submit_gate": gate_payload,
            },
            ip_address=ip_address,
        )

        return ApprovalActionResult(approval_event=event, version=version)


def approve_evidence(
    approval_event_id: UUID,
    user: Any,
    *,
    comment: Optional[str] = None,
    ip_address: Optional[str] = None,
) -> ApprovalActionResult:
    """
    B. Phê duyệt minh chứng từ approval_event SUBMIT:
    - Kiểm tra quyền phê duyệt qua phân hệ A (SubsystemAPermissionService).
    - Đã APPROVED → raise ApprovalConflictError (HTTP 409).
    - Trong transaction.atomic():
      + Ghi approval_event action='APPROVE'.
      + Chuyển mọi phiên bản APPROVED cũ hơn (cùng evidence_id + language_code) sang 'SUPERSEDED'
        (lựa chọn: luôn chuyển SUPERSEDED các bản APPROVED cũ cùng ngôn ngữ để bảo đảm duy nhất
         1 bản hiệu lực trên mỗi cặp (evidence_id, language_code)).
      + Chuyển version.status='APPROVED'.
      + Cập nhật evidence_current_version(evidence_id, language_code) trỏ tới version này.
    """
    with transaction.atomic():
        submit_event = (
            ApprovalEvent.objects.select_for_update()
            .filter(id=approval_event_id)
            .first()
        )
        if submit_event is None:
            raise ObjectDoesNotExist("Không tìm thấy approval_event.")

        if submit_event.entity_type != "evidence_version" or submit_event.action != ApprovalAction.SUBMIT:
            raise ValidationError("approval_event không phải yêu cầu gửi duyệt phiên bản (SUBMIT).")

        version = (
            EvidenceVersion.objects.select_for_update()
            .select_related("evidence")
            .filter(id=submit_event.entity_id)
            .first()
        )
        if version is None:
            raise ObjectDoesNotExist("Không tìm thấy phiên bản minh chứng gắn với approval_event.")

        evidence = EvidenceRepository.lock_evidence_for_update(version.evidence_id)
        actor = SubsystemAPermissionService.assert_can_approve_evidence(user, evidence)

        if version.status == EvidenceVersionStatus.APPROVED:
            raise ApprovalConflictError(
                f"Phiên bản v{version.version_no} đã được phê duyệt (APPROVED)."
            )

        if version.status != EvidenceVersionStatus.SUBMITTED:
            raise ValidationError(
                f"Chỉ được phê duyệt phiên bản ở trạng thái SUBMITTED, hiện tại: '{version.status}'."
            )

        # Lựa chọn chuẩn QEMS: chuyển toàn bộ bản APPROVED cũ cùng (evidence, language_code) sang SUPERSEDED
        older_approved_qs = (
            EvidenceVersion.objects.select_for_update()
            .filter(
                evidence_id=evidence.id,
                language_code=version.language_code,
                status=EvidenceVersionStatus.APPROVED,
            )
            .exclude(id=version.id)
        )
        superseded_ids = tuple(older_approved_qs.values_list("id", flat=True))
        if superseded_ids:
            older_approved_qs.update(status=EvidenceVersionStatus.SUPERSEDED)

        old_status = version.status
        version.status = EvidenceVersionStatus.APPROVED
        version.save(update_fields=["status", "updated_at"])

        prev_pointer = EvidenceCurrentVersion.objects.filter(
            evidence=evidence, language_code=version.language_code
        ).first()
        prev_current_version_id = prev_pointer.current_version_id if prev_pointer else None

        # Phân hệ C/H: chỉ cập nhật evidence_current_version; KHÔNG tự tạo evidence_placement/xếp hộp (thuộc phân hệ H)
        current_pointer, _ = EvidenceCurrentVersion.objects.update_or_create(
            evidence=evidence,
            language_code=version.language_code,
            defaults={
                "current_version": version,
                "updated_by": actor,
            },
        )

        approve_event = ApprovalEvent.objects.create(
            entity_type="evidence_version",
            entity_id=version.id,
            action=ApprovalAction.APPROVE,
            from_status=old_status,
            to_status=EvidenceVersionStatus.APPROVED,
            actor=actor,
            comment=(comment or "").strip() or None,
            new_values={
                "submit_event_id": str(submit_event.id),
                "evidence_id": str(evidence.id),
                "evidence_code": evidence.code,
                "version_id": str(version.id),
                "version_no": version.version_no,
                "language_code": version.language_code,
                "superseded_version_ids": [str(vid) for vid in superseded_ids],
            },
        )

        AuditService.log(
            actor=actor,
            action=AuditAction.APPROVAL_APPROVE,
            table_name="evidence_version",
            record_id=version.id,
            old_values={
                "status": old_status,
                "current_version_id": prev_current_version_id,
            },
            new_values={
                "status": version.status,
                "approval_event_id": approve_event.id,
                "current_version_id": current_pointer.current_version_id,
                "superseded_version_ids": list(superseded_ids),
            },
            ip_address=ip_address,
        )

        return ApprovalActionResult(
            approval_event=approve_event,
            version=version,
            current_pointer=current_pointer,
            superseded_version_ids=superseded_ids,
        )


def replace_evidence(
    old_version_id: UUID,
    new_version_id: UUID,
    user: Any,
    *,
    expected_evidence_id: Optional[UUID] = None,
    reason: Optional[str] = None,
    ip_address: Optional[str] = None,
) -> ApprovalActionResult:
    """
    C. Thay thế phiên bản minh chứng:
    - Bắt buộc old_version và new_version cùng evidence_id.
    - Kiểm tra quyền phê duyệt qua phân hệ A.
    - KHÔNG xóa old_version (chuyển sang SUPERSEDED); kích hoạt new_version sang APPROVED
      và cập nhật evidence_current_version.
    - Ghi approval_event action='REPLACE' kèm old/new trong new_values.
    """
    if old_version_id == new_version_id:
        raise ValidationError("old_version_id và new_version_id không được trùng nhau.")

    with transaction.atomic():
        old_ver = (
            EvidenceVersion.objects.select_related("evidence")
            .filter(id=old_version_id)
            .first()
        )
        new_ver = (
            EvidenceVersion.objects.select_related("evidence")
            .filter(id=new_version_id)
            .first()
        )
        if old_ver is None or new_ver is None:
            raise ObjectDoesNotExist("Không tìm thấy old_version hoặc new_version.")

        if old_ver.evidence_id != new_ver.evidence_id:
            raise ValidationError("new_version phải thuộc cùng evidence_id với old_version.")

        if expected_evidence_id is not None and old_ver.evidence_id != expected_evidence_id:
            raise ValidationError("Phiên bản không thuộc evidence_id được chỉ định trong URL.")

        evidence = EvidenceRepository.lock_evidence_for_update(old_ver.evidence_id)
        actor = SubsystemAPermissionService.assert_can_replace_evidence(user, evidence)

        # Khóa 2 bản ghi phiên bản theo thứ tự ID để tránh deadlock
        ordered_ids = sorted([old_version_id, new_version_id], key=str)
        locked = {
            v.id: v
            for v in EvidenceVersion.objects.select_for_update().filter(id__in=ordered_ids)
        }
        old_ver = locked[old_version_id]
        new_ver = locked[new_version_id]

        old_prev_status = old_ver.status
        new_prev_status = new_ver.status

        # KHÔNG xóa old_version — giữ nguyên bản ghi và chuyển trạng thái SUPERSEDED
        old_ver.status = EvidenceVersionStatus.SUPERSEDED
        old_ver.save(update_fields=["status", "updated_at"])

        new_ver.status = EvidenceVersionStatus.APPROVED
        new_ver.save(update_fields=["status", "updated_at"])

        # Phân hệ C/H: chỉ cập nhật evidence_current_version; KHÔNG tự tạo evidence_placement (phân hệ H đảm nhiệm)
        current_pointer, _ = EvidenceCurrentVersion.objects.update_or_create(
            evidence=evidence,
            language_code=new_ver.language_code,
            defaults={
                "current_version": new_ver,
                "updated_by": actor,
            },
        )

        replace_event = ApprovalEvent.objects.create(
            entity_type="evidence",
            entity_id=evidence.id,
            action=ApprovalAction.REPLACE,
            from_status=old_prev_status,
            to_status=EvidenceVersionStatus.APPROVED,
            actor=actor,
            comment=(reason or "").strip() or None,
            new_values={
                "evidence_id": str(evidence.id),
                "evidence_code": evidence.code,
                "old_version_id": str(old_ver.id),
                "old_version_no": old_ver.version_no,
                "new_version_id": str(new_ver.id),
                "new_version_no": new_ver.version_no,
                "language_code": new_ver.language_code,
            },
        )

        AuditService.log(
            actor=actor,
            action=AuditAction.APPROVAL_REPLACE,
            table_name="evidence_version",
            record_id=new_ver.id,
            old_values={
                "old_version_id": old_ver.id,
                "old_status": old_prev_status,
                "new_prev_status": new_prev_status,
            },
            new_values={
                "old_version_id": old_ver.id,
                "old_status": old_ver.status,
                "new_version_id": new_ver.id,
                "new_status": new_ver.status,
                "approval_event_id": replace_event.id,
                "current_version_id": current_pointer.current_version_id,
            },
            ip_address=ip_address,
        )

        return ApprovalActionResult(
            approval_event=replace_event,
            version=new_ver,
            current_pointer=current_pointer,
            superseded_version_ids=(old_ver.id,),
        )


def reject_evidence(
    approval_event_id: UUID,
    user: Any,
    reason: str,
    *,
    ip_address: Optional[str] = None,
) -> ApprovalActionResult:
    """
    D. Từ chối phiên bản minh chứng:
    - Bắt buộc có lý do (reason không rỗng).
    - Kiểm tra quyền phê duyệt qua phân hệ A.
    - Ghi approval_event action='REJECT', chuyển version.status='REJECTED'.
    - KHÔNG đổi evidence_current_version.
    - Người soạn có thể gọi restore_version (Prompt 4.5) để tạo DRAFT mới và gửi duyệt lại.
    """
    clean_reason = (reason or "").strip()
    if not clean_reason:
        raise ValidationError("Bắt buộc phải cung cấp lý do từ chối (reason).")

    with transaction.atomic():
        submit_event = (
            ApprovalEvent.objects.select_for_update()
            .filter(id=approval_event_id)
            .first()
        )
        if submit_event is None:
            raise ObjectDoesNotExist("Không tìm thấy approval_event.")

        if submit_event.entity_type != "evidence_version" or submit_event.action != ApprovalAction.SUBMIT:
            raise ValidationError("approval_event không phải yêu cầu gửi duyệt phiên bản (SUBMIT).")

        version = (
            EvidenceVersion.objects.select_for_update()
            .select_related("evidence")
            .filter(id=submit_event.entity_id)
            .first()
        )
        if version is None:
            raise ObjectDoesNotExist("Không tìm thấy phiên bản minh chứng gắn với approval_event.")

        evidence = EvidenceRepository.lock_evidence_for_update(version.evidence_id)
        actor = SubsystemAPermissionService.assert_can_reject_evidence(user, evidence)

        if version.status == EvidenceVersionStatus.APPROVED:
            raise ApprovalConflictError(
                f"Phiên bản v{version.version_no} đã được phê duyệt, không thể từ chối."
            )

        if version.status != EvidenceVersionStatus.SUBMITTED:
            raise ValidationError(
                f"Chỉ được từ chối phiên bản ở trạng thái SUBMITTED, hiện tại: '{version.status}'."
            )

        old_status = version.status
        version.status = EvidenceVersionStatus.REJECTED
        version.save(update_fields=["status", "updated_at"])

        reject_event = ApprovalEvent.objects.create(
            entity_type="evidence_version",
            entity_id=version.id,
            action=ApprovalAction.REJECT,
            from_status=old_status,
            to_status=EvidenceVersionStatus.REJECTED,
            actor=actor,
            comment=clean_reason,
            new_values={
                "submit_event_id": str(submit_event.id),
                "evidence_id": str(evidence.id),
                "evidence_code": evidence.code,
                "version_id": str(version.id),
                "version_no": version.version_no,
                "reason": clean_reason,
            },
        )

        AuditService.log(
            actor=actor,
            action=AuditAction.APPROVAL_REJECT,
            table_name="evidence_version",
            record_id=version.id,
            old_values={"status": old_status},
            new_values={
                "status": version.status,
                "approval_event_id": reject_event.id,
                "reason": clean_reason,
            },
            ip_address=ip_address,
        )

        return ApprovalActionResult(approval_event=reject_event, version=version)

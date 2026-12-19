from datetime import datetime, timedelta
import hashlib
from typing import Any, Optional
from uuid import UUID

from django.core.exceptions import ObjectDoesNotExist, PermissionDenied, ValidationError
from django.db import connection, transaction
from django.db.models.functions import Coalesce
from django.utils import timezone

from evidence_files.constants import AuditAction, DocEditSessionStatus
from evidence_files.models import DocEditSession, EvidenceVersion
from evidence_files.repositories.evidence_repo import EvidenceRepository
from evidence_files.services.audit_service import AuditService
from evidence_files.services.auth_client import SubsystemAPermissionService

SESSION_TTL_MINUTES = 15


class EditSessionConflictError(Exception):
    """Phát sinh khi phiên bản đang có phiên OPENED còn hạn của người dùng khác (HTTP 409)."""

    def __init__(
        self,
        *,
        holder_name: str,
        holder_id: UUID,
        session_id: UUID,
    ) -> None:
        self.holder_name = holder_name
        self.holder_id = holder_id
        self.session_id = session_id
        self.detail = f"Đang được {holder_name} chỉnh sửa"
        super().__init__(self.detail)


def compute_document_key(version: EvidenceVersion) -> str:
    """
    document.key = sha256(f"{version.id}:{version.file_sha256}")[:32].
    Cấm dùng uuid4 hoặc request.id.
    """
    file_hash = version.file_sha256 or (
        version.docx_file.sha256_hash if version.docx_file_id else ""
    )
    raw = f"{version.id}:{file_hash}".encode("utf-8")
    return hashlib.sha256(raw).hexdigest()[:32]


def is_session_stale(
    session: DocEditSession,
    now: Optional[datetime] = None,
    ttl_minutes: int = SESSION_TTL_MINUTES,
) -> bool:
    current = now or timezone.now()
    last_activity = session.last_seen_at or session.started_at
    return (current - last_activity) > timedelta(minutes=ttl_minutes)


def open_session(
    version_id: UUID,
    user: Any,
    *,
    callback_url: Optional[str] = None,
    ip_address: Optional[str] = None,
    ttl_minutes: int = SESSION_TTL_MINUTES,
) -> DocEditSession:
    """
    Mở hoặc gia hạn phiên biên tập OPENED cho evidence_version:
    - Nếu có session OPENED của user khác còn hạn (heartbeat ≤ 15 phút) → 409 kèm tên người đang mở.
    - Nếu session OPENED của user khác đã quá hạn → đánh dấu ABORTED + audit EXPIRE, không chặn user mới.
    - Ghi audit_log OPEN_EDIT_SESSION khi tạo phiên mới.
    """
    now = timezone.now()
    with transaction.atomic():
        with connection.cursor() as cursor:
            cursor.execute("SELECT pg_advisory_xact_lock(hashtext(%s))", [f"oo_open:{version_id}"])

        version = EvidenceRepository.get_version_for_update(version_id)
        actor = SubsystemAPermissionService.assert_can_edit_evidence(user, version.evidence)

        if version.language_code != "vi":
            raise ValidationError(
                f"Chỉ hỗ trợ biên tập OnlyOffice cho phiên bản tiếng Việt (language_code='vi'), hiện tại: '{version.language_code}'."
            )

        primary_file = version.docx_file or version.pdf_file
        if primary_file is None:
            raise ValidationError("Phiên bản minh chứng chưa có tập tin nguồn để mở biên tập.")

        doc_key = compute_document_key(version)

        if DocEditSession.objects.select_for_update().filter(
            document_key=doc_key,
            status=DocEditSessionStatus.SAVED,
        ).exists():
            raise ValidationError(
                "Phiên bản này đã có phiên biên tập được lưu (SAVED). Vui lòng mở phiên bản mới nhất."
            )

        opened_sessions = list(
            DocEditSession.objects.select_for_update()
            .select_related("editor")
            .filter(version=version, status=DocEditSessionStatus.OPENED)
        )

        same_user_session: Optional[DocEditSession] = None
        for existing in opened_sessions:
            if is_session_stale(existing, now=now, ttl_minutes=ttl_minutes):
                old_values = {
                    "status": existing.status,
                    "last_seen_at": existing.last_seen_at,
                    "ended_at": existing.ended_at,
                }
                existing.status = DocEditSessionStatus.ABORTED
                existing.ended_at = now
                existing.save(update_fields=["status", "ended_at"])
                AuditService.log(
                    actor=actor,
                    action=AuditAction.EXPIRE_EDIT_SESSION,
                    table_name="doc_edit_session",
                    record_id=existing.id,
                    old_values=old_values,
                    new_values={
                        "status": existing.status,
                        "ended_at": existing.ended_at,
                        "reason": "stale_session_auto_expired_on_open",
                    },
                    ip_address=ip_address,
                )
                continue

            if existing.editor_id != actor.id:
                raise EditSessionConflictError(
                    holder_name=existing.editor.full_name,
                    holder_id=existing.editor_id,
                    session_id=existing.id,
                )

            same_user_session = existing

        if same_user_session is not None:
            same_user_session.last_seen_at = now
            update_fields = ["last_seen_at"]
            if callback_url and same_user_session.callback_url != callback_url:
                same_user_session.callback_url = callback_url
                update_fields.append("callback_url")
            same_user_session.save(update_fields=update_fields)
            return same_user_session

        session = DocEditSession.objects.create(
            version=version,
            document_key=doc_key,
            editor=actor,
            status=DocEditSessionStatus.OPENED,
            callback_url=callback_url,
            last_seen_at=now,
        )
        AuditService.log(
            actor=actor,
            action=AuditAction.OPEN_EDIT_SESSION,
            table_name="doc_edit_session",
            record_id=session.id,
            old_values=None,
            new_values={
                "version_id": version.id,
                "document_key": doc_key,
                "status": session.status,
                "started_at": session.started_at,
                "last_seen_at": session.last_seen_at,
            },
            ip_address=ip_address,
        )
        return session


def heartbeat(
    session_id: UUID,
    user: Any,
    *,
    ip_address: Optional[str] = None,
    ttl_minutes: int = SESSION_TTL_MINUTES,
) -> DocEditSession:
    """Cập nhật last_seen_at cho phiên OPENED đang thuộc về người dùng."""
    now = timezone.now()
    with transaction.atomic():
        try:
            session = (
                DocEditSession.objects.select_for_update()
                .select_related("editor")
                .get(id=session_id)
            )
        except DocEditSession.DoesNotExist as exc:
            raise ObjectDoesNotExist("Không tìm thấy doc_edit_session.") from exc

        actor = SubsystemAPermissionService.resolve_profile(user)
        if session.editor_id != actor.id:
            raise PermissionDenied("Bạn không phải người đang giữ phiên biên tập này.")

        if session.status != DocEditSessionStatus.OPENED:
            raise ValidationError(
                f"Không thể gửi heartbeat cho phiên đang ở trạng thái '{session.status}'."
            )

        if is_session_stale(session, now=now, ttl_minutes=ttl_minutes):
            old_values = {"status": session.status, "last_seen_at": session.last_seen_at}
            session.status = DocEditSessionStatus.ABORTED
            session.ended_at = now
            session.save(update_fields=["status", "ended_at"])
            AuditService.log(
                actor=actor,
                action=AuditAction.EXPIRE_EDIT_SESSION,
                table_name="doc_edit_session",
                record_id=session.id,
                old_values=old_values,
                new_values={
                    "status": session.status,
                    "ended_at": session.ended_at,
                    "reason": "heartbeat_after_ttl",
                },
                ip_address=ip_address,
            )
            raise ValidationError("Phiên biên tập đã hết hạn do quá thời gian chờ heartbeat.")

        session.last_seen_at = now
        session.save(update_fields=["last_seen_at"])
        return session


def abort_session(
    session_id: UUID,
    user: Any,
    *,
    reason: str = "user_abort",
    ip_address: Optional[str] = None,
) -> DocEditSession:
    """Đóng tab/hủy phiên biên tập → status='ABORTED' và ghi audit_log."""
    now = timezone.now()
    with transaction.atomic():
        try:
            session = (
                DocEditSession.objects.select_for_update()
                .select_related("editor")
                .get(id=session_id)
            )
        except DocEditSession.DoesNotExist as exc:
            raise ObjectDoesNotExist("Không tìm thấy doc_edit_session.") from exc

        actor = SubsystemAPermissionService.resolve_profile(user)
        if session.editor_id != actor.id:
            SubsystemAPermissionService.assert_can_abort_other_session(user)

        if session.status == DocEditSessionStatus.SAVED:
            raise ValidationError("Không thể hủy phiên biên tập đã được lưu (SAVED).")

        if session.status == DocEditSessionStatus.ABORTED:
            return session

        old_values = {
            "status": session.status,
            "last_seen_at": session.last_seen_at,
            "ended_at": session.ended_at,
        }
        session.status = DocEditSessionStatus.ABORTED
        session.ended_at = now
        session.save(update_fields=["status", "ended_at"])

        AuditService.log(
            actor=actor,
            action=AuditAction.ABORT_EDIT_SESSION,
            table_name="doc_edit_session",
            record_id=session.id,
            old_values=old_values,
            new_values={
                "status": session.status,
                "ended_at": session.ended_at,
                "reason": reason,
            },
            ip_address=ip_address,
        )
        return session


def abort_session_from_callback(
    *,
    version_id: UUID,
    document_key: str,
    ip_address: Optional[str] = None,
) -> Optional[DocEditSession]:
    """
    Xử lý callback OnlyOffice status=4 (đóng không có thay đổi):
    Chuyển session OPENED sang ABORTED, ghi audit_log, tuyệt đối KHÔNG tạo evidence_version.
    """
    now = timezone.now()
    with transaction.atomic():
        with connection.cursor() as cursor:
            cursor.execute(
                "SELECT pg_advisory_xact_lock(hashtext(%s))",
                [f"oo_cb:{version_id}:{document_key}"],
            )

        base_version = EvidenceRepository.get_version_for_update(version_id)
        expected_key = compute_document_key(base_version)
        if document_key and document_key != expected_key:
            raise ValidationError("document.key không khớp với evidence_version.")

        session = (
            DocEditSession.objects.select_for_update()
            .filter(
                version_id=version_id,
                document_key=expected_key,
                status=DocEditSessionStatus.OPENED,
            )
            .first()
        )
        if session is None:
            return None

        old_values = {
            "status": session.status,
            "last_seen_at": session.last_seen_at,
            "ended_at": session.ended_at,
        }
        session.status = DocEditSessionStatus.ABORTED
        session.ended_at = now
        session.save(update_fields=["status", "ended_at"])

        AuditService.log(
            actor=session.editor,
            action=AuditAction.ABORT_EDIT_SESSION,
            table_name="doc_edit_session",
            record_id=session.id,
            old_values=old_values,
            new_values={
                "status": session.status,
                "ended_at": session.ended_at,
                "reason": "onlyoffice_callback_status_4_no_changes",
                "document_key": expected_key,
            },
            ip_address=ip_address,
        )
        return session


def expire_stale_sessions(
    *,
    ttl_minutes: int = SESSION_TTL_MINUTES,
    now: Optional[datetime] = None,
) -> int:
    """
    Chuyển mọi session OPENED quá hạn (heartbeat/started_at > ttl_minutes) sang ABORTED.
    Chỉ UPDATE, không xóa bản ghi; ghi audit_log EXPIRE_EDIT_SESSION cho từng phiên.
    """
    current = now or timezone.now()
    cutoff = current - timedelta(minutes=ttl_minutes)
    expired_count = 0

    with transaction.atomic():
        stale_qs = (
            DocEditSession.objects.select_for_update(skip_locked=True)
            .annotate(effective_last_seen=Coalesce("last_seen_at", "started_at"))
            .filter(
                status=DocEditSessionStatus.OPENED,
                effective_last_seen__lt=cutoff,
            )
        )
        for session in stale_qs:
            old_values = {
                "status": session.status,
                "last_seen_at": session.last_seen_at,
                "started_at": session.started_at,
                "ended_at": session.ended_at,
            }
            session.status = DocEditSessionStatus.ABORTED
            session.ended_at = current
            session.save(update_fields=["status", "ended_at"])

            AuditService.log(
                actor=None,
                action=AuditAction.EXPIRE_EDIT_SESSION,
                table_name="doc_edit_session",
                record_id=session.id,
                old_values=old_values,
                new_values={
                    "status": session.status,
                    "ended_at": session.ended_at,
                    "ttl_minutes": ttl_minutes,
                    "reason": "expire_stale_sessions_command",
                },
            )
            expired_count += 1

    return expired_count

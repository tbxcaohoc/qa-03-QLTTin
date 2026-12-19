from concurrent.futures import Future, ThreadPoolExecutor
from dataclasses import dataclass
import logging
import shutil
import threading
from typing import Any, Optional
from uuid import UUID

from django.conf import settings
from django.core.exceptions import ObjectDoesNotExist, ValidationError
from django.db import close_old_connections, transaction

from evidence_files.constants import (
    AuditAction,
    EvidenceVersionSource,
    EvidenceVersionStatus,
)
from evidence_files.models import EvidenceVersion, StoredFile
from evidence_files.nd30.checker import CheckReport, autofix_docx, check_docx
from evidence_files.nd30.loader import RuleSet, load_rules
from evidence_files.repositories.evidence_repo import EvidenceRepository
from evidence_files.services.audit_service import AuditService
from evidence_files.services.auth_client import SubsystemAPermissionService
from evidence_files.services.render_service import render_pdf
from evidence_files.services.storage import LocalStorage, StorageBackend

DOCX_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
PDF_MIME = "application/pdf"
DEFAULT_BUCKET = "evidence_local"

logger = logging.getLogger(__name__)
_FORMAT_CHECK_EXECUTOR = ThreadPoolExecutor(max_workers=2, thread_name_prefix="nd30-check")
_PENDING_LOCK = threading.Lock()
_PENDING_FUTURES: set[Future[Any]] = set()


try:
    from celery import shared_task  # type: ignore[import-untyped]
except Exception:  # pragma: no cover - optional dependency
    shared_task = None


def _execute_background_format_check(
    version_id: UUID,
    *,
    doc_type: Optional[str] = None,
    storage: Optional[StorageBackend] = None,
) -> Optional[dict[str, Any]]:
    try:
        report = run_check(version_id=version_id, user=None, doc_type=doc_type, storage=storage)
        return report.to_dict()
    except Exception as exc:
        logger.warning(
            "ND30 background format check failed for version_id=%s (%s)",
            version_id,
            exc.__class__.__name__,
        )
        return None
    finally:
        close_old_connections()


if shared_task is not None:
    @shared_task(name="evidence_files.nd30.run_version_format_check")
    def run_version_format_check_task(version_id_str: str, doc_type: Optional[str] = None) -> Optional[dict[str, Any]]:
        return _execute_background_format_check(UUID(version_id_str), doc_type=doc_type)
else:
    run_version_format_check_task = None


def enqueue_version_format_check(
    version_id: UUID,
    *,
    doc_type: Optional[str] = None,
    storage: Optional[StorageBackend] = None,
) -> Future[Any] | Any:
    """
    Đưa việc kiểm tra thể thức vào hàng đợi nền:
    - Nếu Celery được cấu hình rõ ràng (ND30_USE_CELERY=True) thì gửi task Celery.
    - Ngược lại dùng ThreadPoolExecutor giới hạn luồng (max_workers=2).
    Lỗi khi soát thể thức được bắt an toàn để không làm hỏng phiên bản vừa lưu.
    """
    use_celery = bool(getattr(settings, "ND30_USE_CELERY", False)) and run_version_format_check_task is not None
    if use_celery:
        return run_version_format_check_task.delay(str(version_id), doc_type=doc_type)

    future = _FORMAT_CHECK_EXECUTOR.submit(
        _execute_background_format_check,
        version_id,
        doc_type=doc_type,
        storage=storage,
    )
    with _PENDING_LOCK:
        _PENDING_FUTURES.add(future)

    def _cleanup(done: Future[Any]) -> None:
        with _PENDING_LOCK:
            _PENDING_FUTURES.discard(done)

    future.add_done_callback(_cleanup)
    return future


def wait_for_pending_checks(timeout: float = 5.0) -> None:
    """Chờ các tác vụ soát thể thức nền hiện có hoàn tất (phục vụ kiểm thử đồng bộ)."""
    with _PENDING_LOCK:
        snapshot = list(_PENDING_FUTURES)
    for future in snapshot:
        try:
            future.result(timeout=timeout)
        except Exception:
            pass


@dataclass(frozen=True)
class AutoFixServiceResult:
    source_version: EvidenceVersion
    new_version: EvidenceVersion
    before_report: CheckReport
    after_report: CheckReport
    fixed_ids: tuple[str, ...]
    skipped_ids: tuple[str, ...]


def run_check(
    version_id: UUID,
    user: Any = None,
    *,
    doc_type: Optional[str] = None,
    rules: Optional[RuleSet] = None,
    storage: Optional[StorageBackend] = None,
    ip_address: Optional[str] = None,
) -> CheckReport:
    """
    Đọc DOCX của phiên bản từ StorageBackend, chạy check_docx(), lưu kết quả vào
    format_check_json và format_score trên evidence_version, đồng thời ghi audit_log 'FORMAT_CHECK'.
    """
    version = (
        EvidenceVersion.objects.select_related("evidence", "docx_file", "created_by")
        .filter(id=version_id)
        .first()
    )
    if version is None:
        raise ObjectDoesNotExist("Không tìm thấy phiên bản minh chứng.")

    actor = (
        SubsystemAPermissionService.assert_can_view_evidence(user, version.evidence)
        if user is not None
        else version.created_by
    )

    if version.docx_file is None:
        raise ValidationError(
            "Phiên bản minh chứng không có tập tin DOCX để kiểm tra thể thức NĐ 30/2020."
        )

    backend = storage or LocalStorage()
    with backend.open(version.docx_file.storage_key) as handle:
        docx_bytes = handle.read()

    active_rules = rules or load_rules()
    report = check_docx(docx_bytes, doc_type=doc_type, rules=active_rules)

    with transaction.atomic():
        locked = (
            EvidenceVersion.objects.select_for_update()
            .filter(id=version.id)
            .first()
        )
        if locked is None:
            raise ObjectDoesNotExist("Không tìm thấy phiên bản minh chứng.")

        prev_score = locked.format_score
        locked.format_check_json = report.to_dict()
        locked.format_score = report.score
        locked.save(update_fields=["format_check_json", "format_score", "updated_at"])

        AuditService.log(
            actor=actor,
            action=AuditAction.FORMAT_CHECK,
            table_name="evidence_version",
            record_id=locked.id,
            old_values={"format_score": prev_score},
            new_values={
                "rule_set_version": report.rule_set_version,
                "detected_doc_type": report.detected_doc_type,
                "score": report.score,
                "grade": report.grade,
                "counts": dict(report.counts),
            },
            ip_address=ip_address,
        )

    return report


def apply_autofix(
    version_id: UUID,
    user: Any,
    *,
    doc_type: Optional[str] = None,
    rules: Optional[RuleSet] = None,
    storage: Optional[StorageBackend] = None,
    convert_pdf: bool = True,
    ip_address: Optional[str] = None,
) -> AutoFixServiceResult:
    """
    Tự sửa các lỗi thể thức an toàn của phiên bản nguồn:
    - KHÔNG sửa tập tin gốc và KHÔNG ghi đè phiên bản gốc.
    - Tạo evidence_version MỚI (source='AUTOFIX', status='DRAFT').
    - KHÔNG thay đổi evidence_current_version.
    - Chạy lại check_docx() và trả về hai báo cáo trước/sau.
    """
    backend = storage or LocalStorage()
    active_rules = rules or load_rules()
    saved_keys: list[str] = []

    try:
        with transaction.atomic():
            source_version = (
                EvidenceVersion.objects.select_related(
                    "evidence", "docx_file", "pdf_file", "template", "created_by"
                )
                .filter(id=version_id)
                .first()
            )
            if source_version is None:
                raise ObjectDoesNotExist("Không tìm thấy phiên bản minh chứng nguồn.")

            evidence = EvidenceRepository.lock_evidence_for_update(source_version.evidence_id)
            actor = SubsystemAPermissionService.assert_can_edit_evidence(user, evidence)

            if source_version.docx_file is None:
                raise ValidationError(
                    "Phiên bản nguồn không có tập tin DOCX để tự động sửa thể thức."
                )

            with backend.open(source_version.docx_file.storage_key) as handle:
                original_docx_bytes = handle.read()

            before_report = check_docx(
                original_docx_bytes, doc_type=doc_type, rules=active_rules
            )
            fixed_docx_bytes, fixed_ids, skipped_ids = autofix_docx(
                original_docx_bytes, before_report.issues, rules=active_rules
            )
            after_report = check_docx(
                fixed_docx_bytes,
                doc_type=doc_type or before_report.detected_doc_type,
                rules=active_rules,
            )

            next_version_no = EvidenceRepository.get_next_version_no(evidence.id)
            base_name = f"{evidence.code}_v{next_version_no}"

            docx_saved = backend.save(fixed_docx_bytes, "docx")
            saved_keys.append(docx_saved.storage_key)
            new_docx = StoredFile.objects.create(
                bucket=DEFAULT_BUCKET,
                storage_key=docx_saved.storage_key,
                original_filename=f"{base_name}.docx",
                mime_type=DOCX_MIME,
                size_bytes=docx_saved.size_bytes,
                sha256_hash=docx_saved.sha256_hash,
                uploaded_by=actor,
            )

            new_pdf: Optional[StoredFile] = None
            has_lo = bool(shutil.which("libreoffice") or shutil.which("soffice"))
            if convert_pdf and has_lo:
                pdf_bytes = render_pdf(fixed_docx_bytes, rules=active_rules)
                pdf_saved = backend.save(pdf_bytes, "pdf")
                saved_keys.append(pdf_saved.storage_key)
                new_pdf = StoredFile.objects.create(
                    bucket=DEFAULT_BUCKET,
                    storage_key=pdf_saved.storage_key,
                    original_filename=f"{base_name}.pdf",
                    mime_type=PDF_MIME,
                    size_bytes=pdf_saved.size_bytes,
                    sha256_hash=pdf_saved.sha256_hash,
                    uploaded_by=actor,
                )

            new_version = EvidenceVersion.objects.create(
                evidence=evidence,
                version_no=next_version_no,
                language_code=source_version.language_code,
                template=source_version.template,
                docx_file=new_docx,
                pdf_file=new_pdf,
                status=EvidenceVersionStatus.DRAFT,
                file_sha256=new_docx.sha256_hash,
                source=EvidenceVersionSource.AUTOFIX,
                change_note=(
                    f"Tự sửa thể thức NĐ30 từ phiên bản v{source_version.version_no} "
                    f"({len(fixed_ids)} nhóm lỗi đã sửa)"
                ),
                format_check_json=after_report.to_dict(),
                format_score=after_report.score,
                created_by=actor,
            )

            AuditService.log(
                actor=actor,
                action=AuditAction.AUTOFIX_FORMAT,
                table_name="evidence_version",
                record_id=new_version.id,
                old_values={
                    "source_version_id": source_version.id,
                    "source_version_no": source_version.version_no,
                    "score_before": before_report.score,
                },
                new_values={
                    "new_version_id": new_version.id,
                    "new_version_no": new_version.version_no,
                    "source": new_version.source,
                    "status": new_version.status,
                    "score_after": after_report.score,
                    "fixed_ids": fixed_ids,
                    "skipped_ids": skipped_ids,
                },
                ip_address=ip_address,
            )

            return AutoFixServiceResult(
                source_version=source_version,
                new_version=new_version,
                before_report=before_report,
                after_report=after_report,
                fixed_ids=tuple(fixed_ids),
                skipped_ids=tuple(skipped_ids),
            )
    except Exception:
        for key in saved_keys:
            try:
                backend.delete(key)
            except Exception:
                pass
        raise

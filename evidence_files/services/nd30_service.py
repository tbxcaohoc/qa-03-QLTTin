from __future__ import annotations

from collections import deque
from dataclasses import asdict, dataclass
from datetime import date
import shutil
import threading
import time
from typing import Any, Mapping, Optional
from uuid import UUID

from django.core.exceptions import ObjectDoesNotExist, PermissionDenied
from django.db import transaction

from evidence_files.constants import (
    AuditAction,
    EvidenceVersionSource,
    EvidenceVersionStatus,
    MAX_UPLOAD_SIZE_BYTES,
    PermissionCode,
)
from evidence_files.models import (
    Evidence,
    EvidenceDraft,
    EvidenceVersion,
    StoredFile,
)
from evidence_files.nd30.builder import Block, DraftData
from evidence_files.nd30.checker import autofix_docx
from evidence_files.nd30.importer import (
    ImportFileTooLargeError,
    ImportResult,
    Nd30ImportError,
    import_document_bytes,
)
from evidence_files.nd30.loader import RuleSet, RuleSetError, load_rules
from evidence_files.nd30.proofread import FullReport, autofix_text, full_report
from evidence_files.repositories.evidence_repo import EvidenceRepository
from evidence_files.services.audit_service import AuditService
from evidence_files.services.auth_client import SubsystemAPermissionService
from evidence_files.services.render_service import PdfConversionError, render_docx, render_pdf
from evidence_files.services.storage import LocalStorage, StorageBackend

DOCX_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
PDF_MIME = "application/pdf"
DEFAULT_BUCKET = "evidence_local"

PREVIEW_MAX_BLOCKS = 200
PREVIEW_RATE_LIMIT_COUNT = 10
PREVIEW_RATE_LIMIT_WINDOW_SECONDS = 60


class Nd30ServiceError(Exception):
    """Lỗi nghiệp vụ tầng dịch vụ NĐ 30/2020 với định dạng chuẩn {code, message_vi, details}."""

    def __init__(
        self,
        *,
        code: str,
        message_vi: str,
        http_status: int,
        details: Optional[dict[str, Any]] = None,
    ) -> None:
        super().__init__(message_vi)
        self.code = code
        self.message_vi = message_vi
        self.http_status = http_status
        self.details = details or {}


class _PreviewRateLimiter:
    """Giới hạn 10 lượt preview/phút/người dùng theo cửa sổ trượt thread-safe."""

    def __init__(self, max_requests: int = PREVIEW_RATE_LIMIT_COUNT, window_seconds: int = PREVIEW_RATE_LIMIT_WINDOW_SECONDS) -> None:
        self.max_requests = max_requests
        self.window_seconds = window_seconds
        self._lock = threading.Lock()
        self._hits: dict[str, deque[float]] = {}

    def check_and_record(self, actor_key: str) -> None:
        now = time.time()
        cutoff = now - self.window_seconds
        with self._lock:
            bucket = self._hits.setdefault(actor_key, deque())
            while bucket and bucket[0] <= cutoff:
                bucket.popleft()
            if len(bucket) >= self.max_requests:
                retry_after = max(1, int(round(bucket[0] + self.window_seconds - now)))
                raise Nd30ServiceError(
                    code="PREVIEW_RATE_LIMITED",
                    message_vi="Bạn đã vượt quá giới hạn 10 lần xem trước PDF mỗi phút. Vui lòng thử lại sau.",
                    http_status=429,
                    details={
                        "limit": self.max_requests,
                        "window_seconds": self.window_seconds,
                        "retry_after_seconds": retry_after,
                    },
                )
            bucket.append(now)

    def reset(self) -> None:
        with self._lock:
            self._hits.clear()


_preview_rate_limiter = _PreviewRateLimiter()


def reset_preview_rate_limits() -> None:
    """Dùng trong test để đặt lại bộ đếm rate-limit preview."""
    _preview_rate_limiter.reset()


@dataclass(frozen=True)
class ComposeEvidenceResult:
    evidence: Evidence
    version: EvidenceVersion
    docx_file: StoredFile
    pdf_file: StoredFile
    report: FullReport


@dataclass(frozen=True)
class Nd30AutoFixResult:
    source_version: EvidenceVersion
    new_version: EvidenceVersion
    before_report: FullReport
    after_report: FullReport
    fixed_ids: tuple[str, ...]
    skipped_ids: tuple[str, ...]


def _serialize_block(block: Block) -> dict[str, Any]:
    payload: dict[str, Any] = {"type": block.type, "text": block.text}
    if block.type == "heading":
        payload["level"] = block.level
    if block.type == "table":
        payload["rows"] = [list(row) for row in block.rows]
        payload["has_header"] = block.has_header
        if block.col_widths_mm is not None:
            payload["col_widths_mm"] = list(block.col_widths_mm)
    if block.align is not None:
        payload["align"] = block.align
    return payload


def _draft_to_json_dict(draft: DraftData) -> dict[str, Any]:
    ngay_str = (
        draft.ngay_ban_hanh.isoformat()
        if isinstance(draft.ngay_ban_hanh, date)
        else (str(draft.ngay_ban_hanh) if draft.ngay_ban_hanh else None)
    )
    blocks = [
        _serialize_block(Block.from_dict(item))
        for item in draft.noi_dung
    ]
    return {
        "doc_type": draft.doc_type,
        "co_quan_chu_quan": draft.co_quan_chu_quan,
        "co_quan_ban_hanh": draft.co_quan_ban_hanh,
        "so": draft.so,
        "ky_hieu": draft.ky_hieu,
        "dia_danh": draft.dia_danh,
        "ngay_ban_hanh": ngay_str,
        "ten_loai": draft.ten_loai,
        "trich_yeu": draft.trich_yeu,
        "can_cu": list(draft.can_cu),
        "kinh_gui": draft.kinh_gui,
        "noi_dung": blocks,
        "quyen_han_ky": draft.quyen_han_ky,
        "chuc_vu_ky": draft.chuc_vu_ky,
        "ho_ten_ky": draft.ho_ten_ky,
        "noi_nhan": list(draft.noi_nhan),
        "dia_chi_co_quan": draft.dia_chi_co_quan,
        "nguoi_soan_so_ban": draft.nguoi_soan_so_ban,
        "signature_image_key": draft.signature_image_key,
        "stamp_image_key": draft.stamp_image_key,
    }


def validate_and_parse_draft(
    payload: Any,
    *,
    max_blocks: Optional[int] = None,
    rules: Optional[RuleSet] = None,
) -> tuple[DraftData, dict[str, Any]]:
    if not isinstance(payload, Mapping):
        raise Nd30ServiceError(
            code="INVALID_DRAFT_DATA",
            message_vi="Dữ liệu soạn thảo DraftData phải là đối tượng JSON hợp lệ.",
            http_status=400,
            details={"expected": "object"},
        )

    missing_fields = [
        field_name
        for field_name in ("doc_type", "co_quan_ban_hanh")
        if not str(payload.get(field_name) or "").strip()
    ]
    if missing_fields:
        raise Nd30ServiceError(
            code="MISSING_REQUIRED_FIELDS",
            message_vi=f"Thiếu trường bắt buộc trong DraftData: {', '.join(missing_fields)}.",
            http_status=400,
            details={"missing_fields": missing_fields},
        )

    raw_noi_dung = payload.get("noi_dung") or []
    if not isinstance(raw_noi_dung, list):
        raise Nd30ServiceError(
            code="INVALID_NOI_DUNG",
            message_vi="Trường 'noi_dung' phải là danh sách các đoạn hoặc khối nội dung.",
            http_status=400,
            details={"field": "noi_dung"},
        )

    if max_blocks is not None and len(raw_noi_dung) > max_blocks:
        raise Nd30ServiceError(
            code="PREVIEW_BLOCK_LIMIT_EXCEEDED",
            message_vi=f"Mỗi lần xem trước chỉ cho phép tối đa {max_blocks} đoạn/khối nội dung.",
            http_status=400,
            details={"max_blocks": max_blocks, "received_blocks": len(raw_noi_dung)},
        )

    active_rules = rules or load_rules()
    try:
        draft = DraftData.from_dict(payload)
        active_rules.get_doc_type(draft.doc_type)
    except (RuleSetError, ValueError, KeyError, TypeError) as exc:
        raise Nd30ServiceError(
            code="INVALID_DRAFT_DATA",
            message_vi=f"Dữ liệu DraftData không hợp lệ: {exc}",
            http_status=400,
            details={"error": str(exc)},
        ) from exc

    return draft, _draft_to_json_dict(draft)


def _load_evidence_or_404(evidence_id: UUID) -> Evidence:
    evidence = Evidence.objects.filter(id=evidence_id).first()
    if evidence is None:
        raise Nd30ServiceError(
            code="EVIDENCE_NOT_FOUND",
            message_vi="Không tìm thấy minh chứng được yêu cầu.",
            http_status=404,
            details={"evidence_id": str(evidence_id)},
        )
    return evidence


def _parse_optional_uuid(raw: Any) -> Optional[UUID]:
    if raw is None or str(raw).strip() == "":
        return None
    try:
        return UUID(str(raw).strip())
    except (ValueError, TypeError) as exc:
        raise Nd30ServiceError(
            code="INVALID_UUID",
            message_vi="Mã định danh UUID không hợp lệ.",
            http_status=400,
            details={"value": str(raw)},
        ) from exc


def preview_draft_pdf(
    payload: Mapping[str, Any],
    user: Any,
    *,
    evidence_id: Any = None,
    rules: Optional[RuleSet] = None,
    storage: Optional[StorageBackend] = None,
    ip_address: Optional[str] = None,
) -> bytes:
    """
    POST /api/nd30/preview/
    Dựng PDF xem trước (không lưu EvidenceVersion), tối đa 200 khối nội dung,
    rate-limit 10 lượt/phút/người dùng, ghi audit_log không lưu nội dung văn bản.
    """
    ev_uuid = _parse_optional_uuid(evidence_id)
    if ev_uuid is not None:
        evidence = _load_evidence_or_404(ev_uuid)
        actor = SubsystemAPermissionService.assert_can_edit_evidence(user, evidence)
    else:
        actor = SubsystemAPermissionService.assert_permission(user, PermissionCode.EVIDENCE_EDIT)

    _preview_rate_limiter.check_and_record(str(actor.id))

    active_rules = rules or load_rules()
    draft, _ = validate_and_parse_draft(
        payload,
        max_blocks=PREVIEW_MAX_BLOCKS,
        rules=active_rules,
    )

    try:
        docx_bytes = render_docx(draft, rules=active_rules, storage=storage)
        pdf_bytes = render_pdf(docx_bytes, rules=active_rules)
    except ValueError as exc:
        raise Nd30ServiceError(
            code="INVALID_DRAFT_DATA",
            message_vi=f"Không thể dựng văn bản xem trước: {exc}",
            http_status=400,
            details={"error": str(exc)},
        ) from exc
    except PdfConversionError as exc:
        raise Nd30ServiceError(
            code="PDF_CONVERSION_FAILED",
            message_vi=str(exc),
            http_status=502,
            details={"stage": "render_pdf"},
        ) from exc

    AuditService.log(
        actor=actor,
        action=AuditAction.ND30_PREVIEW,
        table_name="nd30_preview",
        record_id=ev_uuid or actor.id,
        new_values={
            "doc_type": draft.doc_type,
            "block_count": len(draft.noi_dung),
            "pdf_size_bytes": len(pdf_bytes),
        },
        ip_address=ip_address,
    )
    return pdf_bytes


def save_evidence_draft(
    evidence_id: UUID,
    payload: Mapping[str, Any],
    user: Any,
    *,
    rules: Optional[RuleSet] = None,
    ip_address: Optional[str] = None,
) -> EvidenceDraft:
    """POST /api/evidences/<id>/drafts/ — lưu bản nháp DraftData JSON theo minh chứng."""
    evidence = _load_evidence_or_404(evidence_id)
    actor = SubsystemAPermissionService.assert_can_edit_evidence(user, evidence)

    active_rules = rules or load_rules()
    draft, normalized_json = validate_and_parse_draft(payload, rules=active_rules)

    with transaction.atomic():
        draft_record = EvidenceDraft.objects.create(
            evidence=evidence,
            doc_type=draft.doc_type,
            draft_json=normalized_json,
            created_by=actor,
        )
        AuditService.log(
            actor=actor,
            action=AuditAction.ND30_SAVE_DRAFT,
            table_name="evidence_draft",
            record_id=draft_record.id,
            new_values={
                "evidence_id": evidence.id,
                "doc_type": draft.doc_type,
                "block_count": len(draft.noi_dung),
            },
            ip_address=ip_address,
        )
    return draft_record


def get_latest_evidence_draft(
    evidence_id: UUID,
    user: Any,
    *,
    ip_address: Optional[str] = None,
) -> EvidenceDraft:
    """GET /api/evidences/<id>/drafts/latest/ — lấy bản nháp mới nhất của minh chứng."""
    evidence = _load_evidence_or_404(evidence_id)
    actor = SubsystemAPermissionService.assert_can_view_evidence(user, evidence)

    latest = (
        EvidenceDraft.objects.filter(evidence=evidence)
        .select_related("created_by")
        .order_by("-updated_at", "-created_at")
        .first()
    )
    if latest is None:
        raise Nd30ServiceError(
            code="DRAFT_NOT_FOUND",
            message_vi="Minh chứng này chưa có bản nháp soạn thảo nào được lưu.",
            http_status=404,
            details={"evidence_id": str(evidence_id)},
        )

    AuditService.log(
        actor=actor,
        action=AuditAction.ND30_VIEW_CONFIG,
        table_name="evidence_draft",
        record_id=latest.id,
        new_values={"evidence_id": evidence.id, "doc_type": latest.doc_type},
        ip_address=ip_address,
    )
    return latest


def compose_evidence_version(
    evidence_id: UUID,
    payload: Mapping[str, Any],
    user: Any,
    *,
    change_note: Optional[str] = None,
    language_code: str = "vi",
    storage: Optional[StorageBackend] = None,
    rules: Optional[RuleSet] = None,
    ip_address: Optional[str] = None,
) -> ComposeEvidenceResult:
    """
    POST /api/evidences/<id>/compose/
    Dựng DOCX + PDF từ DraftData, lưu qua StorageBackend, tạo evidence_version MỚI
    (source='TEMPLATE', status='DRAFT'), chạy full_report() và lưu kết quả.
    Nếu PDF dựng lỗi -> rollback toàn bộ giao dịch & xóa tệp đã lưu.
    """
    backend = storage or LocalStorage()
    active_rules = rules or load_rules()
    saved_keys: list[str] = []

    try:
        with transaction.atomic():
            evidence = Evidence.objects.filter(id=evidence_id).first()
            if evidence is None:
                raise Nd30ServiceError(
                    code="EVIDENCE_NOT_FOUND",
                    message_vi="Không tìm thấy minh chứng để soạn thảo phiên bản mới.",
                    http_status=404,
                    details={"evidence_id": str(evidence_id)},
                )

            evidence = EvidenceRepository.lock_evidence_for_update(evidence.id)
            actor = SubsystemAPermissionService.assert_can_edit_evidence(user, evidence)

            draft, _ = validate_and_parse_draft(payload, rules=active_rules)

            try:
                docx_bytes = render_docx(draft, rules=active_rules, storage=backend)
            except ValueError as exc:
                raise Nd30ServiceError(
                    code="INVALID_DRAFT_DATA",
                    message_vi=f"Dữ liệu soạn thảo không hợp lệ: {exc}",
                    http_status=400,
                    details={"error": str(exc)},
                ) from exc

            next_version_no = EvidenceRepository.get_next_version_no(evidence.id)
            base_name = f"{evidence.code}_v{next_version_no}"

            docx_saved = backend.save(docx_bytes, "docx")
            saved_keys.append(docx_saved.storage_key)
            docx_stored = StoredFile.objects.create(
                bucket=DEFAULT_BUCKET,
                storage_key=docx_saved.storage_key,
                original_filename=f"{base_name}.docx",
                mime_type=DOCX_MIME,
                size_bytes=docx_saved.size_bytes,
                sha256_hash=docx_saved.sha256_hash,
                uploaded_by=actor,
            )

            try:
                pdf_bytes = render_pdf(docx_bytes, rules=active_rules)
            except PdfConversionError as exc:
                raise Nd30ServiceError(
                    code="PDF_CONVERSION_FAILED",
                    message_vi=str(exc),
                    http_status=502,
                    details={"stage": "render_pdf", "rolled_back": True},
                ) from exc

            pdf_saved = backend.save(pdf_bytes, "pdf")
            saved_keys.append(pdf_saved.storage_key)
            pdf_stored = StoredFile.objects.create(
                bucket=DEFAULT_BUCKET,
                storage_key=pdf_saved.storage_key,
                original_filename=f"{base_name}.pdf",
                mime_type=PDF_MIME,
                size_bytes=pdf_saved.size_bytes,
                sha256_hash=pdf_saved.sha256_hash,
                uploaded_by=actor,
            )

            report = full_report(docx_bytes, doc_type=draft.doc_type, rules=active_rules)

            new_version = EvidenceVersion.objects.create(
                evidence=evidence,
                version_no=next_version_no,
                language_code=(language_code or "vi").strip() or "vi",
                docx_file=docx_stored,
                pdf_file=pdf_stored,
                status=EvidenceVersionStatus.DRAFT,
                file_sha256=docx_stored.sha256_hash,
                source=EvidenceVersionSource.TEMPLATE,
                change_note=change_note or f"Soạn thảo NĐ 30/2020 ({draft.doc_type})",
                format_check_json=report.to_dict(),
                format_score=report.total_score,
                created_by=actor,
            )

            AuditService.log(
                actor=actor,
                action=AuditAction.ND30_COMPOSE,
                table_name="evidence_version",
                record_id=new_version.id,
                new_values={
                    "evidence_id": evidence.id,
                    "version_no": new_version.version_no,
                    "language_code": new_version.language_code,
                    "source": new_version.source,
                    "status": new_version.status,
                    "doc_type": draft.doc_type,
                    "file_sha256": new_version.file_sha256,
                    "docx_file_id": docx_stored.id,
                    "pdf_file_id": pdf_stored.id,
                    "format_score": report.format_score,
                    "text_score": report.text_score,
                    "total_score": report.total_score,
                    "grade": report.grade,
                    "counts": dict(report.counts),
                },
                ip_address=ip_address,
            )

            return ComposeEvidenceResult(
                evidence=evidence,
                version=new_version,
                docx_file=docx_stored,
                pdf_file=pdf_stored,
                report=report,
            )
    except Exception:
        for key in saved_keys:
            try:
                backend.delete(key)
            except Exception:
                pass
        raise


def import_nd30_document(
    uploaded_file: Any,
    user: Any,
    *,
    evidence_id: Any = None,
    rules: Optional[RuleSet] = None,
    ip_address: Optional[str] = None,
) -> ImportResult:
    """
    POST /api/nd30/import/
    Kiểm tra quyền phân hệ A, kiểm tra giới hạn 50 MB, trích cấu trúc DraftData từ .docx/.pdf/.txt.
    """
    ev_uuid = _parse_optional_uuid(evidence_id)
    if ev_uuid is not None:
        evidence = _load_evidence_or_404(ev_uuid)
        actor = SubsystemAPermissionService.assert_can_edit_evidence(user, evidence)
    else:
        actor = SubsystemAPermissionService.assert_permission(user, PermissionCode.EVIDENCE_EDIT)

    file_size = getattr(uploaded_file, "size", None)
    if file_size is not None and int(file_size) > MAX_UPLOAD_SIZE_BYTES:
        raise ImportFileTooLargeError(
            code="FILE_TOO_LARGE",
            message_vi="Tệp tải lên vượt quá giới hạn tối đa 50 MB.",
            http_status=413,
            details={"max_bytes": MAX_UPLOAD_SIZE_BYTES, "size_bytes": int(file_size)},
        )

    raw_bytes = uploaded_file.read()
    filename = str(getattr(uploaded_file, "name", "") or "uploaded")
    active_rules = rules or load_rules()

    result = import_document_bytes(raw_bytes, filename, rules=active_rules)

    AuditService.log(
        actor=actor,
        action=AuditAction.ND30_IMPORT,
        table_name="nd30_import",
        record_id=ev_uuid or actor.id,
        new_values={
            "source_format": result.source_format,
            "size_bytes": len(raw_bytes),
            "detected_doc_type": result.draft_data.get("doc_type"),
            "block_count": len(result.draft_data.get("noi_dung") or []),
            "detected_fields": sorted(k for k, score in result.confidence.items() if score > 0),
        },
        ip_address=ip_address,
    )
    return result


def run_version_format_check(
    version_id: UUID,
    user: Any,
    *,
    doc_type: Optional[str] = None,
    rules: Optional[RuleSet] = None,
    storage: Optional[StorageBackend] = None,
    ip_address: Optional[str] = None,
) -> FullReport:
    """POST /api/evidence-versions/<id>/format-check/ — chạy lại full_report() và lưu báo cáo."""
    version = (
        EvidenceVersion.objects.select_related("evidence", "docx_file", "created_by")
        .filter(id=version_id)
        .first()
    )
    if version is None:
        raise Nd30ServiceError(
            code="VERSION_NOT_FOUND",
            message_vi="Không tìm thấy phiên bản minh chứng.",
            http_status=404,
            details={"version_id": str(version_id)},
        )

    actor = SubsystemAPermissionService.assert_can_view_evidence(user, version.evidence)
    if version.docx_file is None:
        raise Nd30ServiceError(
            code="MISSING_DOCX_FILE",
            message_vi="Phiên bản minh chứng không có tập tin DOCX để soát lỗi thể thức NĐ 30/2020.",
            http_status=400,
            details={"version_id": str(version_id)},
        )

    backend = storage or LocalStorage()
    try:
        with backend.open(version.docx_file.storage_key) as handle:
            docx_bytes = handle.read()
    except FileNotFoundError as exc:
        raise Nd30ServiceError(
            code="STORED_FILE_MISSING",
            message_vi="Không tìm thấy tập tin DOCX vật lý trong kho lưu trữ.",
            http_status=404,
            details={"version_id": str(version_id)},
        ) from exc

    active_rules = rules or load_rules()
    report = full_report(docx_bytes, doc_type=doc_type, rules=active_rules)

    with transaction.atomic():
        locked = EvidenceVersion.objects.select_for_update().filter(id=version.id).first()
        if locked is None:
            raise Nd30ServiceError(
                code="VERSION_NOT_FOUND",
                message_vi="Không tìm thấy phiên bản minh chứng.",
                http_status=404,
                details={"version_id": str(version_id)},
            )
        prev_score = locked.format_score
        locked.format_check_json = report.to_dict()
        locked.format_score = report.total_score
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
                "format_score": report.format_score,
                "text_score": report.text_score,
                "total_score": report.total_score,
                "grade": report.grade,
                "counts": dict(report.counts),
            },
            ip_address=ip_address,
        )

    return report


def run_version_autofix(
    version_id: UUID,
    user: Any,
    *,
    doc_type: Optional[str] = None,
    rules: Optional[RuleSet] = None,
    storage: Optional[StorageBackend] = None,
    convert_pdf: bool = True,
    ip_address: Optional[str] = None,
) -> Nd30AutoFixResult:
    """
    POST /api/evidence-versions/<id>/autofix/ (S-3)
    Áp dụng cả autofix_docx (thể thức) và autofix_text (Unicode NFC/khoảng trắng),
    tạo evidence_version MỚI (source='AUTOFIX', status='DRAFT'), không ghi đè bản gốc.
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
                raise Nd30ServiceError(
                    code="VERSION_NOT_FOUND",
                    message_vi="Không tìm thấy phiên bản minh chứng nguồn.",
                    http_status=404,
                    details={"version_id": str(version_id)},
                )

            evidence = EvidenceRepository.lock_evidence_for_update(source_version.evidence_id)
            actor = SubsystemAPermissionService.assert_can_edit_evidence(user, evidence)

            if source_version.docx_file is None:
                raise Nd30ServiceError(
                    code="MISSING_DOCX_FILE",
                    message_vi="Phiên bản nguồn không có tập tin DOCX để tự động sửa.",
                    http_status=400,
                    details={"version_id": str(version_id)},
                )

            try:
                with backend.open(source_version.docx_file.storage_key) as handle:
                    original_docx_bytes = handle.read()
            except FileNotFoundError as exc:
                raise Nd30ServiceError(
                    code="STORED_FILE_MISSING",
                    message_vi="Không tìm thấy tập tin DOCX vật lý của phiên bản nguồn.",
                    http_status=404,
                    details={"version_id": str(version_id)},
                ) from exc

            before_report = full_report(original_docx_bytes, doc_type=doc_type, rules=active_rules)
            fixed_docx, fmt_fixed, fmt_skipped = autofix_docx(
                original_docx_bytes,
                before_report.format_report.issues,
                rules=active_rules,
            )
            fixed_docx, txt_fixed, txt_skipped = autofix_text(
                fixed_docx,
                before_report.text_report.issues,
                rules=active_rules,
            )
            all_fixed = tuple(dict.fromkeys([*fmt_fixed, *txt_fixed]))
            all_skipped = tuple(dict.fromkeys([*fmt_skipped, *txt_skipped]))

            after_report = full_report(
                fixed_docx,
                doc_type=doc_type or before_report.detected_doc_type,
                rules=active_rules,
            )

            next_version_no = EvidenceRepository.get_next_version_no(evidence.id)
            base_name = f"{evidence.code}_v{next_version_no}"

            docx_saved = backend.save(fixed_docx, "docx")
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
                pdf_bytes = render_pdf(fixed_docx, rules=active_rules)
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
                    f"({len(all_fixed)} nhóm lỗi đã sửa)"
                ),
                format_check_json=after_report.to_dict(),
                format_score=after_report.total_score,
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
                    "score_before": before_report.total_score,
                },
                new_values={
                    "new_version_id": new_version.id,
                    "new_version_no": new_version.version_no,
                    "source": new_version.source,
                    "status": new_version.status,
                    "score_after": after_report.total_score,
                    "fixed_ids": list(all_fixed),
                    "skipped_ids": list(all_skipped),
                },
                ip_address=ip_address,
            )

            return Nd30AutoFixResult(
                source_version=source_version,
                new_version=new_version,
                before_report=before_report,
                after_report=after_report,
                fixed_ids=all_fixed,
                skipped_ids=all_skipped,
            )
    except Exception:
        for key in saved_keys:
            try:
                backend.delete(key)
            except Exception:
                pass
        raise


def _sanitize_mapping(value: Any) -> Any:
    if isinstance(value, Mapping):
        return {str(k): _sanitize_mapping(v) for k, v in value.items()}
    if isinstance(value, (list, tuple)):
        return [_sanitize_mapping(item) for item in value]
    return value


def get_doc_types_config(
    user: Any,
    *,
    rules: Optional[RuleSet] = None,
    ip_address: Optional[str] = None,
) -> list[dict[str, Any]]:
    """GET /api/nd30/doc-types/ — trả cấu hình hiển thị các loại văn bản (không chứa thông tin nhạy cảm)."""
    actor = SubsystemAPermissionService.assert_can_list_evidences(user)
    active_rules = rules or load_rules()

    items = [
        {
            "code": dt.code,
            "abbreviation": dt.abbreviation,
            "name": dt.name,
            "ten_loai_text": dt.ten_loai_text,
            "trich_yeu_style": dt.trich_yeu_style,
            "trich_yeu_prefix": dt.trich_yeu_prefix,
            "required_elements": list(dt.required_elements),
            "optional_elements": list(dt.optional_elements),
            "required_sections": list(dt.required_sections),
            "optional_sections": list(dt.optional_sections),
            "section_labels": dict(dt.section_labels),
            "rule_id": dt.rule_id,
            "description": dt.description,
            "reference": dt.reference,
        }
        for dt in active_rules.doc_types.values()
    ]

    AuditService.log(
        actor=actor,
        action=AuditAction.ND30_VIEW_CONFIG,
        table_name="nd30_doc_types",
        record_id=actor.id,
        new_values={"count": len(items)},
        ip_address=ip_address,
    )
    return items


def get_rules_config(
    user: Any,
    *,
    rules: Optional[RuleSet] = None,
    ip_address: Optional[str] = None,
) -> dict[str, Any]:
    """GET /api/nd30/rules/ — trả bộ quy tắc hiển thị NĐ 30/2020 (đã lọc bỏ đường dẫn/tệp máy chủ)."""
    actor = SubsystemAPermissionService.assert_can_list_evidences(user)
    active_rules = rules or load_rules()

    elements_payload = {
        key: {
            "key": elem.key,
            "size_pt": asdict(elem.size_pt),
            "bold": elem.bold,
            "italic": elem.italic,
            "uppercase": elem.uppercase,
            "align": elem.align,
            "space_after_pt": elem.space_after_pt,
            "rule_id": elem.rule_id,
            "description": elem.description,
            "reference": elem.reference,
            "extra": _sanitize_mapping(elem.extra),
        }
        for key, elem in active_rules.elements.items()
    }

    safe_layout = {}
    for layout_key in ("header_table", "underline", "can_cu", "kinh_gui", "quyen_han_ky", "heading_levels", "submit_gate"):
        if layout_key in active_rules.layout:
            safe_layout[layout_key] = _sanitize_mapping(active_rules.layout[layout_key])

    from evidence_files.services.approval_service import resolve_submit_gate_config

    resolved_gate = resolve_submit_gate_config(active_rules)
    safe_layout["submit_gate"] = {
        "mode": resolved_gate["mode"],
        "min_score": resolved_gate["min_score"],
        "min_reason_length": resolved_gate["min_reason_length"],
    }

    if "proofread" in active_rules.layout:
        pr = active_rules.layout["proofread"]
        safe_layout["proofread"] = {
            "score_weights": _sanitize_mapping(pr.get("score_weights", {})),
            "rules": _sanitize_mapping(pr.get("rules", {})),
        }

    doc_types_payload = {
        code: {
            "code": dt.code,
            "abbreviation": dt.abbreviation,
            "name": dt.name,
            "ten_loai_text": dt.ten_loai_text,
            "trich_yeu_style": dt.trich_yeu_style,
            "trich_yeu_prefix": dt.trich_yeu_prefix,
            "required_elements": list(dt.required_elements),
            "optional_elements": list(dt.optional_elements),
            "required_sections": list(dt.required_sections),
            "optional_sections": list(dt.optional_sections),
            "rule_id": dt.rule_id,
            "description": dt.description,
            "reference": dt.reference,
        }
        for code, dt in active_rules.doc_types.items()
    }

    payload = {
        "rule_set_version": active_rules.rule_set_version,
        "effective_from": active_rules.effective_from.isoformat(),
        "page": {
            "size": active_rules.page.size,
            "width_mm": active_rules.page.width_mm,
            "height_mm": active_rules.page.height_mm,
            "orientation": active_rules.page.orientation,
            "margins_mm": {
                "top": list(active_rules.page.margins_mm.top),
                "bottom": list(active_rules.page.margins_mm.bottom),
                "left": list(active_rules.page.margins_mm.left),
                "right": list(active_rules.page.margins_mm.right),
            },
            "default_margins_mm": asdict(active_rules.page.default_margins_mm),
            "rule_id": active_rules.page.rule_id,
            "description": active_rules.page.description,
            "reference": active_rules.page.reference,
        },
        "font": asdict(active_rules.font),
        "elements": elements_payload,
        "doc_types": doc_types_payload,
        "severity_weights": asdict(active_rules.severity_weights),
        "layout": safe_layout,
        "limits": {
            "max_upload_size_bytes": MAX_UPLOAD_SIZE_BYTES,
            "preview_max_blocks": PREVIEW_MAX_BLOCKS,
            "preview_rate_limit_per_minute": PREVIEW_RATE_LIMIT_COUNT,
        },
    }

    AuditService.log(
        actor=actor,
        action=AuditAction.ND30_VIEW_CONFIG,
        table_name="nd30_rules",
        record_id=actor.id,
        new_values={"rule_set_version": active_rules.rule_set_version},
        ip_address=ip_address,
    )
    return payload

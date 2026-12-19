from dataclasses import dataclass
import re
import subprocess
from typing import Any, BinaryIO, Optional
from uuid import UUID

from django.core.exceptions import ImproperlyConfigured, ObjectDoesNotExist, ValidationError
from django.db import connection, transaction

from evidence_files.constants import AuditAction
from evidence_files.models import EvidenceVersion, StoredFile
from evidence_files.services.audit_service import AuditService
from evidence_files.services.auth_client import SubsystemAPermissionService
from evidence_files.services.generate_service import _convert_docx_bytes_to_pdf
from evidence_files.services.storage import LocalStorage, StorageBackend

DEFAULT_BUCKET = "evidence_local"
PDF_MIME = "application/pdf"
SAFE_HEADER_CODE_RE = re.compile(r"[^A-Za-z0-9._-]+")


class PreviewConversionError(Exception):
    """Phát sinh khi chuyển DOCX sang PDF xem trước thất bại (HTTP 502), không làm hỏng version."""


@dataclass(frozen=True)
class DownloadStreamResult:
    stream: BinaryIO
    download_filename: str
    mime_type: str
    size_bytes: int
    stored_file: StoredFile
    version: EvidenceVersion


def _build_download_filename(evidence_code: str, version_no: int, ext: str) -> str:
    safe_code = SAFE_HEADER_CODE_RE.sub("_", (evidence_code or "MC").strip()).strip("._") or "MC"
    clean_ext = ext.lower().lstrip(".")
    return f"{safe_code}_v{version_no}.{clean_ext}"


def prepare_version_download(
    version_id: UUID,
    user: Any,
    *,
    file_format: Optional[str] = None,
    storage: Optional[StorageBackend] = None,
    ip_address: Optional[str] = None,
) -> DownloadStreamResult:
    """
    Kiểm tra quyền (phân hệ A), mở luồng tập tin từ StorageBackend, đặt tên <Mã MC>_v<version_no>.<ext>,
    và ghi audit_log action='DOWNLOAD'. Không trả đường dẫn đĩa trực tiếp.
    """
    version = (
        EvidenceVersion.objects.select_related("evidence", "docx_file", "pdf_file")
        .filter(id=version_id)
        .first()
    )
    if version is None:
        raise ObjectDoesNotExist("Không tìm thấy phiên bản minh chứng.")

    actor = SubsystemAPermissionService.assert_can_download_evidence(user, version.evidence)

    requested_fmt = (file_format or "").strip().lower()
    if requested_fmt and requested_fmt not in {"docx", "pdf"}:
        raise ValidationError("Tham số format chỉ hỗ trợ 'docx' hoặc 'pdf'.")

    if requested_fmt == "docx":
        stored_file = version.docx_file
        ext = "docx"
    elif requested_fmt == "pdf":
        stored_file = version.pdf_file
        ext = "pdf"
    else:
        if version.pdf_file_id:
            stored_file = version.pdf_file
            ext = "pdf"
        else:
            stored_file = version.docx_file
            ext = "docx"

    if stored_file is None:
        raise ObjectDoesNotExist(
            f"Phiên bản v{version.version_no} chưa có tập tin định dạng '{requested_fmt or ext}'."
        )

    backend = storage or LocalStorage()
    stream = backend.open(stored_file.storage_key)
    filename = _build_download_filename(version.evidence.code, version.version_no, ext)

    AuditService.log(
        actor=actor,
        action=AuditAction.DOWNLOAD,
        table_name="evidence_version",
        record_id=version.id,
        old_values=None,
        new_values={
            "evidence_id": version.evidence_id,
            "evidence_code": version.evidence.code,
            "version_no": version.version_no,
            "format": ext,
            "stored_file_id": stored_file.id,
            "download_filename": filename,
        },
        ip_address=ip_address,
    )

    return DownloadStreamResult(
        stream=stream,
        download_filename=filename,
        mime_type=stored_file.mime_type,
        size_bytes=stored_file.size_bytes,
        stored_file=stored_file,
        version=version,
    )


def prepare_version_preview_pdf(
    version_id: UUID,
    user: Any,
    *,
    storage: Optional[StorageBackend] = None,
    ip_address: Optional[str] = None,
) -> DownloadStreamResult:
    """
    Trả PDF inline để xem trước:
    - Kiểm tra quyền (phân hệ A).
    - Nếu đã có pdf_file → stream ngay.
    - Nếu chỉ có docx_file → chuyển sang PDF 1 lần bằng LibreOffice rồi cache vào pdf_file_id.
    - Lỗi chuyển đổi → raise PreviewConversionError (HTTP 502), tuyệt đối không làm hỏng version.
    """
    version = (
        EvidenceVersion.objects.select_related("evidence", "docx_file", "pdf_file")
        .filter(id=version_id)
        .first()
    )
    if version is None:
        raise ObjectDoesNotExist("Không tìm thấy phiên bản minh chứng.")

    actor = SubsystemAPermissionService.assert_can_download_evidence(user, version.evidence)
    backend = storage or LocalStorage()

    pdf_stored = version.pdf_file
    if pdf_stored is None:
        if version.docx_file is None:
            raise ObjectDoesNotExist("Phiên bản minh chứng chưa có tập tin PDF hoặc DOCX để xem trước.")

        try:
            with backend.open(version.docx_file.storage_key) as docx_stream:
                docx_bytes = docx_stream.read()
        except FileNotFoundError as exc:
            raise PreviewConversionError("Không đọc được tệp DOCX nguồn từ kho lưu trữ.") from exc

        try:
            pdf_bytes = _convert_docx_bytes_to_pdf(docx_bytes)
        except (ImproperlyConfigured, subprocess.SubprocessError, RuntimeError, OSError) as exc:
            raise PreviewConversionError(
                f"Không thể chuyển DOCX sang PDF xem trước qua LibreOffice: {exc}"
            ) from exc

        saved_key: Optional[str] = None
        try:
            with transaction.atomic():
                with connection.cursor() as cursor:
                    cursor.execute(
                        "SELECT pg_advisory_xact_lock(hashtext(%s))",
                        [f"preview_pdf:{version.id}"],
                    )
                locked_ver = (
                    EvidenceVersion.objects.select_for_update()
                    .select_related("evidence", "pdf_file")
                    .get(id=version.id)
                )
                if locked_ver.pdf_file_id:
                    pdf_stored = locked_ver.pdf_file
                    version = locked_ver
                else:
                    saved = backend.save(pdf_bytes, "pdf")
                    saved_key = saved.storage_key
                    pdf_filename = _build_download_filename(
                        locked_ver.evidence.code, locked_ver.version_no, "pdf"
                    )
                    pdf_stored = StoredFile.objects.create(
                        bucket=DEFAULT_BUCKET,
                        storage_key=saved.storage_key,
                        original_filename=pdf_filename,
                        mime_type=PDF_MIME,
                        size_bytes=saved.size_bytes,
                        sha256_hash=saved.sha256_hash,
                        uploaded_by=actor,
                    )
                    locked_ver.pdf_file = pdf_stored
                    locked_ver.save(update_fields=["pdf_file", "updated_at"])
                    version = locked_ver
        except Exception as exc:
            if saved_key:
                try:
                    backend.delete(saved_key)
                except Exception:
                    pass
            raise PreviewConversionError(f"Lỗi lưu bộ đệm PDF xem trước: {exc}") from exc

    stream = backend.open(pdf_stored.storage_key)
    filename = _build_download_filename(version.evidence.code, version.version_no, "pdf")
    return DownloadStreamResult(
        stream=stream,
        download_filename=filename,
        mime_type=PDF_MIME,
        size_bytes=pdf_stored.size_bytes,
        stored_file=pdf_stored,
        version=version,
    )

from dataclasses import dataclass
import hashlib
import os
from pathlib import Path
from typing import Any, Optional
from urllib.parse import urlparse
from urllib.request import Request as UrlRequest, urlopen
from uuid import UUID

from django.conf import settings
from django.core.exceptions import ImproperlyConfigured, PermissionDenied, ValidationError
from django.db import connection, transaction
from django.utils import timezone
import jwt

from evidence_files.constants import (
    AuditAction,
    DocEditSessionStatus,
    EvidenceVersionSource,
    EvidenceVersionStatus,
)
from evidence_files.models import (
    DocEditSession,
    EvidenceVersion,
    Profile,
    StoredFile,
)
from evidence_files.repositories.evidence_repo import EvidenceRepository
from evidence_files.services.audit_service import AuditService
from evidence_files.services.edit_session_service import (
    EditSessionConflictError,
    abort_session_from_callback,
    compute_document_key,
    open_session,
)
from evidence_files.services.storage import LocalStorage, StorageBackend

DOCX_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
DEFAULT_BUCKET = "evidence_local"
SAVE_CALLBACK_STATUSES = frozenset({2, 6})
CLOSE_NO_CHANGE_STATUS = 4


class HashMismatchError(ValidationError):
    def __init__(self, expected: str, computed: str) -> None:
        self.expected = expected
        self.computed = computed
        super().__init__(
            f"SHA-256 tập tin tải về từ OnlyOffice không khớp fileHash ({computed} != {expected})."
        )


@dataclass(frozen=True)
class CallbackSaveResult:
    idempotent: bool
    ignored: bool
    new_version: Optional[EvidenceVersion] = None
    aborted: bool = False


def _get_jwt_secret() -> str:
    secret = getattr(settings, "ONLYOFFICE_JWT_SECRET", None) or os.environ.get(
        "ONLYOFFICE_JWT_SECRET", ""
    )
    if not secret:
        raise ImproperlyConfigured("ONLYOFFICE_JWT_SECRET chưa được cấu hình trong biến môi trường.")
    return secret


def _get_onlyoffice_url() -> str:
    url = (
        getattr(settings, "ONLYOFFICE_SERVER_URL", None)
        or os.environ.get("ONLYOFFICE_URL")
        or os.environ.get("ONLYOFFICE_SERVER_URL")
        or ""
    )
    if not url:
        raise ImproperlyConfigured("ONLYOFFICE_URL chưa được cấu hình trong biến môi trường.")
    return url.rstrip("/")


def _validate_onlyoffice_download_url(download_url: str) -> None:
    allowed_origin = urlparse(_get_onlyoffice_url())
    target = urlparse(download_url)
    if target.scheme not in {"http", "https"} or target.netloc != allowed_origin.netloc:
        raise ValidationError("URL tải tập tin callback không thuộc máy chủ OnlyOffice được cấu hình.")


def _download_onlyoffice_file(download_url: str) -> bytes:
    _validate_onlyoffice_download_url(download_url)
    req = UrlRequest(download_url, headers={"User-Agent": "QEMS-EvidenceFiles/7.0"})
    with urlopen(req, timeout=30) as resp:  # noqa: S310 - scheme & host allowlisted above
        return resp.read()


def verify_onlyoffice_jwt(
    *,
    auth_header: str,
    body_token: Optional[str],
    version_id: UUID,
    ip_address: Optional[str] = None,
) -> dict[str, Any]:
    """Xác thực chữ ký HS256 JWT từ header Authorization hoặc trường token trong body."""
    token = ""
    if auth_header and auth_header.lower().startswith("bearer "):
        token = auth_header[7:].strip()
    elif body_token:
        token = str(body_token).strip()

    if not token:
        AuditService.log(
            actor=None,
            action=AuditAction.ONLYOFFICE_JWT_INVALID,
            table_name="evidence_version",
            record_id=version_id,
            old_values=None,
            new_values={"reason": "missing_jwt_token"},
            ip_address=ip_address,
        )
        raise PermissionDenied("Thiếu chữ ký JWT OnlyOffice.")

    try:
        decoded = jwt.decode(token, _get_jwt_secret(), algorithms=["HS256"])
        if not isinstance(decoded, dict):
            raise jwt.InvalidTokenError("JWT payload must be a JSON object")
        return decoded
    except jwt.PyJWTError as exc:
        AuditService.log(
            actor=None,
            action=AuditAction.ONLYOFFICE_JWT_INVALID,
            table_name="evidence_version",
            record_id=version_id,
            old_values=None,
            new_values={"reason": f"invalid_jwt: {exc.__class__.__name__}"},
            ip_address=ip_address,
        )
        raise PermissionDenied("Chữ ký JWT OnlyOffice không hợp lệ.") from exc


def build_editor_config(
    *,
    version_id: UUID,
    user: Any,
    download_url: str,
    callback_url: str,
    ip_address: Optional[str] = None,
) -> dict[str, Any]:
    """
    Mở phiên biên tập OnlyOffice cho evidence_version thông qua edit_session_service.open_session
    và ký cấu hình OnlyOffice bằng HS256 JWT (ONLYOFFICE_JWT_SECRET).
    """
    session = open_session(
        version_id=version_id,
        user=user,
        callback_url=callback_url,
        ip_address=ip_address,
    )
    version = EvidenceVersion.objects.select_related("docx_file", "pdf_file").get(id=version_id)
    primary_file = version.docx_file or version.pdf_file
    actor = session.editor
    doc_key = session.document_key

    file_ext = Path(primary_file.original_filename).suffix.lstrip(".").lower() or "docx"
    editor_config: dict[str, Any] = {
        "documentType": "word",
        "document": {
            "fileType": file_ext,
            "key": doc_key,
            "title": primary_file.original_filename,
            "url": download_url,
        },
        "editorConfig": {
            "callbackUrl": callback_url,
            "lang": "vi",
            "mode": "edit",
            "user": {
                "id": str(actor.id),
                "name": actor.full_name,
            },
        },
    }
    signed_token = jwt.encode(editor_config, _get_jwt_secret(), algorithm="HS256")
    editor_config["token"] = signed_token

    return {
        "session_id": str(session.id),
        "version_id": str(version.id),
        "version_no": version.version_no,
        "evidence_id": str(version.evidence_id),
        "document_server_url": _get_onlyoffice_url(),
        "config": editor_config,
    }


def handle_onlyoffice_callback(
    *,
    version_id: UUID,
    payload: dict[str, Any],
    auth_header: str = "",
    storage: Optional[StorageBackend] = None,
    ip_address: Optional[str] = None,
) -> CallbackSaveResult:
    """
    Xử lý callback OnlyOffice:
    - Xác thực JWT HS256; sai chữ ký → 403 + audit_log.
    - status=4 (đóng không thay đổi) → chuyển session OPENED sang ABORTED, KHÔNG tạo version.
    - status=2 / status=6 → tải tệp, đối chiếu SHA-256, tạo stored_file + evidence_version mới,
      cập nhật session SAVED (idempotent theo (key, version_id)).
    """
    decoded_jwt = verify_onlyoffice_jwt(
        auth_header=auth_header,
        body_token=payload.get("token"),
        version_id=version_id,
        ip_address=ip_address,
    )
    effective_payload = (
        decoded_jwt["payload"]
        if isinstance(decoded_jwt.get("payload"), dict)
        else payload
    )

    oo_status = int(effective_payload.get("status", 0))
    callback_key = str(effective_payload.get("key") or "").strip()

    if oo_status == CLOSE_NO_CHANGE_STATUS:
        aborted_session = abort_session_from_callback(
            version_id=version_id,
            document_key=callback_key,
            ip_address=ip_address,
        )
        return CallbackSaveResult(
            idempotent=False,
            ignored=True,
            new_version=None,
            aborted=aborted_session is not None,
        )

    if oo_status not in SAVE_CALLBACK_STATUSES:
        return CallbackSaveResult(idempotent=False, ignored=True, new_version=None)

    download_url = str(effective_payload.get("url") or "").strip()
    expected_hash = str(
        effective_payload.get("fileHash") or effective_payload.get("filehash") or ""
    ).strip()

    if not callback_key or not download_url:
        raise ValidationError("Callback OnlyOffice thiếu trường key hoặc url.")

    backend = storage or LocalStorage()
    saved_key: Optional[str] = None
    audit_editor: Optional[Profile] = None

    try:
        with transaction.atomic():
            with connection.cursor() as cursor:
                cursor.execute(
                    "SELECT pg_advisory_xact_lock(hashtext(%s))",
                    [f"oo_cb:{version_id}:{callback_key}"],
                )

            base_version = EvidenceRepository.get_version_for_update(version_id)
            expected_key = compute_document_key(base_version)
            if callback_key != expected_key:
                raise ValidationError("document.key không khớp với evidence_version.")

            # Idempotent theo (key, version_id)
            saved_session = (
                DocEditSession.objects.select_for_update()
                .filter(
                    version_id=version_id,
                    document_key=callback_key,
                    status=DocEditSessionStatus.SAVED,
                )
                .first()
            )
            if saved_session is not None:
                existing_new = (
                    EvidenceVersion.objects.filter(
                        evidence_id=base_version.evidence_id,
                        source=EvidenceVersionSource.EDITOR,
                    )
                    .order_by("-version_no")
                    .first()
                )
                return CallbackSaveResult(idempotent=True, ignored=False, new_version=existing_new)

            session = (
                DocEditSession.objects.select_for_update()
                .filter(
                    version_id=version_id,
                    document_key=callback_key,
                    status=DocEditSessionStatus.OPENED,
                )
                .first()
            )
            audit_editor = session.editor if session else base_version.created_by

            file_bytes = _download_onlyoffice_file(download_url)
            computed_sha256 = hashlib.sha256(file_bytes).hexdigest()

            if expected_hash and computed_sha256.lower() != expected_hash.lower():
                raise HashMismatchError(expected=expected_hash, computed=computed_sha256)

            evidence = EvidenceRepository.lock_evidence_for_update(base_version.evidence_id)
            next_no = EvidenceRepository.get_next_version_no(evidence.id)
            base_file = base_version.docx_file or base_version.pdf_file
            orig_ext = Path(base_file.original_filename).suffix.lstrip(".").lower() if base_file else "docx"
            save_ext = orig_ext if orig_ext in {"docx", "pdf"} else "docx"

            stored_res = backend.save(file_bytes, save_ext, sha256_hash=computed_sha256)
            saved_key = stored_res.storage_key
            new_stored = StoredFile.objects.create(
                bucket=DEFAULT_BUCKET,
                storage_key=stored_res.storage_key,
                original_filename=f"{evidence.code}_v{next_no}.{save_ext}",
                mime_type=DOCX_MIME if save_ext == "docx" else "application/pdf",
                size_bytes=stored_res.size_bytes,
                sha256_hash=stored_res.sha256_hash,
                uploaded_by=audit_editor,
            )

            new_version = EvidenceVersion.objects.create(
                evidence=evidence,
                version_no=next_no,
                language_code=base_version.language_code,
                template=base_version.template,
                docx_file=new_stored if save_ext == "docx" else None,
                pdf_file=new_stored if save_ext == "pdf" else None,
                status=EvidenceVersionStatus.DRAFT,
                file_sha256=computed_sha256,
                source=EvidenceVersionSource.EDITOR,
                change_note=f"Lưu từ OnlyOffice (status={oo_status}, từ v{base_version.version_no})",
                created_by=audit_editor,
            )

            now = timezone.now()
            if session is not None:
                old_session = {"status": session.status, "ended_at": session.ended_at}
                session.status = DocEditSessionStatus.SAVED
                session.ended_at = now
                session.save(update_fields=["status", "ended_at"])
            else:
                old_session = None
                session = DocEditSession.objects.create(
                    version=base_version,
                    document_key=callback_key,
                    editor=audit_editor,
                    status=DocEditSessionStatus.SAVED,
                    last_seen_at=now,
                    ended_at=now,
                )

            AuditService.log(
                actor=audit_editor,
                action=AuditAction.ONLYOFFICE_CALLBACK_SAVED,
                table_name="evidence_version",
                record_id=new_version.id,
                old_values={
                    "base_version_id": base_version.id,
                    "base_version_no": base_version.version_no,
                    "base_file_sha256": base_version.file_sha256,
                    "session": old_session,
                },
                new_values={
                    "base_version_id": base_version.id,
                    "new_version_id": new_version.id,
                    "version_no": new_version.version_no,
                    "document_key": callback_key,
                    "session_id": session.id,
                    "session_status": session.status,
                    "stored_file_id": new_stored.id,
                    "file_sha256": computed_sha256,
                },
                ip_address=ip_address,
            )

            from evidence_files.services.compliance_service import enqueue_version_format_check
            from evidence_files.services.version_service import detect_duplicates

            detect_duplicates(new_version.id, ip_address=ip_address)

            if new_version.docx_file_id is not None:
                transaction.on_commit(
                    lambda vid=new_version.id, cb_backend=backend: enqueue_version_format_check(
                        vid, storage=cb_backend
                    )
                )

            return CallbackSaveResult(idempotent=False, ignored=False, new_version=new_version)
    except HashMismatchError as exc:
        if saved_key:
            try:
                backend.delete(saved_key)
            except Exception:
                pass
        AuditService.log(
            actor=audit_editor,
            action=AuditAction.ONLYOFFICE_HASH_MISMATCH,
            table_name="evidence_version",
            record_id=version_id,
            old_values={"expected_sha256": exc.expected},
            new_values={"computed_sha256": exc.computed, "document_key": callback_key},
            ip_address=ip_address,
        )
        raise
    except Exception:
        if saved_key:
            try:
                backend.delete(saved_key)
            except Exception:
                pass
        raise

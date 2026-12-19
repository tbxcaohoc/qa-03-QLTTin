from dataclasses import dataclass
import hashlib
import io
import os
from pathlib import Path
import re
from typing import Any, Optional
from uuid import UUID
import zipfile

from django.conf import settings
from django.core.exceptions import ObjectDoesNotExist, ValidationError
from django.db import transaction

from evidence_files.constants import (
    AuditAction,
    EvidenceVersionSource,
    EvidenceVersionStatus,
)
from evidence_files.models import (
    Evidence,
    EvidenceLink,
    EvidenceVersion,
    StoredFile,
)
from evidence_files.repositories.evidence_repo import EvidenceRepository
from evidence_files.services.audit_service import AuditService
from evidence_files.services.auth_client import SubsystemAPermissionService
from evidence_files.services.storage import LocalStorage, StorageBackend

try:
    import magic as _libmagic  # type: ignore[import-untyped]
except Exception:  # pragma: no cover - fallback khi máy thiếu libmagic native
    _libmagic = None

DEFAULT_BUCKET = "evidence_local"
DOCX_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
DOCM_MIME = "application/vnd.ms-word.document.macroEnabled.12"
PDF_MIME = "application/pdf"

PDF_MAGIC_PREFIX = b"%PDF-"
ZIP_MAGIC_PREFIXES = (b"PK\x03\x04", b"PK\x05\x06", b"PK\x07\x08")

ALLOWED_DOCX_DETECTED_MIMES = frozenset(
    {
        DOCX_MIME,
        "application/zip",
        "application/octet-stream",
    }
)
ALLOWED_DOCM_DETECTED_MIMES = frozenset(
    {
        DOCM_MIME,
        DOCX_MIME,
        "application/zip",
    }
)
DISALLOWED_EXECUTABLE_PREFIXES = (
    b"MZ",  # PE/DOS executable (.exe, .dll)
    b"\x7fELF",  # Linux ELF binary
    b"#!",  # Shell/script shebang
    b"\xca\xfe\xba\xbe",  # Mach-O / Java class
)
FILENAME_SANITIZE_RE = re.compile(r"[^A-Za-z0-9._-]+")


@dataclass(frozen=True)
class UploadEvidenceResult:
    evidence: Evidence
    version: EvidenceVersion
    stored_file: StoredFile
    evidence_created: bool


def _allow_docm() -> bool:
    if hasattr(settings, "ALLOW_DOCM"):
        return bool(settings.ALLOW_DOCM)
    return os.environ.get("ALLOW_DOCM", "0") == "1"


def _max_upload_bytes() -> int:
    mb = getattr(settings, "MAX_UPLOAD_MB", None)
    if mb is None:
        mb = int(os.environ.get("MAX_UPLOAD_MB", "50"))
    return int(mb) * 1024 * 1024


def _sanitize_filename(raw_name: str, fallback_ext: str) -> str:
    base = Path(raw_name or f"evidence.{fallback_ext}").name
    cleaned = FILENAME_SANITIZE_RE.sub("_", base).strip("._")
    if not cleaned:
        cleaned = f"evidence.{fallback_ext}"
    if not cleaned.lower().endswith(f".{fallback_ext}"):
        cleaned = f"{Path(cleaned).stem}.{fallback_ext}"
    return cleaned[:200]


def detect_real_mime(file_bytes: bytes) -> str:
    """
    Xác định MIME thực bằng python-magic; nếu môi trường không có thư viện C libmagic
    thì đối chiếu magic bytes (từ chối mọi header thực thi MZ/ELF/#!).
    """
    if _libmagic is not None:
        try:
            detected = _libmagic.from_buffer(file_bytes[:4096], mime=True)
            if isinstance(detected, str) and detected:
                return detected.strip().lower()
        except Exception:
            pass

    if file_bytes.startswith(b"MZ"):
        return "application/x-dosexec"
    if file_bytes.startswith(b"\x7fELF"):
        return "application/x-executable"
    if file_bytes.startswith(PDF_MAGIC_PREFIX):
        return PDF_MIME
    if file_bytes.startswith(ZIP_MAGIC_PREFIXES):
        return "application/zip"
    return "application/octet-stream"


def _validate_ooxml_zip(file_bytes: bytes, *, allow_macros: bool) -> None:
    if not file_bytes.startswith(ZIP_MAGIC_PREFIXES):
        raise ValidationError("Magic bytes không hợp lệ: tập tin Word phải bắt đầu bằng chữ ký ZIP OOXML (PK).")
    try:
        with zipfile.ZipFile(io.BytesIO(file_bytes)) as zf:
            names = set(zf.namelist())
    except zipfile.BadZipFile as exc:
        raise ValidationError("Tập tin DOCX/DOCM bị hỏng hoặc không phải gói nén OOXML hợp lệ.") from exc

    if "[Content_Types].xml" not in names or "word/document.xml" not in names:
        raise ValidationError("Tập tin không có cấu trúc OOXML Word hợp lệ ([Content_Types].xml, word/document.xml).")

    has_vba = any(name.lower().endswith("vbaproject.bin") for name in names)
    if has_vba and not allow_macros:
        raise ValidationError("Từ chối tập tin chứa macro VBA (vbaProject.bin).")


def validate_uploaded_file(file_obj: Any) -> tuple[bytes, str, str, str]:
    """
    Kiểm tra đồng bộ:
    1. Kích thước & không rỗng.
    2. Phần mở rộng {.docx, .pdf} (từ chối .docm trừ khi ALLOW_DOCM=True).
    3. Magic bytes đầu tệp (chặn MZ/ELF/script).
    4. MIME thực qua python-magic.
    5. Cấu trúc OOXML ZIP đối với DOCX/DOCM.
    Trả về: (file_bytes, ext, canonical_mime, safe_filename).
    """
    if file_obj is None:
        raise ValidationError("Thiếu tập tin tải lên.")

    raw_name = getattr(file_obj, "name", "") or ""
    ext = Path(raw_name).suffix.lstrip(".").lower()

    if ext == "docm" and not _allow_docm():
        raise ValidationError("Không cho phép tải lên tập tin chứa macro (.docm).")

    allowed_exts = {"docx", "pdf"} | ({"docm"} if _allow_docm() else set())
    if ext not in allowed_exts:
        raise ValidationError(
            f"Định dạng tập tin '.{ext or 'unknown'}' không được phép. Chỉ chấp nhận: .docx, .pdf."
        )

    if hasattr(file_obj, "seek"):
        try:
            file_obj.seek(0)
        except Exception:
            pass
    file_bytes = file_obj.read()
    if not isinstance(file_bytes, (bytes, bytearray)):
        raise ValidationError("Dữ liệu tập tin tải lên không hợp lệ.")
    file_bytes = bytes(file_bytes)

    if not file_bytes:
        raise ValidationError("Tập tin tải lên rỗng (0 bytes).")

    max_bytes = _max_upload_bytes()
    if len(file_bytes) > max_bytes:
        raise ValidationError(f"Kích thước tập tin vượt quá giới hạn cho phép ({max_bytes // (1024 * 1024)} MB).")

    if any(file_bytes.startswith(sig) for sig in DISALLOWED_EXECUTABLE_PREFIXES):
        raise ValidationError("Từ chối tập tin có magic bytes của chương trình thực thi.")

    real_mime = detect_real_mime(file_bytes)

    if ext == "pdf":
        if not file_bytes.startswith(PDF_MAGIC_PREFIX):
            raise ValidationError("Magic bytes không khớp định dạng PDF (%PDF-).")
        if real_mime != PDF_MIME:
            raise ValidationError(f"MIME thực tế '{real_mime}' không khớp định dạng PDF.")
        canonical_mime = PDF_MIME
    elif ext == "docx":
        if real_mime not in ALLOWED_DOCX_DETECTED_MIMES:
            raise ValidationError(f"MIME thực tế '{real_mime}' không khớp định dạng DOCX.")
        _validate_ooxml_zip(file_bytes, allow_macros=False)
        canonical_mime = DOCX_MIME
    else:  # ext == "docm" và _allow_docm() == True
        if real_mime not in ALLOWED_DOCM_DETECTED_MIMES:
            raise ValidationError(f"MIME thực tế '{real_mime}' không khớp định dạng DOCM.")
        _validate_ooxml_zip(file_bytes, allow_macros=True)
        canonical_mime = DOCM_MIME

    safe_filename = _sanitize_filename(raw_name, ext)
    return file_bytes, ext, canonical_mime, safe_filename


def _parse_optional_uuid(val: Any, field_name: str) -> Optional[UUID]:
    if val in (None, ""):
        return None
    if isinstance(val, UUID):
        return val
    try:
        return UUID(str(val))
    except (ValueError, TypeError) as exc:
        raise ValidationError(f"Trường '{field_name}' không phải UUID hợp lệ.") from exc


def upload_external_evidence(
    file: Any,
    evidence_id: Optional[UUID],
    user: Any,
    metadata: Optional[dict[str, Any]] = None,
    *,
    storage: Optional[StorageBackend] = None,
    ip_address: Optional[str] = None,
) -> UploadEvidenceResult:
    """
    Tải lên minh chứng Word/PDF ngoài vào kho:
    - Kiểm tra extension, MIME thực (python-magic), magic bytes, chính sách .docm.
    - Ghi stored_file (sha256, size_bytes, original_filename, uploaded_by).
    - Tạo evidence_version mới với version_no=max+1 dưới advisory lock.
    - evidence_id chưa có → tạo evidence status DRAFT, code lấy từ requirement nếu có.
    - KHÔNG đổi evidence_current_version.
    - Ghi audit_log action='UPLOAD_EVIDENCE' với old_values/new_values JSONB.
    """
    meta = dict(metadata or {})
    file_bytes, ext, canonical_mime, safe_filename = validate_uploaded_file(file)
    language_code = str(meta.get("language_code") or "vi").strip().lower()[:16] or "vi"
    change_note = str(meta.get("change_note") or "").strip() or f"Tải lên tập tin ngoài ({safe_filename})"

    parsed_evidence_id = _parse_optional_uuid(evidence_id, "evidence_id")
    backend = storage or LocalStorage()
    saved_storage_key: Optional[str] = None

    try:
        with transaction.atomic():
            existing_evidence = (
                Evidence.objects.filter(id=parsed_evidence_id).first()
                if parsed_evidence_id is not None
                else None
            )

            if existing_evidence is not None:
                evidence = EvidenceRepository.lock_evidence_for_update(existing_evidence.id)
                actor = SubsystemAPermissionService.assert_can_upload_evidence(user, evidence)
                evidence_created = False
            else:
                actor = SubsystemAPermissionService.assert_can_upload_evidence(user, None)
                req_id = _parse_optional_uuid(meta.get("requirement_id"), "requirement_id")
                program_id = _parse_optional_uuid(meta.get("program_id"), "program_id")
                ssv_id = _parse_optional_uuid(
                    meta.get("standard_set_version_id"), "standard_set_version_id"
                )
                criterion_id = _parse_optional_uuid(meta.get("criterion_id"), "criterion_id")

                req = (
                    EvidenceRepository.get_requirement_with_hierarchy(req_id)
                    if req_id is not None
                    else None
                )
                if req is not None:
                    criterion_id = criterion_id or req.criterion_id
                    ssv_id = ssv_id or req.criterion.standard.standard_set_version_id

                if program_id is None or ssv_id is None:
                    raise ValidationError(
                        "Cần cung cấp program_id và standard_set_version_id (hoặc requirement_id) để tạo minh chứng mới."
                    )

                resolved_code = (
                    str(meta.get("code") or meta.get("evidence_code") or "").strip()
                    or (req.code if req is not None else "")
                    or f"MC-{str(parsed_evidence_id or '')[:8] or hashlib.sha256(file_bytes).hexdigest()[:8].upper()}"
                )
                resolved_title = (
                    str(meta.get("title") or "").strip()
                    or (req.title if req is not None else "")
                    or Path(safe_filename).stem
                )

                create_kwargs: dict[str, Any] = {
                    "code": resolved_code,
                    "title": resolved_title,
                    "description": str(meta.get("description") or "").strip() or None,
                    "program_id": program_id,
                    "requirement_id": req.id if req is not None else req_id,
                    "standard_set_version_id": ssv_id,
                    "org_unit_id": actor.org_unit_id,
                    "owner": actor,
                }
                if parsed_evidence_id is not None:
                    create_kwargs["id"] = parsed_evidence_id

                evidence = Evidence.objects.create(**create_kwargs)
                if criterion_id is not None:
                    EvidenceLink.objects.get_or_create(
                        evidence=evidence,
                        criterion_id=criterion_id,
                        evidence_requirement_id=req.id if req is not None else req_id,
                        defaults={"is_primary": True},
                    )
                evidence_created = True

            next_version_no = EvidenceRepository.get_next_version_no(evidence.id)
            prev_version_no = next_version_no - 1 if next_version_no > 1 else None

            computed_sha256 = hashlib.sha256(file_bytes).hexdigest()
            stored_res = backend.save(file_bytes, ext, sha256_hash=computed_sha256)
            saved_storage_key = stored_res.storage_key

            stored_file = StoredFile.objects.create(
                bucket=DEFAULT_BUCKET,
                storage_key=stored_res.storage_key,
                original_filename=safe_filename,
                mime_type=canonical_mime,
                size_bytes=stored_res.size_bytes,
                sha256_hash=stored_res.sha256_hash,
                uploaded_by=actor,
            )

            is_word = ext in {"docx", "docm"}
            version = EvidenceVersion.objects.create(
                evidence=evidence,
                version_no=next_version_no,
                language_code=language_code,
                docx_file=stored_file if is_word else None,
                pdf_file=stored_file if ext == "pdf" else None,
                status=EvidenceVersionStatus.DRAFT,
                file_sha256=stored_file.sha256_hash,
                source=EvidenceVersionSource.UPLOAD,
                change_note=change_note,
                created_by=actor,
            )

            # KHÔNG đổi evidence_current_version ở bước tải lên ngoài

            AuditService.log(
                actor=actor,
                action=AuditAction.UPLOAD_EVIDENCE,
                table_name="evidence_version",
                record_id=version.id,
                old_values={
                    "evidence_existed": not evidence_created,
                    "previous_version_no": prev_version_no,
                },
                new_values={
                    "evidence_id": evidence.id,
                    "evidence_code": evidence.code,
                    "version_id": version.id,
                    "version_no": version.version_no,
                    "language_code": version.language_code,
                    "status": version.status,
                    "stored_file_id": stored_file.id,
                    "original_name": stored_file.original_filename,
                    "mime_type": stored_file.mime_type,
                    "size_bytes": stored_file.size_bytes,
                    "sha256": stored_file.sha256_hash,
                },
                ip_address=ip_address,
            )

            from evidence_files.services.version_service import detect_duplicates

            detect_duplicates(version.id, ip_address=ip_address)

            return UploadEvidenceResult(
                evidence=evidence,
                version=version,
                stored_file=stored_file,
                evidence_created=evidence_created,
            )
    except Exception:
        if saved_storage_key:
            try:
                backend.delete(saved_storage_key)
            except Exception:
                pass
        raise


def list_evidence_versions(
    *,
    evidence_id: UUID,
    user: Any,
    language_code: Optional[str] = None,
) -> list[EvidenceVersion]:
    """Kiểm tra quyền xem và trả về danh sách phiên bản theo thứ tự version_no giảm dần."""
    evidence = Evidence.objects.filter(id=evidence_id).first()
    if evidence is None:
        raise ObjectDoesNotExist("Không tìm thấy minh chứng.")
    SubsystemAPermissionService.assert_can_view_evidence(user, evidence)
    return list(EvidenceRepository.list_versions(evidence_id, language_code=language_code))

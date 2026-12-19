from dataclasses import dataclass
from decimal import Decimal
import difflib
import io
from pathlib import Path
from typing import Any, Optional
from uuid import UUID

from django.core.exceptions import ObjectDoesNotExist
from django.db import transaction

from evidence_files.constants import (
    AuditAction,
    DuplicateCandidateStatus,
    EvidenceVersionSource,
    EvidenceVersionStatus,
)
from evidence_files.models import (
    EvidenceDuplicateCandidate,
    EvidenceVersion,
    StoredFile,
)
from evidence_files.repositories.evidence_repo import EvidenceRepository
from evidence_files.services.audit_service import AuditService
from evidence_files.services.auth_client import SubsystemAPermissionService
from evidence_files.services.storage import LocalStorage, StorageBackend

DEFAULT_BUCKET = "evidence_local"
MAX_DIFF_LINES = 2000


@dataclass(frozen=True)
class RestoreVersionResult:
    source_version: EvidenceVersion
    restored_version: EvidenceVersion


def _copy_stored_file(
    source_file: StoredFile,
    *,
    evidence_code: str,
    next_version_no: int,
    actor,
    backend: StorageBackend,
) -> tuple[StoredFile, str]:
    ext = Path(source_file.original_filename).suffix.lstrip(".").lower() or (
        "pdf" if source_file.mime_type == "application/pdf" else "docx"
    )
    with backend.open(source_file.storage_key) as stream:
        raw_bytes = stream.read()
    saved = backend.save(raw_bytes, ext, sha256_hash=source_file.sha256_hash)
    copied = StoredFile.objects.create(
        bucket=source_file.bucket or DEFAULT_BUCKET,
        storage_key=saved.storage_key,
        original_filename=f"{evidence_code}_v{next_version_no}.{ext}",
        mime_type=source_file.mime_type,
        size_bytes=saved.size_bytes,
        sha256_hash=saved.sha256_hash,
        uploaded_by=actor,
    )
    return copied, saved.storage_key


def restore_version(
    source_version_id: UUID,
    user: Any,
    *,
    storage: Optional[StorageBackend] = None,
    ip_address: Optional[str] = None,
) -> RestoreVersionResult:
    """
    Khôi phục phiên bản bất biến:
    - KHÔNG ghi đè phiên bản nguồn.
    - Tạo evidence_version MỚI (version_no=max+1, source='RESTORE', status='DRAFT')
      sao chép tập tin từ bản nguồn.
    - KHÔNG thay đổi evidence_current_version.
    """
    backend = storage or LocalStorage()
    saved_keys: list[str] = []

    try:
        with transaction.atomic():
            source_version = (
                EvidenceVersion.objects.select_related(
                    "evidence", "docx_file", "pdf_file", "template", "created_by"
                )
                .filter(id=source_version_id)
                .first()
            )
            if source_version is None:
                raise ObjectDoesNotExist("Không tìm thấy phiên bản nguồn cần khôi phục.")

            evidence = EvidenceRepository.lock_evidence_for_update(source_version.evidence_id)
            actor = SubsystemAPermissionService.assert_can_edit_evidence(user, evidence)

            next_version_no = EvidenceRepository.get_next_version_no(evidence.id)
            new_docx: Optional[StoredFile] = None
            new_pdf: Optional[StoredFile] = None

            if source_version.docx_file is not None:
                new_docx, key = _copy_stored_file(
                    source_version.docx_file,
                    evidence_code=evidence.code,
                    next_version_no=next_version_no,
                    actor=actor,
                    backend=backend,
                )
                saved_keys.append(key)

            if source_version.pdf_file is not None:
                new_pdf, key = _copy_stored_file(
                    source_version.pdf_file,
                    evidence_code=evidence.code,
                    next_version_no=next_version_no,
                    actor=actor,
                    backend=backend,
                )
                saved_keys.append(key)

            restored_version = EvidenceVersion.objects.create(
                evidence=evidence,
                version_no=next_version_no,
                language_code=source_version.language_code,
                template=source_version.template,
                docx_file=new_docx,
                pdf_file=new_pdf,
                status=EvidenceVersionStatus.DRAFT,
                file_sha256=source_version.file_sha256,
                source=EvidenceVersionSource.RESTORE,
                change_note=f"Khôi phục từ phiên bản v{source_version.version_no}",
                created_by=actor,
            )

            AuditService.log(
                actor=actor,
                action=AuditAction.RESTORE_VERSION,
                table_name="evidence_version",
                record_id=restored_version.id,
                old_values={
                    "source_version_id": source_version.id,
                    "source_version_no": source_version.version_no,
                },
                new_values={
                    "restored_version_id": restored_version.id,
                    "version_no": restored_version.version_no,
                    "status": restored_version.status,
                    "source": restored_version.source,
                    "file_sha256": restored_version.file_sha256,
                },
                ip_address=ip_address,
            )

            return RestoreVersionResult(
                source_version=source_version,
                restored_version=restored_version,
            )
    except Exception:
        for key in saved_keys:
            try:
                backend.delete(key)
            except Exception:
                pass
        raise


def _extract_docx_paragraphs(stored_file: StoredFile, backend: StorageBackend) -> Optional[list[str]]:
    try:
        from docx import Document  # type: ignore[import-untyped]

        with backend.open(stored_file.storage_key) as stream:
            doc = Document(io.BytesIO(stream.read()))
        return [p.text for p in doc.paragraphs]
    except Exception:
        return None


def _version_metadata(version: EvidenceVersion) -> dict[str, Any]:
    primary_file = version.docx_file or version.pdf_file
    report_json = version.format_check_json if isinstance(version.format_check_json, dict) else None
    return {
        "id": str(version.id),
        "evidence_id": str(version.evidence_id),
        "evidence_code": version.evidence.code,
        "version_no": version.version_no,
        "language_code": version.language_code,
        "created_by_name": version.created_by.full_name if version.created_by_id else "",
        "created_at": version.created_at.isoformat(),
        "size_bytes": primary_file.size_bytes if primary_file else 0,
        "sha256": version.file_sha256,
        "source": version.source,
        "status": version.status,
        "format_score": version.format_score,
        "format_grade": report_json.get("grade") if report_json else None,
        "rule_set_version": report_json.get("rule_set_version") if report_json else None,
    }


def compare_versions(
    a_id: UUID,
    b_id: UUID,
    user: Any = None,
    *,
    storage: Optional[StorageBackend] = None,
    max_diff_lines: int = MAX_DIFF_LINES,
) -> dict[str, Any]:
    """
    So sánh 2 phiên bản:
    - Trả metadata đầy đủ của A và B (version_no, người tạo, thời điểm, kích thước, sha256, nguồn).
    - Nếu cả hai đều có DOCX đọc được bằng python-docx → sinh unified diff bằng difflib,
      giới hạn tối đa 2.000 dòng.
    """
    version_a = (
        EvidenceVersion.objects.select_related("evidence", "docx_file", "pdf_file", "created_by")
        .filter(id=a_id)
        .first()
    )
    version_b = (
        EvidenceVersion.objects.select_related("evidence", "docx_file", "pdf_file", "created_by")
        .filter(id=b_id)
        .first()
    )
    if version_a is None or version_b is None:
        raise ObjectDoesNotExist("Không tìm thấy một trong hai phiên bản cần so sánh.")

    if user is not None:
        SubsystemAPermissionService.assert_can_view_evidence(user, version_a.evidence)
        SubsystemAPermissionService.assert_can_view_evidence(user, version_b.evidence)

    backend = storage or LocalStorage()
    text_diff: dict[str, Any] = {
        "supported": False,
        "truncated": False,
        "total_lines": 0,
        "lines": [],
    }

    if version_a.docx_file is not None and version_b.docx_file is not None:
        lines_a = _extract_docx_paragraphs(version_a.docx_file, backend)
        lines_b = _extract_docx_paragraphs(version_b.docx_file, backend)
        if lines_a is not None and lines_b is not None:
            raw_diff = list(
                difflib.unified_diff(
                    lines_a,
                    lines_b,
                    fromfile=f"{version_a.evidence.code}_v{version_a.version_no}",
                    tofile=f"{version_b.evidence.code}_v{version_b.version_no}",
                    lineterm="",
                )
            )
            limit = min(int(max_diff_lines), MAX_DIFF_LINES)
            text_diff = {
                "supported": True,
                "truncated": len(raw_diff) > limit,
                "total_lines": len(raw_diff),
                "lines": raw_diff[:limit],
            }

    score_diff = (
        int(version_b.format_score) - int(version_a.format_score)
        if version_a.format_score is not None and version_b.format_score is not None
        else None
    )

    return {
        "version_a": _version_metadata(version_a),
        "version_b": _version_metadata(version_b),
        "same_sha256": bool(version_a.file_sha256 and version_a.file_sha256 == version_b.file_sha256),
        "score_diff": score_diff,
        "text_diff": text_diff,
    }


def detect_duplicates(
    version_id: UUID,
    *,
    ip_address: Optional[str] = None,
) -> list[EvidenceDuplicateCandidate]:
    """
    Phát hiện trùng lặp SHA-256 trong cùng chương trình đào tạo (program_id):
    - Ghi evidence_duplicate_candidate (similarity_score=1.0, reason='SAME_SHA256').
    - Chỉ cảnh báo, KHÔNG chặn thao tác upload/callback, KHÔNG tự xóa/gộp.
    """
    version = (
        EvidenceVersion.objects.select_related("evidence", "created_by")
        .filter(id=version_id)
        .first()
    )
    if version is None or not version.file_sha256:
        return []

    matching_versions = list(
        EvidenceVersion.objects.select_related("evidence")
        .filter(
            file_sha256=version.file_sha256,
            evidence__program_id=version.evidence.program_id,
        )
        .exclude(id=version.id)
    )

    candidates: list[EvidenceDuplicateCandidate] = []
    for matched in matching_versions:
        candidate, created = EvidenceDuplicateCandidate.objects.get_or_create(
            evidence_version=version,
            matched_version=matched,
            defaults={
                "sha256_hash": version.file_sha256,
                "similarity_score": Decimal("1.0000"),
                "reason": "SAME_SHA256",
                "status": DuplicateCandidateStatus.PENDING,
            },
        )
        candidates.append(candidate)
        if created:
            AuditService.log(
                actor=version.created_by,
                action=AuditAction.DETECT_DUPLICATE,
                table_name="evidence_duplicate_candidate",
                record_id=candidate.id,
                old_values=None,
                new_values={
                    "evidence_version_id": version.id,
                    "matched_version_id": matched.id,
                    "matched_evidence_code": matched.evidence.code,
                    "sha256_hash": version.file_sha256,
                    "similarity_score": "1.0000",
                    "reason": "SAME_SHA256",
                },
                ip_address=ip_address,
            )

    return candidates

import io
import os
from pathlib import Path
import secrets
from typing import Any, Optional
from urllib.parse import urlparse
from uuid import UUID

from django.core.exceptions import PermissionDenied, ValidationError
from django.db import transaction
from django.db.models import Q
from django.utils import timezone

from evidence_files.constants import (
    APPROVER_ROLE_CODES,
    AuditAction,
    DocEditSessionStatus,
    DuplicateCandidateStatus,
    EDITOR_ROLE_CODES,
    EvidenceVersionSource,
    EvidenceVersionStatus,
    READER_ROLE_CODES,
    VALID_STATUS_TRANSITIONS,
)
from evidence_files.models import (
    ApprovalEvent,
    DocEditSession,
    Evidence,
    EvidenceCurrentVersion,
    EvidenceDuplicateCandidate,
    EvidenceVersion,
    Profile,
    StoredFile,
)
from evidence_files.repositories.evidence_repo import EvidenceRepository
from evidence_files.services.audit_service import AuditService
from evidence_files.services.storage import LocalStorage, StorageBackend


class EvidenceService:
    """
    Nơi DUY NHẤT chứa quy tắc nghiệp vụ, phân quyền RBAC, quản lý phiên bản
    và chuyển trạng thái trong transaction.atomic() + ghi audit_log JSONB.
    """

    @staticmethod
    def _storage() -> StorageBackend:
        return LocalStorage()

    @staticmethod
    def _resolve_actor(user_id: UUID) -> tuple[Profile, set[str]]:
        profile = EvidenceRepository.get_profile_by_user_id(user_id)
        if not profile:
            raise PermissionDenied("Tài khoản không có hồ sơ hoạt động trong QEMS.")
        roles = EvidenceRepository.get_role_codes_for_profile(profile.id)
        return profile, roles

    @staticmethod
    def _assert_can_edit(profile: Profile, roles: set[str], evidence: Evidence) -> None:
        if roles & EDITOR_ROLE_CODES:
            if evidence.owner_id == profile.id or roles & APPROVER_ROLE_CODES:
                return
            if evidence.org_unit_id and profile.org_unit_id == evidence.org_unit_id:
                return
        raise PermissionDenied("Bạn không có quyền chỉnh sửa hoặc tạo phiên bản cho minh chứng này.")

    @staticmethod
    def _assert_can_approve(roles: set[str]) -> None:
        if not (roles & APPROVER_ROLE_CODES):
            raise PermissionDenied("Chỉ người phê duyệt hoặc quản lý ĐBCL mới được thực hiện thao tác này.")

    @staticmethod
    def _assert_can_read(profile: Profile, roles: set[str], evidence: Optional[Evidence] = None) -> None:
        if roles & READER_ROLE_CODES:
            return
        if evidence and evidence.owner_id == profile.id:
            return
        raise PermissionDenied("Bạn không có quyền truy cập tập tin minh chứng này.")

    @staticmethod
    def _render_docx_bytes(template_path: Path, context: dict[str, Any]) -> bytes:
        try:
            from docxtpl import DocxTemplate  # type: ignore

            doc = DocxTemplate(str(template_path))
            doc.render(context)
            buf = io.BytesIO()
            doc.save(buf)
            return buf.getvalue()
        except ImportError:
            import xml.sax.saxutils as saxutils
            import zipfile

            buf = io.BytesIO()
            with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as zf:
                zf.writestr(
                    "[Content_Types].xml",
                    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
                    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
                    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
                    '<Default Extension="xml" ContentType="application/xml"/>'
                    '<Override PartName="/word/document.xml" '
                    'ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>'
                    "</Types>",
                )
                zf.writestr(
                    "_rels/.rels",
                    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
                    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
                    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" '
                    'Target="word/document.xml"/>'
                    "</Relationships>",
                )
                paragraphs = "".join(
                    f"<w:p><w:r><w:t>{saxutils.escape(f'{k}: {v}')}</w:t></w:r></w:p>"
                    for k, v in context.items()
                )
                zf.writestr(
                    "word/document.xml",
                    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
                    '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">'
                    f"<w:body>{paragraphs}</w:body></w:document>",
                )
            return buf.getvalue()

    @classmethod
    def _record_duplicates(
        cls,
        *,
        new_version: EvidenceVersion,
        sha256_hash: str,
        actor: Profile,
        ip_address: Optional[str],
    ) -> list[EvidenceDuplicateCandidate]:
        matches = EvidenceRepository.find_versions_by_sha256(
            sha256_hash=sha256_hash,
            exclude_evidence_id=new_version.evidence_id,
        )
        created: list[EvidenceDuplicateCandidate] = []
        for matched in matches:
            cand, was_created = EvidenceDuplicateCandidate.objects.get_or_create(
                evidence_version=new_version,
                matched_version=matched,
                defaults={
                    "sha256_hash": sha256_hash,
                    "similarity_score": 1.0000,
                    "status": DuplicateCandidateStatus.PENDING,
                },
            )
            if was_created:
                created.append(cand)
                AuditService.log(
                    actor=actor,
                    action=AuditAction.DETECT_DUPLICATE,
                    table_name="evidence_duplicate_candidate",
                    record_id=cand.id,
                    old_values=None,
                    new_values={
                        "evidence_version_id": new_version.id,
                        "matched_version_id": matched.id,
                        "sha256_hash": sha256_hash,
                        "status": cand.status,
                    },
                    ip_address=ip_address,
                )
        return created

    @classmethod
    def _point_current_version(
        cls,
        *,
        evidence: Evidence,
        new_version: EvidenceVersion,
        actor: Profile,
        ip_address: Optional[str],
    ) -> EvidenceCurrentVersion:
        existing = (
            EvidenceCurrentVersion.objects.filter(
                evidence=evidence,
                language_code=new_version.language_code,
            )
            .select_related("current_version")
            .first()
        )
        old_values = None
        if existing:
            prev_ver = existing.current_version
            old_values = {
                "current_version_id": prev_ver.id,
                "current_version_no": prev_ver.version_no,
                "previous_status": prev_ver.status,
            }
            if prev_ver.status == EvidenceVersionStatus.APPROVED:
                prev_old = {"status": prev_ver.status}
                prev_ver.status = EvidenceVersionStatus.SUPERSEDED
                prev_ver.save(update_fields=["status", "updated_at"])
                AuditService.log(
                    actor=actor,
                    action=AuditAction.SUPERSEDE_VERSION,
                    table_name="evidence_version",
                    record_id=prev_ver.id,
                    old_values=prev_old,
                    new_values={"status": prev_ver.status, "superseded_by_version_id": new_version.id},
                    ip_address=ip_address,
                )
            existing.current_version = new_version
            existing.updated_by = actor
            existing.save(update_fields=["current_version", "updated_by", "updated_at"])
            pointer = existing
        else:
            pointer = EvidenceCurrentVersion.objects.create(
                evidence=evidence,
                language_code=new_version.language_code,
                current_version=new_version,
                updated_by=actor,
            )

        AuditService.log(
            actor=actor,
            action=AuditAction.SUPERSEDE_VERSION if old_values else AuditAction.CREATE_FROM_TEMPLATE,
            table_name="evidence_current_version",
            record_id=pointer.id,
            old_values=old_values,
            new_values={
                "evidence_id": evidence.id,
                "language_code": new_version.language_code,
                "current_version_id": new_version.id,
                "current_version_no": new_version.version_no,
                "status": new_version.status,
            },
            ip_address=ip_address,
        )
        return pointer

    @classmethod
    @transaction.atomic
    def create_docx_from_template(
        cls,
        *,
        user_id: UUID,
        evidence_id: UUID,
        template_id: UUID,
        context_data: dict[str, Any],
        change_note: str = "",
        language_code: str = "vi",
        ip_address: Optional[str] = None,
    ) -> EvidenceVersion:
        actor, roles = cls._resolve_actor(user_id)
        evidence = EvidenceRepository.lock_evidence_for_update(evidence_id)
        cls._assert_can_edit(actor, roles, evidence)

        template = EvidenceRepository.get_template_by_id(template_id)
        storage = LocalStorage()
        template_path = storage.resolve_safe_path(template.file.storage_key)

        rendered_bytes = cls._render_docx_bytes(template_path, context_data)
        next_no = EvidenceRepository.get_next_version_no(evidence.id)
        filename = f"{evidence.code}_v{next_no}.docx"

        saved = storage.save(rendered_bytes, "docx")
        stored_file = StoredFile.objects.create(
            original_filename=filename,
            storage_key=saved.storage_key,
            mime_type="application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            size_bytes=saved.size_bytes,
            sha256_hash=saved.sha256_hash,
            uploaded_by=actor,
        )
        version = EvidenceVersion.objects.create(
            evidence=evidence,
            version_no=next_no,
            language_code=language_code,
            docx_file=stored_file,
            template=template,
            status=EvidenceVersionStatus.DRAFT,
            file_sha256=saved.sha256_hash,
            source=EvidenceVersionSource.TEMPLATE,
            change_note=change_note or f"Khởi tạo từ mẫu {template.code}",
            created_by=actor,
        )
        AuditService.log(
            actor=actor,
            action=AuditAction.CREATE_FROM_TEMPLATE,
            table_name="evidence_version",
            record_id=version.id,
            old_values=None,
            new_values={
                "evidence_id": evidence.id,
                "version_no": version.version_no,
                "status": version.status,
                "source": version.source,
                "template_id": template.id,
                "docx_file_id": stored_file.id,
                "file_sha256": version.file_sha256,
            },
            ip_address=ip_address,
        )
        cls._point_current_version(evidence=evidence, new_version=version, actor=actor, ip_address=ip_address)
        cls._record_duplicates(
            new_version=version,
            sha256_hash=saved.sha256_hash,
            actor=actor,
            ip_address=ip_address,
        )
        return version

    @classmethod
    @transaction.atomic
    def upload_external_file(
        cls,
        *,
        user_id: UUID,
        evidence_id: UUID,
        filename: str,
        mime_type: str,
        content: bytes,
        change_note: str = "",
        language_code: str = "vi",
        ip_address: Optional[str] = None,
    ) -> tuple[EvidenceVersion, list[EvidenceDuplicateCandidate]]:
        actor, roles = cls._resolve_actor(user_id)
        evidence = EvidenceRepository.lock_evidence_for_update(evidence_id)
        cls._assert_can_edit(actor, roles, evidence)

        clean_name = Path(filename).name
        ext = Path(clean_name).suffix.lower().lstrip(".")
        saved = cls._storage().save(content, ext)
        stored_file = StoredFile.objects.create(
            original_filename=clean_name,
            storage_key=saved.storage_key,
            mime_type=mime_type,
            size_bytes=saved.size_bytes,
            sha256_hash=saved.sha256_hash,
            uploaded_by=actor,
        )
        next_no = EvidenceRepository.get_next_version_no(evidence.id)
        version = EvidenceVersion.objects.create(
            evidence=evidence,
            version_no=next_no,
            language_code=language_code,
            docx_file=stored_file if ext in {"docx", "docm"} else None,
            pdf_file=stored_file if ext == "pdf" else None,
            status=EvidenceVersionStatus.DRAFT,
            file_sha256=saved.sha256_hash,
            source=EvidenceVersionSource.UPLOAD,
            change_note=change_note or "Tải lên tập tin ngoài",
            created_by=actor,
        )
        AuditService.log(
            actor=actor,
            action=AuditAction.UPLOAD_EXTERNAL,
            table_name="evidence_version",
            record_id=version.id,
            old_values=None,
            new_values={
                "evidence_id": evidence.id,
                "version_no": version.version_no,
                "status": version.status,
                "source": version.source,
                "stored_file_id": stored_file.id,
                "original_filename": stored_file.original_filename,
                "file_sha256": version.file_sha256,
            },
            ip_address=ip_address,
        )
        cls._point_current_version(evidence=evidence, new_version=version, actor=actor, ip_address=ip_address)
        duplicates = cls._record_duplicates(
            new_version=version,
            sha256_hash=saved.sha256_hash,
            actor=actor,
            ip_address=ip_address,
        )
        return version, duplicates

    @classmethod
    @transaction.atomic
    def open_onlyoffice_session(
        cls,
        *,
        user_id: UUID,
        version_id: UUID,
        ip_address: Optional[str] = None,
    ) -> dict[str, Any]:
        actor, roles = cls._resolve_actor(user_id)
        version = EvidenceRepository.get_version_for_update(version_id)
        cls._assert_can_edit(actor, roles, version.evidence)

        if version.status not in {EvidenceVersionStatus.DRAFT, EvidenceVersionStatus.REJECTED}:
            raise ValidationError("Chỉ được biên tập trực tiếp phiên bản ở trạng thái Đang soạn hoặc Từ chối.")

        jwt_secret = os.environ.get("ONLYOFFICE_JWT_SECRET", "")
        if not jwt_secret:
            raise ValidationError("ONLYOFFICE_JWT_SECRET chưa được cấu hình.")

        primary_file = version.docx_file or version.pdf_file
        if not primary_file:
            raise ValidationError("Phiên bản chưa gắn tập tin nguồn.")

        callback_base = os.environ.get("ONLYOFFICE_CALLBACK_BASE_URL", "").rstrip("/")
        document_key = f"{version.evidence.code}-v{version.version_no}-{secrets.token_hex(8)}"
        callback_url = f"{callback_base}/api/evidence-files/onlyoffice/callback/"

        session = DocEditSession.objects.create(
            version=version,
            document_key=document_key,
            editor=actor,
            status=DocEditSessionStatus.OPENED,
            callback_url=callback_url,
        )
        AuditService.log(
            actor=actor,
            action=AuditAction.OPEN_EDIT_SESSION,
            table_name="doc_edit_session",
            record_id=session.id,
            old_values=None,
            new_values={
                "version_id": version.id,
                "document_key": document_key,
                "status": session.status,
            },
            ip_address=ip_address,
        )

        editor_config = {
            "document": {
                "fileType": Path(primary_file.original_filename).suffix.lstrip(".") or "docx",
                "key": document_key,
                "title": primary_file.original_filename,
                "url": f"{callback_base}/api/evidence-files/files/{primary_file.id}/download/",
            },
            "editorConfig": {
                "callbackUrl": callback_url,
                "lang": "vi",
                "mode": "edit",
                "user": {"id": str(actor.id), "name": actor.full_name},
            },
        }
        return {
            "session_id": str(session.id),
            "document_key": document_key,
            "onlyoffice_url": os.environ.get("ONLYOFFICE_URL", ""),
            "config": editor_config,
        }

    @classmethod
    @transaction.atomic
    def complete_onlyoffice_save(
        cls,
        *,
        document_key: str,
        updated_bytes: bytes,
        change_note: str = "Lưu từ OnlyOffice",
        ip_address: Optional[str] = None,
    ) -> EvidenceVersion:
        session = EvidenceRepository.get_edit_session_by_key(document_key)
        if session.status != DocEditSessionStatus.OPENED:
            raise ValidationError("Phiên biên tập OnlyOffice không còn ở trạng thái OPENED.")

        base_version = session.version
        evidence = EvidenceRepository.lock_evidence_for_update(base_version.evidence_id)
        actor = session.editor
        base_file = base_version.docx_file or base_version.pdf_file
        orig_name = base_file.original_filename if base_file else f"{evidence.code}.docx"

        saved = cls._storage().save(updated_bytes, "docx")
        stored_file = StoredFile.objects.create(
            original_filename=orig_name,
            storage_key=saved.storage_key,
            mime_type="application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            size_bytes=saved.size_bytes,
            sha256_hash=saved.sha256_hash,
            uploaded_by=actor,
        )
        next_no = EvidenceRepository.get_next_version_no(evidence.id)
        new_version = EvidenceVersion.objects.create(
            evidence=evidence,
            version_no=next_no,
            language_code=base_version.language_code,
            docx_file=stored_file,
            template=base_version.template,
            status=EvidenceVersionStatus.DRAFT,
            file_sha256=saved.sha256_hash,
            source=EvidenceVersionSource.EDITOR,
            change_note=change_note,
            created_by=actor,
        )

        old_session = {"status": session.status, "ended_at": session.ended_at}
        session.status = DocEditSessionStatus.SAVED
        session.ended_at = timezone.now()
        session.save(update_fields=["status", "ended_at"])

        AuditService.log(
            actor=actor,
            action=AuditAction.SAVE_EDIT_SESSION,
            table_name="doc_edit_session",
            record_id=session.id,
            old_values=old_session,
            new_values={"status": session.status, "ended_at": session.ended_at, "new_version_id": new_version.id},
            ip_address=ip_address,
        )
        cls._point_current_version(evidence=evidence, new_version=new_version, actor=actor, ip_address=ip_address)
        cls._record_duplicates(
            new_version=new_version,
            sha256_hash=saved.sha256_hash,
            actor=actor,
            ip_address=ip_address,
        )
        return new_version

    @staticmethod
    def validate_onlyoffice_download_url(download_url: str) -> None:
        allowed_base = os.environ.get("ONLYOFFICE_URL") or os.environ.get("ONLYOFFICE_SERVER_URL", "")
        if not allowed_base:
            raise ValidationError("ONLYOFFICE_URL chưa được cấu hình.")
        parsed_allowed = urlparse(allowed_base)
        parsed_target = urlparse(download_url)
        if parsed_target.scheme not in {"http", "https"}:
            raise ValidationError("URL tải xuống OnlyOffice không hợp lệ.")
        if parsed_target.netloc != parsed_allowed.netloc:
            raise PermissionDenied("URL tải xuống không thuộc máy chủ OnlyOffice được tin cậy.")

    @classmethod
    @transaction.atomic
    def transition_version_status(
        cls,
        *,
        user_id: UUID,
        version_id: UUID,
        target_status: str,
        comment: str = "",
        ip_address: Optional[str] = None,
    ) -> EvidenceVersion:
        actor, roles = cls._resolve_actor(user_id)
        version = EvidenceRepository.get_version_for_update(version_id)
        current_status = version.status

        if target_status not in EvidenceVersionStatus.values:
            raise ValidationError("Trạng thái đích không hợp lệ.")
        if target_status not in VALID_STATUS_TRANSITIONS.get(current_status, set()):
            raise ValidationError(f"Không thể chuyển trạng thái từ {current_status} sang {target_status}.")

        if target_status in {EvidenceVersionStatus.APPROVED, EvidenceVersionStatus.REJECTED}:
            cls._assert_can_approve(roles)
        else:
            cls._assert_can_edit(actor, roles, version.evidence)

        old_values = {"status": current_status}
        version.status = target_status
        version.save(update_fields=["status", "updated_at"])

        if target_status == EvidenceVersionStatus.APPROVED:
            prior_approved = (
                EvidenceVersion.objects.select_for_update()
                .filter(
                    evidence_id=version.evidence_id,
                    language_code=version.language_code,
                    status=EvidenceVersionStatus.APPROVED,
                )
                .exclude(id=version.id)
            )
            for prev in prior_approved:
                prev_old = {"status": prev.status}
                prev.status = EvidenceVersionStatus.SUPERSEDED
                prev.save(update_fields=["status", "updated_at"])
                AuditService.log(
                    actor=actor,
                    action=AuditAction.SUPERSEDE_VERSION,
                    table_name="evidence_version",
                    record_id=prev.id,
                    old_values=prev_old,
                    new_values={"status": prev.status, "superseded_by_version_id": version.id},
                    ip_address=ip_address,
                )
            cls._point_current_version(
                evidence=version.evidence,
                new_version=version,
                actor=actor,
                ip_address=ip_address,
            )

        ApprovalEvent.objects.create(
            entity_type="evidence_version",
            entity_id=version.id,
            from_status=current_status,
            to_status=target_status,
            actor=actor,
            comment=comment,
        )
        AuditService.log(
            actor=actor,
            action=AuditAction.TRANSITION_STATUS,
            table_name="evidence_version",
            record_id=version.id,
            old_values=old_values,
            new_values={"status": target_status, "comment": comment},
            ip_address=ip_address,
        )
        return version

    @classmethod
    def authorize_file_download(cls, *, user_id: UUID, file_id: UUID) -> tuple[StoredFile, Path]:
        actor, roles = cls._resolve_actor(user_id)
        stored_file = EvidenceRepository.get_stored_file_by_id(file_id)
        linked_version = (
            EvidenceVersion.objects.select_related("evidence")
            .filter(Q(docx_file_id=stored_file.id) | Q(pdf_file_id=stored_file.id))
            .first()
        )
        cls._assert_can_read(actor, roles, linked_version.evidence if linked_version else None)
        storage = LocalStorage()
        safe_path = storage.resolve_safe_path(stored_file.storage_key)
        if not safe_path.exists():
            raise ValidationError("Tập tin không tồn tại trên bộ lưu trữ nội bộ.")
        return stored_file, safe_path

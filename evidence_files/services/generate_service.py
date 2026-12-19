from dataclasses import dataclass
from datetime import date
import io
from pathlib import Path
import shutil
import subprocess
import tempfile
from typing import Any, Optional
from uuid import UUID

from django.core.exceptions import ImproperlyConfigured, ValidationError
from django.db import transaction

from evidence_files.constants import (
    AuditAction,
    EvidenceVersionSource,
    EvidenceVersionStatus,
)
from evidence_files.models import (
    DocumentTemplate,
    EvidenceVersion,
    StoredFile,
    TrainingProgram,
)
from evidence_files.repositories.evidence_repo import EvidenceRepository
from evidence_files.services.audit_service import AuditService
from evidence_files.services.auth_client import SubsystemAPermissionService
from evidence_files.services.storage import LocalStorage, StorageBackend

TEMPLATES_DOCX_DIR = Path(__file__).resolve().parent.parent / "templates_docx"
DOCX_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
PDF_MIME = "application/pdf"
DEFAULT_BUCKET = "evidence_local"


@dataclass(frozen=True)
class GenerateEvidenceResult:
    version: EvidenceVersion
    docx_file: StoredFile
    pdf_file: StoredFile


def _resolve_template_docx_path(template: DocumentTemplate, storage: StorageBackend) -> Path:
    """Ưu tiên tệp mẫu đã lưu trong STORAGE_ROOT; fallback mẫu mặc định trong templates_docx/."""
    if isinstance(storage, LocalStorage):
        try:
            candidate = storage.resolve_safe_path(template.file.storage_key)
            if candidate.is_file():
                return candidate
        except ValidationError:
            pass

    fallback = (TEMPLATES_DOCX_DIR / "default_evidence_template.docx").resolve()
    if fallback.is_file():
        return fallback
    raise ValidationError("Không tìm thấy tập tin mẫu DOCX hợp lệ trong kho lưu trữ hoặc templates_docx/.")


def _render_docx_with_docxtpl(template_path: Path, render_context: dict[str, Any]) -> bytes:
    from docxtpl import DocxTemplate  # type: ignore

    doc = DocxTemplate(str(template_path))
    doc.render(render_context)
    output = io.BytesIO()
    doc.save(output)
    return output.getvalue()


def _convert_docx_bytes_to_pdf(docx_bytes: bytes) -> bytes:
    libreoffice_bin = shutil.which("libreoffice")
    if not libreoffice_bin:
        raise ImproperlyConfigured(
            "Không tìm thấy lệnh 'libreoffice' trên hệ thống. "
            "Cài libreoffice-writer hoặc chạy docker compose --profile libreoffice up -d."
        )

    with tempfile.TemporaryDirectory(prefix="qems_lo_pdf_") as tmp_dir_str:
        tmp_dir = Path(tmp_dir_str)
        input_docx = tmp_dir / "source.docx"
        input_docx.write_bytes(docx_bytes)

        subprocess.run(
            [
                libreoffice_bin,
                "--headless",
                "--nologo",
                "--nofirststartwizard",
                "--convert-to",
                "pdf",
                "--outdir",
                str(tmp_dir),
                str(input_docx),
            ],
            check=True,
            capture_output=True,
            text=True,
            timeout=60,
        )

        output_pdf = tmp_dir / "source.pdf"
        if not output_pdf.is_file() or output_pdf.stat().st_size == 0:
            raise RuntimeError("LibreOffice không sinh được tập tin PDF đầu ra.")
        return output_pdf.read_bytes()


def generate_evidence_from_template(
    requirement_id: UUID,
    user: Any,
    context: Optional[dict[str, Any]] = None,
    *,
    storage: Optional[StorageBackend] = None,
    ip_address: Optional[str] = None,
) -> GenerateEvidenceResult:
    """
    Sinh minh chứng DOCX + PDF từ mẫu document_template APPROVED theo requirement_id.
    - Toàn bộ chạy trong transaction.atomic(); lỗi PDF → rollback CSDL + xóa tệp rác trên đĩa.
    - KHÔNG cập nhật evidence_current_version ở bước này.
    - Ghi audit_log action='GENERATE_FROM_TEMPLATE'.
    """
    actor = SubsystemAPermissionService.assert_can_generate_evidence(user, requirement_id)
    ctx = dict(context or {})

    template = EvidenceRepository.get_approved_template_for_requirement(requirement_id)
    if template is None:
        raise ValidationError(
            f"Chưa có mẫu document_template trạng thái APPROVED cho requirement_id={requirement_id}."
        )

    requirement = EvidenceRepository.get_requirement_with_hierarchy(requirement_id)
    if requirement is None:
        raise ValidationError(
            f"Không tìm thấy evidence_requirement hợp lệ trong phân hệ B (requirement_id={requirement_id})."
        )

    program_id = ctx.get("program_id")
    program = (
        TrainingProgram.objects.filter(id=program_id).first()
        if program_id
        else TrainingProgram.objects.order_by("code").first()
    )
    if program is None:
        raise ValidationError("Thiếu program_id hợp lệ để gắn minh chứng vào chương trình đào tạo.")

    criterion = requirement.criterion
    ssv_id = template.standard_set_version_id or criterion.standard.standard_set_version_id
    evidence_code = str(ctx.get("evidence_code") or requirement.code).strip()
    evidence_title = str(ctx.get("title") or requirement.title).strip()

    render_context = {
        **ctx,
        "evidence_code": evidence_code,
        "title": evidence_title,
        "program_name": str(ctx.get("program_name") or program.name),
        "criterion_code": str(ctx.get("criterion_code") or criterion.code),
        "issued_date": str(ctx.get("issued_date") or date.today().isoformat()),
        "assignee_name": str(ctx.get("assignee_name") or actor.full_name),
    }

    backend = storage or LocalStorage()
    template_path = _resolve_template_docx_path(template, backend)
    docx_bytes = _render_docx_with_docxtpl(template_path, render_context)

    saved_keys: list[str] = []
    try:
        with transaction.atomic():
            evidence, created_evidence = EvidenceRepository.get_or_create_evidence_by_requirement(
                program_id=program.id,
                requirement_id=requirement.id,
                criterion_id=criterion.id,
                standard_set_version_id=ssv_id,
                owner_id=actor.id,
                org_unit_id=actor.org_unit_id or program.org_unit_id,
                code=evidence_code,
                title=evidence_title,
            )

            next_version_no = EvidenceRepository.get_next_version_no(evidence.id)
            base_filename = f"{evidence.code}_v{next_version_no}"

            docx_saved = backend.save(docx_bytes, "docx")
            saved_keys.append(docx_saved.storage_key)
            docx_stored = StoredFile.objects.create(
                bucket=DEFAULT_BUCKET,
                storage_key=docx_saved.storage_key,
                original_filename=f"{base_filename}.docx",
                mime_type=DOCX_MIME,
                size_bytes=docx_saved.size_bytes,
                sha256_hash=docx_saved.sha256_hash,
                uploaded_by=actor,
            )

            pdf_bytes = _convert_docx_bytes_to_pdf(docx_bytes)
            pdf_saved = backend.save(pdf_bytes, "pdf")
            saved_keys.append(pdf_saved.storage_key)
            pdf_stored = StoredFile.objects.create(
                bucket=DEFAULT_BUCKET,
                storage_key=pdf_saved.storage_key,
                original_filename=f"{base_filename}.pdf",
                mime_type=PDF_MIME,
                size_bytes=pdf_saved.size_bytes,
                sha256_hash=pdf_saved.sha256_hash,
                uploaded_by=actor,
            )

            version = EvidenceVersion.objects.create(
                evidence=evidence,
                version_no=next_version_no,
                language_code="vi",
                template=template,
                docx_file=docx_stored,
                pdf_file=pdf_stored,
                status=EvidenceVersionStatus.DRAFT,
                file_sha256=docx_stored.sha256_hash,
                source=EvidenceVersionSource.TEMPLATE,
                change_note=str(ctx.get("change_note") or f"Sinh tự động từ mẫu {template.code}"),
                created_by=actor,
            )

            AuditService.log(
                actor=actor,
                action=AuditAction.GENERATE_FROM_TEMPLATE,
                table_name="evidence_version",
                record_id=version.id,
                old_values={
                    "evidence_existed": not created_evidence,
                    "previous_version_no": next_version_no - 1 if next_version_no > 1 else None,
                },
                new_values={
                    "evidence_id": evidence.id,
                    "evidence_code": evidence.code,
                    "evidence_created": created_evidence,
                    "version_no": version.version_no,
                    "language_code": version.language_code,
                    "status": version.status,
                    "source": version.source,
                    "template_id": template.id,
                    "docx_file_id": docx_stored.id,
                    "pdf_file_id": pdf_stored.id,
                    "docx_sha256": docx_stored.sha256_hash,
                    "pdf_sha256": pdf_stored.sha256_hash,
                },
                ip_address=ip_address,
            )

            return GenerateEvidenceResult(
                version=version,
                docx_file=docx_stored,
                pdf_file=pdf_stored,
            )
    except Exception:
        for key in saved_keys:
            try:
                backend.delete(key)
            except Exception:
                pass
        raise

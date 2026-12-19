from pathlib import Path
from uuid import UUID

from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

from evidence_files.constants import DocumentTemplateStatus
from evidence_files.models import (
    DocumentTemplate,
    EvidenceRequirement,
    Profile,
    StoredFile,
)
from evidence_files.services.storage import LocalStorage

DEFAULT_TEMPLATE_PATH = (
    Path(__file__).resolve().parent.parent.parent
    / "templates_docx"
    / "default_evidence_template.docx"
)
DOCX_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
DEFAULT_SCHEMA_FIELDS = [
    "evidence_code",
    "title",
    "program_name",
    "criterion_code",
    "issued_date",
    "assignee_name",
]


class Command(BaseCommand):
    help = (
        "Khởi tạo document_template APPROVED từ templates_docx/default_evidence_template.docx "
        "gắn với evidence_requirement hợp lệ."
    )

    def add_arguments(self, parser):
        parser.add_argument(
            "--requirement-id",
            type=str,
            default=None,
            help="UUID của evidence_requirement (mặc định lấy yêu cầu đầu tiên trong CSDL).",
        )
        parser.add_argument(
            "--code",
            type=str,
            default="BM-MC-DEFAULT",
            help="Mã mẫu văn bản document_template.code (mặc định: BM-MC-DEFAULT).",
        )
        parser.add_argument(
            "--name",
            type=str,
            default="Mẫu minh chứng chuẩn QEMS (DOCX)",
            help="Tên hiển thị của mẫu document_template.",
        )
        parser.add_argument(
            "--created-by",
            type=str,
            default=None,
            help="UUID của profiles.id làm người tạo mẫu (mặc định lấy profile hoạt động đầu tiên).",
        )

    def handle(self, *args, **options):
        if not DEFAULT_TEMPLATE_PATH.is_file():
            raise CommandError(
                f"Không tìm thấy tệp mẫu mặc định: {DEFAULT_TEMPLATE_PATH}"
            )

        req_raw = options["requirement_id"]
        if req_raw:
            try:
                req_uuid = UUID(req_raw)
            except ValueError as exc:
                raise CommandError(f"requirement-id không phải UUID hợp lệ: {req_raw}") from exc
            requirement = (
                EvidenceRequirement.objects.select_related(
                    "criterion", "criterion__standard"
                )
                .filter(id=req_uuid)
                .first()
            )
        else:
            requirement = (
                EvidenceRequirement.objects.select_related(
                    "criterion", "criterion__standard"
                )
                .order_by("code")
                .first()
            )

        if requirement is None:
            raise CommandError(
                "Không tìm thấy evidence_requirement trong CSDL để gắn document_template."
            )

        creator_raw = options["created_by"]
        if creator_raw:
            try:
                creator_uuid = UUID(creator_raw)
            except ValueError as exc:
                raise CommandError(f"created-by không phải UUID hợp lệ: {creator_raw}") from exc
            creator = Profile.objects.filter(id=creator_uuid, is_active=True).first()
        else:
            creator = Profile.objects.filter(is_active=True).order_by("full_name").first()

        if creator is None:
            raise CommandError(
                "Không tìm thấy hồ sơ profiles đang hoạt động để gán created_by cho mẫu."
            )

        template_bytes = DEFAULT_TEMPLATE_PATH.read_bytes()
        storage = LocalStorage()
        ssv_id = requirement.criterion.standard.standard_set_version_id

        with transaction.atomic():
            saved = storage.save(template_bytes, "docx")
            stored_file = StoredFile.objects.create(
                bucket="evidence_local",
                storage_key=saved.storage_key,
                original_filename=DEFAULT_TEMPLATE_PATH.name,
                mime_type=DOCX_MIME,
                size_bytes=saved.size_bytes,
                sha256_hash=saved.sha256_hash,
                uploaded_by=creator,
            )

            template, created = DocumentTemplate.objects.update_or_create(
                code=options["code"],
                defaults={
                    "name": options["name"],
                    "description": "Mẫu DOCX chuẩn QEMS chứa 6 placeholder Jinja2 mặc định.",
                    "requirement": requirement,
                    "file": stored_file,
                    "schema_fields": DEFAULT_SCHEMA_FIELDS,
                    "standard_set_version_id": ssv_id,
                    "status": DocumentTemplateStatus.APPROVED,
                    "is_active": True,
                    "created_by": creator,
                },
            )

        verb = "Đã tạo mới" if created else "Đã cập nhật"
        self.stdout.write(
            self.style.SUCCESS(
                f"{verb} document_template id={template.id} code={template.code} "
                f"status={template.status} requirement_id={requirement.id}"
            )
        )

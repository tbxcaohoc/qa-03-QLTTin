import uuid
from django.db import models
from django.db.models import Q
from evidence_files.constants import DocumentTemplateStatus
from evidence_files.models.shared_models import (
    EvidenceRequirement,
    Profile,
    StandardSetVersion,
)


class StoredFile(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    bucket = models.CharField(max_length=64, default="evidence_local")
    original_filename = models.CharField(max_length=255)
    storage_key = models.CharField(max_length=512, unique=True)
    mime_type = models.CharField(max_length=128)
    size_bytes = models.BigIntegerField()
    sha256_hash = models.CharField(max_length=64, db_index=True)
    uploaded_by = models.ForeignKey(
        Profile,
        on_delete=models.PROTECT,
        db_column="uploaded_by_id",
        related_name="uploaded_files",
        db_constraint=False,
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        managed = True
        db_table = "stored_file"
        ordering = ["-created_at"]


class DocumentTemplate(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    code = models.CharField(max_length=64, unique=True)
    name = models.CharField(max_length=255)
    description = models.TextField(null=True, blank=True)
    requirement = models.ForeignKey(
        EvidenceRequirement,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        db_column="requirement_id",
        related_name="document_templates",
        db_constraint=False,
    )
    file = models.ForeignKey(
        StoredFile,
        on_delete=models.PROTECT,
        db_column="file_id",
        related_name="document_templates",
    )
    schema_fields = models.JSONField(default=list, blank=True)
    standard_set_version = models.ForeignKey(
        StandardSetVersion,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        db_column="standard_set_version_id",
        related_name="document_templates",
        db_constraint=False,
    )
    status = models.CharField(
        max_length=32,
        choices=DocumentTemplateStatus.choices,
        default=DocumentTemplateStatus.DRAFT,
        db_index=True,
    )
    is_active = models.BooleanField(default=True)
    created_by = models.ForeignKey(
        Profile,
        on_delete=models.PROTECT,
        db_column="created_by_id",
        related_name="created_templates",
        db_constraint=False,
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        managed = True
        db_table = "document_template"
        ordering = ["code"]
        constraints = [
            models.CheckConstraint(
                condition=Q(
                    status__in=[
                        DocumentTemplateStatus.DRAFT,
                        DocumentTemplateStatus.APPROVED,
                        DocumentTemplateStatus.ARCHIVED,
                    ]
                ),
                name="ck_document_template_status",
            ),
        ]

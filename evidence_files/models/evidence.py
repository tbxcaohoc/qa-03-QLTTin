import uuid
from django.core.exceptions import ValidationError
from django.db import models
from django.db.models import Q
from evidence_files.constants import (
    DocEditSessionStatus,
    DuplicateCandidateStatus,
    EvidenceVersionSource,
    EvidenceVersionStatus,
)
from evidence_files.models.shared_models import (
    Box,
    Criterion,
    EvidenceRequirement,
    OrgUnit,
    Profile,
    StandardSetVersion,
    StorageLocation,
    TrainingProgram,
)
from evidence_files.models.stored_file import DocumentTemplate, StoredFile


class Evidence(models.Model):
    """
    evidence.code (Mã MC như H1.01.01.01):
    - Một requirement (evidence_requirement) có thể cần nhiều minh chứng (H1.01.01.01, H1.01.01.02)
      nên KHÔNG ép UNIQUE(program_id, requirement_id); chỉ tạo index thường (program_id, requirement_id).
    - Tạo index thường trên code và UNIQUE(program_id, code) để tránh trùng mã trong cùng CTĐT.
    """

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    code = models.CharField(max_length=64, db_index=True)
    title = models.CharField(max_length=500)
    description = models.TextField(null=True, blank=True)
    program = models.ForeignKey(
        TrainingProgram,
        on_delete=models.PROTECT,
        db_column="program_id",
        related_name="evidences",
        db_constraint=False,
    )
    requirement = models.ForeignKey(
        EvidenceRequirement,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        db_column="requirement_id",
        related_name="primary_evidences",
        db_constraint=False,
    )
    standard_set_version = models.ForeignKey(
        StandardSetVersion,
        on_delete=models.PROTECT,
        db_column="standard_set_version_id",
        related_name="evidences",
        db_constraint=False,
    )
    org_unit = models.ForeignKey(
        OrgUnit,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        db_column="org_unit_id",
        related_name="evidences",
        db_constraint=False,
    )
    owner = models.ForeignKey(
        Profile,
        on_delete=models.PROTECT,
        db_column="owner_id",
        related_name="owned_evidences",
        db_constraint=False,
    )
    storage_location = models.ForeignKey(
        StorageLocation,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        db_column="storage_location_id",
        related_name="evidences",
        db_constraint=False,
    )
    box = models.ForeignKey(
        Box,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        db_column="box_id",
        related_name="evidences",
        db_constraint=False,
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        managed = True
        db_table = "evidence"
        ordering = ["code"]
        indexes = [
            models.Index(fields=["program", "requirement"], name="ix_evidence_program_req"),
            models.Index(fields=["code"], name="ix_evidence_code"),
        ]
        constraints = [
            models.UniqueConstraint(
                fields=["program", "code"],
                name="uq_evidence_program_code",
            )
        ]


class EvidenceLink(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    evidence = models.ForeignKey(
        Evidence,
        on_delete=models.CASCADE,
        db_column="evidence_id",
        related_name="links",
    )
    criterion = models.ForeignKey(
        Criterion,
        on_delete=models.PROTECT,
        db_column="criterion_id",
        related_name="evidence_links",
        db_constraint=False,
    )
    evidence_requirement = models.ForeignKey(
        EvidenceRequirement,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        db_column="evidence_requirement_id",
        related_name="evidence_links",
        db_constraint=False,
    )
    is_primary = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        managed = True
        db_table = "evidence_link"
        constraints = [
            models.UniqueConstraint(
                fields=["evidence", "criterion", "evidence_requirement"],
                name="uq_evidence_link_triplet",
            )
        ]


class EvidenceVersion(models.Model):
    """
    Cột bổ sung tối thiểu (an toàn default/null=True):
    - status (default='DRAFT'): quản lý vòng đời phê duyệt chuẩn QEMS.
    - file_sha256 (default='', index): đối chiếu trùng lặp SHA-256 giữa docx_file/pdf_file chính.
    - source (default='UPLOAD'): truy vết nguồn gốc phiên bản ∈ {TEMPLATE, EDITOR, UPLOAD, RESTORE}.
    """

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    evidence = models.ForeignKey(
        Evidence,
        on_delete=models.CASCADE,
        db_column="evidence_id",
        related_name="versions",
    )
    version_no = models.PositiveIntegerField()
    language_code = models.CharField(max_length=16, default="vi", db_index=True)
    docx_file = models.ForeignKey(
        StoredFile,
        null=True,
        blank=True,
        on_delete=models.PROTECT,
        db_column="docx_file_id",
        related_name="docx_evidence_versions",
    )
    pdf_file = models.ForeignKey(
        StoredFile,
        null=True,
        blank=True,
        on_delete=models.PROTECT,
        db_column="pdf_file_id",
        related_name="pdf_evidence_versions",
    )
    template = models.ForeignKey(
        DocumentTemplate,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        db_column="template_id",
        related_name="generated_versions",
    )
    status = models.CharField(
        max_length=32,
        choices=EvidenceVersionStatus.choices,
        default=EvidenceVersionStatus.DRAFT,
        db_index=True,
    )
    file_sha256 = models.CharField(max_length=64, default="", db_index=True)
    source = models.CharField(
        max_length=16,
        choices=EvidenceVersionSource.choices,
        default=EvidenceVersionSource.UPLOAD,
    )
    change_note = models.TextField(null=True, blank=True)
    format_check_json = models.JSONField(null=True, blank=True)
    format_score = models.PositiveSmallIntegerField(null=True, blank=True)
    created_by = models.ForeignKey(
        Profile,
        on_delete=models.PROTECT,
        db_column="created_by_id",
        related_name="created_evidence_versions",
        db_constraint=False,
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    def clean(self) -> None:
        if not self.docx_file_id and not self.pdf_file_id:
            raise ValidationError("EvidenceVersion phải gắn ít nhất docx_file hoặc pdf_file.")

    class Meta:
        managed = True
        db_table = "evidence_version"
        ordering = ["-version_no"]
        constraints = [
            models.UniqueConstraint(
                fields=["evidence", "version_no"],
                name="uq_evidence_version_number",
            ),
            models.CheckConstraint(
                condition=Q(
                    status__in=[
                        EvidenceVersionStatus.DRAFT,
                        EvidenceVersionStatus.SUBMITTED,
                        EvidenceVersionStatus.APPROVED,
                        EvidenceVersionStatus.SUPERSEDED,
                        EvidenceVersionStatus.REJECTED,
                    ]
                ),
                name="ck_evidence_version_status",
            ),
            models.CheckConstraint(
                condition=Q(
                    source__in=[
                        EvidenceVersionSource.TEMPLATE,
                        EvidenceVersionSource.EDITOR,
                        EvidenceVersionSource.UPLOAD,
                        EvidenceVersionSource.RESTORE,
                        EvidenceVersionSource.AUTOFIX,
                    ]
                ),
                name="ck_evidence_version_source",
            ),
        ]


class EvidenceCurrentVersion(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    evidence = models.ForeignKey(
        Evidence,
        on_delete=models.CASCADE,
        db_column="evidence_id",
        related_name="current_version_pointers",
    )
    language_code = models.CharField(max_length=16, default="vi")
    current_version = models.ForeignKey(
        EvidenceVersion,
        on_delete=models.PROTECT,
        db_column="current_version_id",
        related_name="as_current_pointer",
    )
    updated_by = models.ForeignKey(
        Profile,
        on_delete=models.PROTECT,
        db_column="updated_by_id",
        related_name="updated_current_versions",
        db_constraint=False,
    )
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        managed = True
        db_table = "evidence_current_version"
        constraints = [
            models.UniqueConstraint(
                fields=["evidence", "language_code"],
                name="uq_evidence_current_version_lang",
            )
        ]


class DocEditSession(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    version = models.ForeignKey(
        EvidenceVersion,
        on_delete=models.CASCADE,
        db_column="version_id",
        related_name="edit_sessions",
    )
    document_key = models.CharField(max_length=128, db_index=True)
    editor = models.ForeignKey(
        Profile,
        on_delete=models.PROTECT,
        db_column="editor_id",
        related_name="doc_edit_sessions",
        db_constraint=False,
    )
    status = models.CharField(
        max_length=16,
        choices=DocEditSessionStatus.choices,
        default=DocEditSessionStatus.OPENED,
        db_index=True,
    )
    callback_url = models.CharField(max_length=512, null=True, blank=True)
    started_at = models.DateTimeField(auto_now_add=True)
    last_seen_at = models.DateTimeField(null=True, blank=True, db_index=True)
    ended_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        managed = True
        db_table = "doc_edit_session"
        ordering = ["-started_at"]
        indexes = [
            models.Index(fields=["version", "started_at"], name="ix_doc_edit_session_ver_start"),
        ]
        constraints = [
            models.CheckConstraint(
                condition=Q(
                    status__in=[
                        DocEditSessionStatus.OPENED,
                        DocEditSessionStatus.SAVED,
                        DocEditSessionStatus.ABORTED,
                    ]
                ),
                name="ck_doc_edit_session_status",
            ),
            models.UniqueConstraint(
                fields=["document_key"],
                condition=Q(
                    status__in=[
                        DocEditSessionStatus.OPENED,
                        DocEditSessionStatus.SAVED,
                    ]
                ),
                name="uq_doc_edit_session_active_key",
            ),
        ]


class EvidenceDuplicateCandidate(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    evidence_version = models.ForeignKey(
        EvidenceVersion,
        on_delete=models.CASCADE,
        db_column="evidence_version_id",
        related_name="duplicate_candidates",
    )
    matched_version = models.ForeignKey(
        EvidenceVersion,
        on_delete=models.CASCADE,
        db_column="matched_version_id",
        related_name="matched_by_duplicates",
    )
    sha256_hash = models.CharField(max_length=64, db_index=True)
    similarity_score = models.DecimalField(max_digits=5, decimal_places=4, default=1.0000)
    reason = models.CharField(max_length=64, default="SAME_SHA256")
    status = models.CharField(
        max_length=32,
        choices=DuplicateCandidateStatus.choices,
        default=DuplicateCandidateStatus.PENDING,
        db_index=True,
    )
    detected_at = models.DateTimeField(auto_now_add=True)
    resolved_by = models.ForeignKey(
        Profile,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        db_column="resolved_by_id",
        related_name="resolved_duplicates",
        db_constraint=False,
    )
    resolved_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        managed = True
        db_table = "evidence_duplicate_candidate"
        constraints = [
            models.UniqueConstraint(
                fields=["evidence_version", "matched_version"],
                name="uq_duplicate_candidate_pair",
            )
        ]


class EvidenceDraft(models.Model):
    """Lưu nháp dữ liệu có cấu trúc DraftData (JSON) cho quá trình soạn thảo NĐ 30/2020."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    evidence = models.ForeignKey(
        Evidence,
        on_delete=models.CASCADE,
        db_column="evidence_id",
        related_name="drafts",
    )
    doc_type = models.CharField(max_length=16, default="CV")
    draft_json = models.JSONField(default=dict)
    created_by = models.ForeignKey(
        Profile,
        on_delete=models.PROTECT,
        db_column="created_by_id",
        related_name="created_evidence_drafts",
        db_constraint=False,
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        managed = True
        db_table = "evidence_draft"
        ordering = ["-updated_at", "-created_at"]
        indexes = [
            models.Index(fields=["evidence", "-updated_at"], name="ix_evidence_draft_ev_upd"),
        ]


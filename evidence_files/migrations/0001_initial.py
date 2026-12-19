import uuid
from django.db import migrations, models
import django.db.models.deletion


class Migration(migrations.Migration):
    """
    Migration 0001 — Chỉ tạo 8 bảng nhóm D + E (managed=True).
    Tuyệt đối không tạo/sửa bảng phân hệ khác (managed=False), không DROP/TRUNCATE.
    """

    initial = True

    dependencies = []

    operations = [
        migrations.CreateModel(
            name="StoredFile",
            fields=[
                ("id", models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ("original_filename", models.CharField(max_length=255)),
                ("storage_key", models.CharField(max_length=512, unique=True)),
                ("mime_type", models.CharField(max_length=128)),
                ("size_bytes", models.BigIntegerField()),
                ("sha256_hash", models.CharField(db_index=True, max_length=64)),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                (
                    "uploaded_by",
                    models.ForeignKey(
                        db_column="uploaded_by_id",
                        db_constraint=False,
                        on_delete=django.db.models.deletion.PROTECT,
                        related_name="uploaded_files",
                        to="evidence_files.profile",
                    ),
                ),
            ],
            options={"db_table": "stored_file", "managed": True, "ordering": ["-created_at"]},
        ),
        migrations.CreateModel(
            name="DocumentTemplate",
            fields=[
                ("id", models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ("code", models.CharField(max_length=64, unique=True)),
                ("name", models.CharField(max_length=255)),
                ("description", models.TextField(blank=True, null=True)),
                ("schema_fields", models.JSONField(blank=True, default=list)),
                (
                    "status",
                    models.CharField(
                        choices=[("DRAFT", "Bản nháp"), ("APPROVED", "Đã phê duyệt"), ("ARCHIVED", "Đã lưu trữ")],
                        db_index=True,
                        default="DRAFT",
                        max_length=32,
                    ),
                ),
                ("is_active", models.BooleanField(default=True)),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                ("updated_at", models.DateTimeField(auto_now=True)),
                (
                    "created_by",
                    models.ForeignKey(
                        db_column="created_by_id",
                        db_constraint=False,
                        on_delete=django.db.models.deletion.PROTECT,
                        related_name="created_templates",
                        to="evidence_files.profile",
                    ),
                ),
                (
                    "file",
                    models.ForeignKey(
                        db_column="file_id",
                        on_delete=django.db.models.deletion.PROTECT,
                        related_name="document_templates",
                        to="evidence_files.storedfile",
                    ),
                ),
                (
                    "requirement",
                    models.ForeignKey(
                        blank=True,
                        db_column="requirement_id",
                        db_constraint=False,
                        null=True,
                        on_delete=django.db.models.deletion.SET_NULL,
                        related_name="document_templates",
                        to="evidence_files.evidencerequirement",
                    ),
                ),
                (
                    "standard_set_version",
                    models.ForeignKey(
                        blank=True,
                        db_column="standard_set_version_id",
                        db_constraint=False,
                        null=True,
                        on_delete=django.db.models.deletion.SET_NULL,
                        related_name="document_templates",
                        to="evidence_files.standardsetversion",
                    ),
                ),
            ],
            options={"db_table": "document_template", "managed": True, "ordering": ["code"]},
        ),
        migrations.CreateModel(
            name="Evidence",
            fields=[
                ("id", models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ("code", models.CharField(db_index=True, max_length=64)),
                ("title", models.CharField(max_length=500)),
                ("description", models.TextField(blank=True, null=True)),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                ("updated_at", models.DateTimeField(auto_now=True)),
                (
                    "box",
                    models.ForeignKey(
                        blank=True,
                        db_column="box_id",
                        db_constraint=False,
                        null=True,
                        on_delete=django.db.models.deletion.SET_NULL,
                        related_name="evidences",
                        to="evidence_files.box",
                    ),
                ),
                (
                    "org_unit",
                    models.ForeignKey(
                        blank=True,
                        db_column="org_unit_id",
                        db_constraint=False,
                        null=True,
                        on_delete=django.db.models.deletion.SET_NULL,
                        related_name="evidences",
                        to="evidence_files.orgunit",
                    ),
                ),
                (
                    "owner",
                    models.ForeignKey(
                        db_column="owner_id",
                        db_constraint=False,
                        on_delete=django.db.models.deletion.PROTECT,
                        related_name="owned_evidences",
                        to="evidence_files.profile",
                    ),
                ),
                (
                    "program",
                    models.ForeignKey(
                        db_column="program_id",
                        db_constraint=False,
                        on_delete=django.db.models.deletion.PROTECT,
                        related_name="evidences",
                        to="evidence_files.trainingprogram",
                    ),
                ),
                (
                    "requirement",
                    models.ForeignKey(
                        blank=True,
                        db_column="requirement_id",
                        db_constraint=False,
                        null=True,
                        on_delete=django.db.models.deletion.SET_NULL,
                        related_name="primary_evidences",
                        to="evidence_files.evidencerequirement",
                    ),
                ),
                (
                    "standard_set_version",
                    models.ForeignKey(
                        db_column="standard_set_version_id",
                        db_constraint=False,
                        on_delete=django.db.models.deletion.PROTECT,
                        related_name="evidences",
                        to="evidence_files.standardsetversion",
                    ),
                ),
                (
                    "storage_location",
                    models.ForeignKey(
                        blank=True,
                        db_column="storage_location_id",
                        db_constraint=False,
                        null=True,
                        on_delete=django.db.models.deletion.SET_NULL,
                        related_name="evidences",
                        to="evidence_files.storagelocation",
                    ),
                ),
            ],
            options={"db_table": "evidence", "managed": True, "ordering": ["code"]},
        ),
        migrations.CreateModel(
            name="EvidenceVersion",
            fields=[
                ("id", models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ("version_no", models.PositiveIntegerField()),
                ("language_code", models.CharField(db_index=True, default="vi", max_length=16)),
                (
                    "status",
                    models.CharField(
                        choices=[
                            ("DRAFT", "Đang soạn"),
                            ("SUBMITTED", "Chờ phê duyệt"),
                            ("APPROVED", "Đã phê duyệt"),
                            ("SUPERSEDED", "Đã thay thế"),
                            ("REJECTED", "Từ chối"),
                        ],
                        db_index=True,
                        default="DRAFT",
                        max_length=32,
                    ),
                ),
                ("file_sha256", models.CharField(db_index=True, default="", max_length=64)),
                (
                    "source",
                    models.CharField(
                        choices=[
                            ("TEMPLATE", "Tạo từ mẫu DOCX"),
                            ("EDITOR", "Biên tập OnlyOffice"),
                            ("UPLOAD", "Tải lên tập tin ngoài"),
                            ("RESTORE", "Khôi phục phiên bản cũ"),
                        ],
                        default="UPLOAD",
                        max_length=16,
                    ),
                ),
                ("change_note", models.TextField(blank=True, null=True)),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                ("updated_at", models.DateTimeField(auto_now=True)),
                (
                    "created_by",
                    models.ForeignKey(
                        db_column="created_by_id",
                        db_constraint=False,
                        on_delete=django.db.models.deletion.PROTECT,
                        related_name="created_evidence_versions",
                        to="evidence_files.profile",
                    ),
                ),
                (
                    "docx_file",
                    models.ForeignKey(
                        blank=True,
                        db_column="docx_file_id",
                        null=True,
                        on_delete=django.db.models.deletion.PROTECT,
                        related_name="docx_evidence_versions",
                        to="evidence_files.storedfile",
                    ),
                ),
                (
                    "evidence",
                    models.ForeignKey(
                        db_column="evidence_id",
                        on_delete=django.db.models.deletion.CASCADE,
                        related_name="versions",
                        to="evidence_files.evidence",
                    ),
                ),
                (
                    "pdf_file",
                    models.ForeignKey(
                        blank=True,
                        db_column="pdf_file_id",
                        null=True,
                        on_delete=django.db.models.deletion.PROTECT,
                        related_name="pdf_evidence_versions",
                        to="evidence_files.storedfile",
                    ),
                ),
                (
                    "template",
                    models.ForeignKey(
                        blank=True,
                        db_column="template_id",
                        null=True,
                        on_delete=django.db.models.deletion.SET_NULL,
                        related_name="generated_versions",
                        to="evidence_files.documenttemplate",
                    ),
                ),
            ],
            options={"db_table": "evidence_version", "managed": True, "ordering": ["-version_no"]},
        ),
        migrations.CreateModel(
            name="EvidenceLink",
            fields=[
                ("id", models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ("is_primary", models.BooleanField(default=True)),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                (
                    "criterion",
                    models.ForeignKey(
                        db_column="criterion_id",
                        db_constraint=False,
                        on_delete=django.db.models.deletion.PROTECT,
                        related_name="evidence_links",
                        to="evidence_files.criterion",
                    ),
                ),
                (
                    "evidence",
                    models.ForeignKey(
                        db_column="evidence_id",
                        on_delete=django.db.models.deletion.CASCADE,
                        related_name="links",
                        to="evidence_files.evidence",
                    ),
                ),
                (
                    "evidence_requirement",
                    models.ForeignKey(
                        blank=True,
                        db_column="evidence_requirement_id",
                        db_constraint=False,
                        null=True,
                        on_delete=django.db.models.deletion.SET_NULL,
                        related_name="evidence_links",
                        to="evidence_files.evidencerequirement",
                    ),
                ),
            ],
            options={"db_table": "evidence_link", "managed": True},
        ),
        migrations.CreateModel(
            name="EvidenceCurrentVersion",
            fields=[
                ("id", models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ("language_code", models.CharField(default="vi", max_length=16)),
                ("updated_at", models.DateTimeField(auto_now=True)),
                (
                    "current_version",
                    models.ForeignKey(
                        db_column="current_version_id",
                        on_delete=django.db.models.deletion.PROTECT,
                        related_name="as_current_pointer",
                        to="evidence_files.evidenceversion",
                    ),
                ),
                (
                    "evidence",
                    models.ForeignKey(
                        db_column="evidence_id",
                        on_delete=django.db.models.deletion.CASCADE,
                        related_name="current_version_pointers",
                        to="evidence_files.evidence",
                    ),
                ),
                (
                    "updated_by",
                    models.ForeignKey(
                        db_column="updated_by_id",
                        db_constraint=False,
                        on_delete=django.db.models.deletion.PROTECT,
                        related_name="updated_current_versions",
                        to="evidence_files.profile",
                    ),
                ),
            ],
            options={"db_table": "evidence_current_version", "managed": True},
        ),
        migrations.CreateModel(
            name="DocEditSession",
            fields=[
                ("id", models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ("document_key", models.CharField(max_length=128, unique=True)),
                (
                    "status",
                    models.CharField(
                        choices=[("OPENED", "Đang mở biên tập"), ("SAVED", "Đã lưu phiên bản"), ("ABORTED", "Đã hủy")],
                        db_index=True,
                        default="OPENED",
                        max_length=16,
                    ),
                ),
                ("callback_url", models.CharField(blank=True, max_length=512, null=True)),
                ("started_at", models.DateTimeField(auto_now_add=True)),
                ("ended_at", models.DateTimeField(blank=True, null=True)),
                (
                    "editor",
                    models.ForeignKey(
                        db_column="editor_id",
                        db_constraint=False,
                        on_delete=django.db.models.deletion.PROTECT,
                        related_name="doc_edit_sessions",
                        to="evidence_files.profile",
                    ),
                ),
                (
                    "version",
                    models.ForeignKey(
                        db_column="version_id",
                        on_delete=django.db.models.deletion.CASCADE,
                        related_name="edit_sessions",
                        to="evidence_files.evidenceversion",
                    ),
                ),
            ],
            options={"db_table": "doc_edit_session", "managed": True, "ordering": ["-started_at"]},
        ),
        migrations.CreateModel(
            name="EvidenceDuplicateCandidate",
            fields=[
                ("id", models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ("sha256_hash", models.CharField(db_index=True, max_length=64)),
                ("similarity_score", models.DecimalField(decimal_places=4, default=1.0, max_digits=5)),
                (
                    "status",
                    models.CharField(
                        choices=[("PENDING", "Chờ kiểm tra"), ("CONFIRMED", "Xác nhận trùng"), ("DISMISSED", "Bỏ qua")],
                        db_index=True,
                        default="PENDING",
                        max_length=32,
                    ),
                ),
                ("detected_at", models.DateTimeField(auto_now_add=True)),
                ("resolved_at", models.DateTimeField(blank=True, null=True)),
                (
                    "evidence_version",
                    models.ForeignKey(
                        db_column="evidence_version_id",
                        on_delete=django.db.models.deletion.CASCADE,
                        related_name="duplicate_candidates",
                        to="evidence_files.evidenceversion",
                    ),
                ),
                (
                    "matched_version",
                    models.ForeignKey(
                        db_column="matched_version_id",
                        on_delete=django.db.models.deletion.CASCADE,
                        related_name="matched_by_duplicates",
                        to="evidence_files.evidenceversion",
                    ),
                ),
                (
                    "resolved_by",
                    models.ForeignKey(
                        blank=True,
                        db_column="resolved_by_id",
                        db_constraint=False,
                        null=True,
                        on_delete=django.db.models.deletion.SET_NULL,
                        related_name="resolved_duplicates",
                        to="evidence_files.profile",
                    ),
                ),
            ],
            options={"db_table": "evidence_duplicate_candidate", "managed": True},
        ),
    ]

import uuid
from django.db import migrations, models
import django.db.models.deletion


class Migration(migrations.Migration):
    """Migration 0007 — Thêm bảng evidence_draft lưu nháp DraftData JSON theo NĐ 30/2020."""

    dependencies = [
        ("evidence_files", "0006_evidence_version_nd30_compliance"),
    ]

    operations = [
        migrations.CreateModel(
            name="EvidenceDraft",
            fields=[
                ("id", models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ("doc_type", models.CharField(default="CV", max_length=16)),
                ("draft_json", models.JSONField(default=dict)),
                (
                    "created_by",
                    models.ForeignKey(
                        db_column="created_by_id",
                        db_constraint=False,
                        on_delete=django.db.models.deletion.PROTECT,
                        related_name="created_evidence_drafts",
                        to="evidence_files.profile",
                    ),
                ),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                ("updated_at", models.DateTimeField(auto_now=True)),
                (
                    "evidence",
                    models.ForeignKey(
                        db_column="evidence_id",
                        on_delete=django.db.models.deletion.CASCADE,
                        related_name="drafts",
                        to="evidence_files.evidence",
                    ),
                ),
            ],
            options={
                "db_table": "evidence_draft",
                "ordering": ["-updated_at", "-created_at"],
                "managed": True,
            },
        ),
        migrations.AddIndex(
            model_name="evidencedraft",
            index=models.Index(fields=["evidence", "-updated_at"], name="ix_evidence_draft_ev_upd"),
        ),
    ]

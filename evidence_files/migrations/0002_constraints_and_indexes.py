from django.db import migrations, models
from django.db.models import Q


class Migration(migrations.Migration):
    """
    Migration 0002 — Thêm toàn bộ ràng buộc UNIQUE, CHECK và INDEX cho nhóm D + E.
    Downgrade (migrate evidence_files 0001) chỉ drop các constraint/index do migration này tạo,
    tuyệt đối không DROP TABLE hay TRUNCATE dữ liệu.
    """

    dependencies = [
        ("evidence_files", "0001_initial"),
    ]

    operations = [
        migrations.AddConstraint(
            model_name="documenttemplate",
            constraint=models.CheckConstraint(
                condition=Q(status__in=["DRAFT", "APPROVED", "ARCHIVED"]),
                name="ck_document_template_status",
            ),
        ),
        migrations.AddIndex(
            model_name="evidence",
            index=models.Index(fields=["program", "requirement"], name="ix_evidence_program_req"),
        ),
        migrations.AddIndex(
            model_name="evidence",
            index=models.Index(fields=["code"], name="ix_evidence_code"),
        ),
        migrations.AddConstraint(
            model_name="evidence",
            constraint=models.UniqueConstraint(
                fields=("program", "code"),
                name="uq_evidence_program_code",
            ),
        ),
        migrations.AddConstraint(
            model_name="evidencelink",
            constraint=models.UniqueConstraint(
                fields=("evidence", "criterion", "evidence_requirement"),
                name="uq_evidence_link_triplet",
            ),
        ),
        migrations.AddConstraint(
            model_name="evidenceversion",
            constraint=models.UniqueConstraint(
                fields=("evidence", "version_no"),
                name="uq_evidence_version_number",
            ),
        ),
        migrations.AddConstraint(
            model_name="evidenceversion",
            constraint=models.CheckConstraint(
                condition=Q(status__in=["DRAFT", "SUBMITTED", "APPROVED", "SUPERSEDED", "REJECTED"]),
                name="ck_evidence_version_status",
            ),
        ),
        migrations.AddConstraint(
            model_name="evidenceversion",
            constraint=models.CheckConstraint(
                condition=Q(source__in=["TEMPLATE", "EDITOR", "UPLOAD", "RESTORE"]),
                name="ck_evidence_version_source",
            ),
        ),
        migrations.AddConstraint(
            model_name="evidencecurrentversion",
            constraint=models.UniqueConstraint(
                fields=("evidence", "language_code"),
                name="uq_evidence_current_version_lang",
            ),
        ),
        migrations.AddIndex(
            model_name="doceditsession",
            index=models.Index(fields=["version", "started_at"], name="ix_doc_edit_session_ver_start"),
        ),
        migrations.AddConstraint(
            model_name="doceditsession",
            constraint=models.CheckConstraint(
                condition=Q(status__in=["OPENED", "SAVED", "ABORTED"]),
                name="ck_doc_edit_session_status",
            ),
        ),
        migrations.AddConstraint(
            model_name="evidenceduplicatecandidate",
            constraint=models.UniqueConstraint(
                fields=("evidence_version", "matched_version"),
                name="uq_duplicate_candidate_pair",
            ),
        ),
    ]

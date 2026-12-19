from django.db import migrations, models
from django.db.models import Q

from evidence_files.constants import EvidenceVersionSource


class Migration(migrations.Migration):
    """
    Migration an toàn (nhóm D/E): bổ sung format_check_json, format_score
    trên evidence_version và cho phép source='AUTOFIX'.
    """

    dependencies = [
        ("evidence_files", "0005_duplicate_candidate_reason"),
    ]

    operations = [
        migrations.AddField(
            model_name="evidenceversion",
            name="format_check_json",
            field=models.JSONField(blank=True, null=True),
        ),
        migrations.AddField(
            model_name="evidenceversion",
            name="format_score",
            field=models.PositiveSmallIntegerField(blank=True, null=True),
        ),
        migrations.RemoveConstraint(
            model_name="evidenceversion",
            name="ck_evidence_version_source",
        ),
        migrations.AddConstraint(
            model_name="evidenceversion",
            constraint=models.CheckConstraint(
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
        ),
    ]

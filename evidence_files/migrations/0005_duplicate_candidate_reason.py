from django.db import migrations, models


class Migration(migrations.Migration):
    """
    Migration an toàn (nhóm E): bổ sung cột reason (default='SAME_SHA256') cho evidence_duplicate_candidate.
    """

    dependencies = [
        ("evidence_files", "0004_doc_edit_session_last_seen_at"),
    ]

    operations = [
        migrations.AddField(
            model_name="evidenceduplicatecandidate",
            name="reason",
            field=models.CharField(default="SAME_SHA256", max_length=64),
        ),
    ]

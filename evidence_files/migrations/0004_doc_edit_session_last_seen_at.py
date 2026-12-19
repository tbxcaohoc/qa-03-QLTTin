from django.db import migrations, models
from django.db.models import Q


class Migration(migrations.Migration):
    """
    Migration an toàn (nhóm E):
    - ALTER tối thiểu thêm last_seen_at (null=True) vào doc_edit_session cho heartbeat 15 phút.
    - Chuyển unique toàn cục trên document_key sang partial unique (status IN ('OPENED','SAVED'))
      để session hết hạn (ABORTED) được giữ lại lịch sử và không chặn người khác mở lại.
    """

    dependencies = [
        ("evidence_files", "0003_stored_file_bucket"),
    ]

    operations = [
        migrations.AddField(
            model_name="doceditsession",
            name="last_seen_at",
            field=models.DateTimeField(blank=True, db_index=True, null=True),
        ),
        migrations.AlterField(
            model_name="doceditsession",
            name="document_key",
            field=models.CharField(db_index=True, max_length=128),
        ),
        migrations.AddConstraint(
            model_name="doceditsession",
            constraint=models.UniqueConstraint(
                condition=Q(status__in=["OPENED", "SAVED"]),
                fields=("document_key",),
                name="uq_doc_edit_session_active_key",
            ),
        ),
    ]

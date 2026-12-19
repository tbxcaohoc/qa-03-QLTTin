from django.db import migrations, models


class Migration(migrations.Migration):
    """
    Migration an toàn: thêm cột bucket vào stored_file với default='evidence_local'.
    Không DROP/TRUNCATE, không chạm bảng phân hệ khác.
    """

    dependencies = [
        ("evidence_files", "0002_constraints_and_indexes"),
    ]

    operations = [
        migrations.AddField(
            model_name="storedfile",
            name="bucket",
            field=models.CharField(default="evidence_local", max_length=64),
        ),
    ]

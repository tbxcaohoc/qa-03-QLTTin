import uuid
from django.db import models


class OrgUnit(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    code = models.CharField(max_length=64, unique=True)
    name = models.CharField(max_length=255)
    parent = models.ForeignKey(
        "self",
        null=True,
        blank=True,
        on_delete=models.DO_NOTHING,
        db_column="parent_id",
    )

    class Meta:
        managed = False
        db_table = "org_unit"


class Profile(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user_id = models.UUIDField(unique=True)
    full_name = models.CharField(max_length=255)
    email = models.EmailField(unique=True)
    org_unit = models.ForeignKey(
        OrgUnit,
        null=True,
        blank=True,
        on_delete=models.DO_NOTHING,
        db_column="org_unit_id",
    )
    is_active = models.BooleanField(default=True)

    class Meta:
        managed = False
        db_table = "profiles"


class Role(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    code = models.CharField(max_length=64, unique=True)
    name = models.CharField(max_length=128)

    class Meta:
        managed = False
        db_table = "roles"


class UserRole(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    profile = models.ForeignKey(
        Profile,
        on_delete=models.DO_NOTHING,
        db_column="profile_id",
        related_name="user_roles",
    )
    role = models.ForeignKey(
        Role,
        on_delete=models.DO_NOTHING,
        db_column="role_id",
        related_name="role_assignments",
    )
    org_unit = models.ForeignKey(
        OrgUnit,
        null=True,
        blank=True,
        on_delete=models.DO_NOTHING,
        db_column="org_unit_id",
    )

    class Meta:
        managed = False
        db_table = "user_roles"


class Major(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    code = models.CharField(max_length=64, unique=True)
    name = models.CharField(max_length=255)
    education_level = models.CharField(max_length=64)

    class Meta:
        managed = False
        db_table = "major"


class TrainingProgram(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    code = models.CharField(max_length=64, unique=True)
    name = models.CharField(max_length=255)
    major = models.ForeignKey(
        Major,
        on_delete=models.DO_NOTHING,
        db_column="major_id",
        related_name="training_programs",
    )
    org_unit = models.ForeignKey(
        OrgUnit,
        null=True,
        blank=True,
        on_delete=models.DO_NOTHING,
        db_column="org_unit_id",
    )

    class Meta:
        managed = False
        db_table = "training_program"


class StandardSetVersion(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    code = models.CharField(max_length=64, unique=True)
    name = models.CharField(max_length=255)
    version_label = models.CharField(max_length=64)
    education_level = models.CharField(max_length=64)
    is_active = models.BooleanField(default=True)

    class Meta:
        managed = False
        db_table = "standard_set_version"


class Standard(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    standard_set_version = models.ForeignKey(
        StandardSetVersion,
        on_delete=models.DO_NOTHING,
        db_column="standard_set_version_id",
        related_name="standards",
    )
    code = models.CharField(max_length=64)
    name = models.CharField(max_length=255)
    sort_order = models.IntegerField(default=0)

    class Meta:
        managed = False
        db_table = "standard"


class Criterion(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    standard = models.ForeignKey(
        Standard,
        on_delete=models.DO_NOTHING,
        db_column="standard_id",
        related_name="criteria",
    )
    code = models.CharField(max_length=64)
    name = models.CharField(max_length=255)
    sort_order = models.IntegerField(default=0)

    class Meta:
        managed = False
        db_table = "criterion"


class EvidenceRequirement(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    criterion = models.ForeignKey(
        Criterion,
        on_delete=models.DO_NOTHING,
        db_column="criterion_id",
        related_name="evidence_requirements",
    )
    code = models.CharField(max_length=64)
    title = models.CharField(max_length=255)
    is_mandatory = models.BooleanField(default=True)

    class Meta:
        managed = False
        db_table = "evidence_requirement"


class StorageLocation(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    code = models.CharField(max_length=64, unique=True)
    name = models.CharField(max_length=255)
    org_unit = models.ForeignKey(
        OrgUnit,
        null=True,
        blank=True,
        on_delete=models.DO_NOTHING,
        db_column="org_unit_id",
    )

    class Meta:
        managed = False
        db_table = "storage_location"


class Box(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    storage_location = models.ForeignKey(
        StorageLocation,
        on_delete=models.DO_NOTHING,
        db_column="storage_location_id",
        related_name="boxes",
    )
    code = models.CharField(max_length=64, unique=True)
    label = models.CharField(max_length=255)

    class Meta:
        managed = False
        db_table = "box"


class ApprovalEvent(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    entity_type = models.CharField(max_length=64)
    entity_id = models.UUIDField()
    action = models.CharField(max_length=32, default="")
    from_status = models.CharField(max_length=32, null=True, blank=True)
    to_status = models.CharField(max_length=32)
    actor = models.ForeignKey(
        Profile,
        on_delete=models.DO_NOTHING,
        db_column="actor_id",
    )
    comment = models.TextField(null=True, blank=True)
    new_values = models.JSONField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        managed = False
        db_table = "approval_event"


class AuditLog(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    actor = models.ForeignKey(
        Profile,
        null=True,
        blank=True,
        on_delete=models.DO_NOTHING,
        db_column="actor_id",
    )
    action = models.CharField(max_length=128)
    table_name = models.CharField(max_length=128)
    record_id = models.UUIDField()
    old_values = models.JSONField(null=True, blank=True)
    new_values = models.JSONField(null=True, blank=True)
    ip_address = models.GenericIPAddressField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        managed = False
        db_table = "audit_log"

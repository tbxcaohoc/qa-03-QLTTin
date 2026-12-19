import hashlib
import os
import sys
import uuid
import pytest
from django.db import connection
from evidence_files.constants import (
    DocumentTemplateStatus,
    EvidenceVersionSource,
    EvidenceVersionStatus,
)
from evidence_files.models import (
    DocumentTemplate,
    Evidence,
    EvidenceCurrentVersion,
    EvidenceLink,
    EvidenceVersion,
    StoredFile,
)


def pytest_configure(config):
    if "--keepdb" in sys.argv:
        raise pytest.UsageError(
            "Bị chặn vì an toàn CSDL dùng chung: cấm chạy --keepdb (dùng --reuse-db với test_<dbname> của pytest-django)."
        )


DEPENDENCY_SCHEMA_SQL = """
CREATE TABLE IF NOT EXISTS org_unit (
    id UUID PRIMARY KEY,
    code VARCHAR(64) UNIQUE NOT NULL,
    name VARCHAR(255) NOT NULL,
    parent_id UUID NULL REFERENCES org_unit(id)
);

CREATE TABLE IF NOT EXISTS profiles (
    id UUID PRIMARY KEY,
    user_id UUID UNIQUE NOT NULL,
    full_name VARCHAR(255) NOT NULL,
    email VARCHAR(254) UNIQUE NOT NULL,
    org_unit_id UUID NULL REFERENCES org_unit(id),
    is_active BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE IF NOT EXISTS roles (
    id UUID PRIMARY KEY,
    code VARCHAR(64) UNIQUE NOT NULL,
    name VARCHAR(128) NOT NULL
);

CREATE TABLE IF NOT EXISTS user_roles (
    id UUID PRIMARY KEY,
    profile_id UUID NOT NULL REFERENCES profiles(id),
    role_id UUID NOT NULL REFERENCES roles(id),
    org_unit_id UUID NULL REFERENCES org_unit(id)
);

CREATE TABLE IF NOT EXISTS major (
    id UUID PRIMARY KEY,
    code VARCHAR(64) UNIQUE NOT NULL,
    name VARCHAR(255) NOT NULL,
    education_level VARCHAR(64) NOT NULL
);

CREATE TABLE IF NOT EXISTS training_program (
    id UUID PRIMARY KEY,
    code VARCHAR(64) UNIQUE NOT NULL,
    name VARCHAR(255) NOT NULL,
    major_id UUID NOT NULL REFERENCES major(id),
    org_unit_id UUID NULL REFERENCES org_unit(id)
);

CREATE TABLE IF NOT EXISTS standard_set_version (
    id UUID PRIMARY KEY,
    code VARCHAR(64) UNIQUE NOT NULL,
    name VARCHAR(255) NOT NULL,
    version_label VARCHAR(64) NOT NULL,
    education_level VARCHAR(64) NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE IF NOT EXISTS standard (
    id UUID PRIMARY KEY,
    standard_set_version_id UUID NOT NULL REFERENCES standard_set_version(id),
    code VARCHAR(64) NOT NULL,
    name VARCHAR(255) NOT NULL,
    sort_order INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS criterion (
    id UUID PRIMARY KEY,
    standard_id UUID NOT NULL REFERENCES standard(id),
    code VARCHAR(64) NOT NULL,
    name VARCHAR(255) NOT NULL,
    sort_order INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS evidence_requirement (
    id UUID PRIMARY KEY,
    criterion_id UUID NOT NULL REFERENCES criterion(id),
    code VARCHAR(64) NOT NULL,
    title VARCHAR(255) NOT NULL,
    is_mandatory BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE IF NOT EXISTS storage_location (
    id UUID PRIMARY KEY,
    code VARCHAR(64) UNIQUE NOT NULL,
    name VARCHAR(255) NOT NULL,
    org_unit_id UUID NULL REFERENCES org_unit(id)
);

CREATE TABLE IF NOT EXISTS box (
    id UUID PRIMARY KEY,
    storage_location_id UUID NOT NULL REFERENCES storage_location(id),
    code VARCHAR(64) UNIQUE NOT NULL,
    label VARCHAR(255) NOT NULL
);

CREATE TABLE IF NOT EXISTS approval_event (
    id UUID PRIMARY KEY,
    entity_type VARCHAR(64) NOT NULL,
    entity_id UUID NOT NULL,
    action VARCHAR(32) NOT NULL DEFAULT '',
    from_status VARCHAR(32) NULL,
    to_status VARCHAR(32) NOT NULL,
    actor_id UUID NOT NULL REFERENCES profiles(id),
    comment TEXT NULL,
    new_values JSONB NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS audit_log (
    id UUID PRIMARY KEY,
    actor_id UUID NULL REFERENCES profiles(id),
    action VARCHAR(128) NOT NULL,
    table_name VARCHAR(128) NOT NULL,
    record_id UUID NOT NULL,
    old_values JSONB NULL,
    new_values JSONB NULL,
    ip_address INET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
"""


def _assert_safe_test_database() -> None:
    db_name = str(connection.settings_dict.get("NAME", ""))
    if not db_name.startswith("test_"):
        raise RuntimeError(
            f"An toàn CSDL dùng chung: từ chối chạy fixture trên CSDL không có tiền tố test_ ('{db_name}')."
        )


@pytest.fixture(scope="session")
def db_schema_dependencies(django_db_setup, django_db_blocker):
    """Chỉ CREATE TABLE IF NOT EXISTS cho bảng phụ thuộc (managed=False) khi USE_SHARED_SCHEMA=0."""
    if os.environ.get("USE_SHARED_SCHEMA", "0") == "1":
        return

    with django_db_blocker.unblock():
        _assert_safe_test_database()
        with connection.cursor() as cursor:
            cursor.execute(DEPENDENCY_SCHEMA_SQL)


@pytest.fixture
def sample_org_unit(db, db_schema_dependencies) -> dict:
    _assert_safe_test_database()
    org_id = uuid.uuid4()
    code = f"KHOA-CNTT-{org_id.hex[:6]}"
    name = "Khoa Công nghệ Thông tin"
    with connection.cursor() as cursor:
        cursor.execute(
            "INSERT INTO org_unit (id, code, name, parent_id) VALUES (%s, %s, %s, NULL)",
            [str(org_id), code, name],
        )
    return {"id": org_id, "code": code, "name": name}


@pytest.fixture
def sample_user(db, db_schema_dependencies, sample_org_unit) -> dict:
    _assert_safe_test_database()
    profile_id = uuid.uuid4()
    user_id = uuid.uuid4()
    role_id = uuid.uuid4()
    email = f"minhanh.{profile_id.hex[:6]}@qems.local"
    role_code = f"EVIDENCE_OWNER_{role_id.hex[:4]}"
    with connection.cursor() as cursor:
        cursor.execute(
            """
            INSERT INTO profiles (id, user_id, full_name, email, org_unit_id, is_active)
            VALUES (%s, %s, %s, %s, %s, TRUE)
            """,
            [str(profile_id), str(user_id), "Nguyễn Minh Anh", email, str(sample_org_unit["id"])],
        )
        cursor.execute(
            "INSERT INTO roles (id, code, name) VALUES (%s, %s, %s)",
            [str(role_id), role_code, "Phụ trách minh chứng"],
        )
        cursor.execute(
            "INSERT INTO user_roles (id, profile_id, role_id, org_unit_id) VALUES (%s, %s, %s, %s)",
            [str(uuid.uuid4()), str(profile_id), str(role_id), str(sample_org_unit["id"])],
        )
    return {
        "id": profile_id,
        "user_id": user_id,
        "full_name": "Nguyễn Minh Anh",
        "email": email,
        "org_unit_id": sample_org_unit["id"],
        "role_code": role_code,
    }


@pytest.fixture
def sample_user_no_perm(db, db_schema_dependencies) -> dict:
    _assert_safe_test_database()
    profile_id = uuid.uuid4()
    user_id = uuid.uuid4()
    email = f"noperm.{profile_id.hex[:6]}@qems.local"
    with connection.cursor() as cursor:
        cursor.execute(
            """
            INSERT INTO profiles (id, user_id, full_name, email, org_unit_id, is_active)
            VALUES (%s, %s, %s, %s, NULL, TRUE)
            """,
            [str(profile_id), str(user_id), "Tài khoản không quyền", email],
        )
    return {
        "id": profile_id,
        "user_id": user_id,
        "full_name": "Tài khoản không quyền",
        "email": email,
        "org_unit_id": None,
    }


@pytest.fixture
def sample_program(db, db_schema_dependencies, sample_org_unit) -> dict:
    _assert_safe_test_database()
    major_id = uuid.uuid4()
    program_id = uuid.uuid4()
    ssv_id = uuid.uuid4()
    suffix = program_id.hex[:6]
    with connection.cursor() as cursor:
        cursor.execute(
            "INSERT INTO major (id, code, name, education_level) VALUES (%s, %s, %s, %s)",
            [str(major_id), f"7480201-{suffix}", "Công nghệ thông tin", "Đại học"],
        )
        cursor.execute(
            """
            INSERT INTO training_program (id, code, name, major_id, org_unit_id)
            VALUES (%s, %s, %s, %s, %s)
            """,
            [
                str(program_id),
                f"CTDT-CNTT-{suffix}",
                "CTĐT Công nghệ thông tin 2024",
                str(major_id),
                str(sample_org_unit["id"]),
            ],
        )
        cursor.execute(
            """
            INSERT INTO standard_set_version (id, code, name, version_label, education_level, is_active)
            VALUES (%s, %s, %s, %s, %s, TRUE)
            """,
            [
                str(ssv_id),
                f"MOET-04-{suffix}",
                "Bộ tiêu chuẩn đánh giá CTĐT (TT 04/2016)",
                "v2016.1",
                "Đại học",
            ],
        )
    return {
        "major_id": major_id,
        "training_program_id": program_id,
        "standard_set_version_id": ssv_id,
    }


@pytest.fixture
def sample_requirement(db, db_schema_dependencies, sample_program) -> dict:
    _assert_safe_test_database()
    standard_id = uuid.uuid4()
    criterion_id = uuid.uuid4()
    requirement_id = uuid.uuid4()
    with connection.cursor() as cursor:
        cursor.execute(
            """
            INSERT INTO standard (id, standard_set_version_id, code, name, sort_order)
            VALUES (%s, %s, %s, %s, 1)
            """,
            [str(standard_id), str(sample_program["standard_set_version_id"]), "TC 01", "Mục tiêu và chuẩn đầu ra"],
        )
        cursor.execute(
            """
            INSERT INTO criterion (id, standard_id, code, name, sort_order)
            VALUES (%s, %s, %s, %s, 1)
            """,
            [str(criterion_id), str(standard_id), "1.1", "Mục tiêu CTĐT được xác định rõ ràng"],
        )
        cursor.execute(
            """
            INSERT INTO evidence_requirement (id, criterion_id, code, title, is_mandatory)
            VALUES (%s, %s, %s, %s, TRUE)
            """,
            [str(requirement_id), str(criterion_id), "YC-1.1.1", "Quyết định ban hành mục tiêu và CĐR"],
        )
    return {
        "standard_id": standard_id,
        "criterion_id": criterion_id,
        "evidence_requirement_id": requirement_id,
    }


@pytest.fixture
def sample_template(db, db_schema_dependencies, sample_user, sample_program, sample_requirement) -> DocumentTemplate:
    _assert_safe_test_database()
    digest = hashlib.sha256(b"qems-template-docx-seed").hexdigest()
    stored_file = StoredFile.objects.create(
        original_filename="bien_ban_minh_chung.docx",
        storage_key=f"2026/12/{digest[:2]}/{digest}_{uuid.uuid4().hex}.docx",
        mime_type="application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        size_bytes=1024,
        sha256_hash=digest,
        uploaded_by_id=sample_user["id"],
    )
    return DocumentTemplate.objects.create(
        code=f"BM-MC-{uuid.uuid4().hex[:6]}",
        name="Mẫu Biên bản minh chứng (APPROVED)",
        description="Mẫu chuẩn dùng để sinh tệp DOCX minh chứng",
        requirement_id=sample_requirement["evidence_requirement_id"],
        file=stored_file,
        schema_fields=["evidence_code", "evidence_title", "document_number"],
        standard_set_version_id=sample_program["standard_set_version_id"],
        status=DocumentTemplateStatus.APPROVED,
        is_active=True,
        created_by_id=sample_user["id"],
    )


@pytest.fixture
def sample_evidence_draft(
    db,
    db_schema_dependencies,
    sample_user,
    sample_org_unit,
    sample_program,
    sample_requirement,
    sample_template,
) -> dict:
    _assert_safe_test_database()
    evidence = Evidence.objects.create(
        code="H1.01.01.01",
        title="Quyết định ban hành mục tiêu và chuẩn đầu ra CTĐT",
        description="Minh chứng mẫu khởi tạo ở trạng thái DRAFT",
        program_id=sample_program["training_program_id"],
        requirement_id=sample_requirement["evidence_requirement_id"],
        standard_set_version_id=sample_program["standard_set_version_id"],
        org_unit_id=sample_org_unit["id"],
        owner_id=sample_user["id"],
    )
    EvidenceLink.objects.create(
        evidence=evidence,
        criterion_id=sample_requirement["criterion_id"],
        evidence_requirement_id=sample_requirement["evidence_requirement_id"],
        is_primary=True,
    )
    digest = hashlib.sha256(b"qems-evidence-draft-v1").hexdigest()
    stored_file = StoredFile.objects.create(
        original_filename="H1.01.01.01_v1.docx",
        storage_key=f"2026/12/{digest[:2]}/{digest}_{uuid.uuid4().hex}.docx",
        mime_type="application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        size_bytes=2048,
        sha256_hash=digest,
        uploaded_by_id=sample_user["id"],
    )
    version = EvidenceVersion.objects.create(
        evidence=evidence,
        version_no=1,
        language_code="vi",
        docx_file=stored_file,
        template=sample_template,
        status=EvidenceVersionStatus.DRAFT,
        file_sha256=digest,
        source=EvidenceVersionSource.TEMPLATE,
        change_note="Khởi tạo fixture DRAFT bằng ORM",
        created_by_id=sample_user["id"],
    )
    current_ptr = EvidenceCurrentVersion.objects.create(
        evidence=evidence,
        language_code="vi",
        current_version=version,
        updated_by_id=sample_user["id"],
    )
    return {
        "evidence": evidence,
        "version": version,
        "stored_file": stored_file,
        "current_pointer": current_ptr,
    }

import hashlib
import uuid
import pytest
from django.core.management import call_command
from django.db import IntegrityError, connection, transaction

from evidence_files.constants import EvidenceVersionSource, EvidenceVersionStatus
from evidence_files.models import (
    EvidenceCurrentVersion,
    EvidenceVersion,
    StoredFile,
)
from evidence_files.repositories.evidence_repo import EvidenceRepository


@pytest.mark.django_db
def test_version_no_unique(sample_user, sample_evidence_draft):
    """Ràng buộc UNIQUE(evidence_id, version_no) phải ném IntegrityError khi trùng version_no."""
    evidence = sample_evidence_draft["evidence"]
    digest = hashlib.sha256(b"duplicate-version-no-payload").hexdigest()
    dup_file = StoredFile.objects.create(
        original_filename="dup_v1.pdf",
        storage_key=f"2026/12/{digest[:2]}/{digest}_{uuid.uuid4().hex}.pdf",
        mime_type="application/pdf",
        size_bytes=512,
        sha256_hash=digest,
        uploaded_by_id=sample_user["id"],
    )

    with pytest.raises(IntegrityError):
        with transaction.atomic():
            EvidenceVersion.objects.create(
                evidence=evidence,
                version_no=1,  # trùng version_no=1 đã có trong sample_evidence_draft
                language_code="vi",
                pdf_file=dup_file,
                status=EvidenceVersionStatus.DRAFT,
                file_sha256=digest,
                source=EvidenceVersionSource.UPLOAD,
                created_by_id=sample_user["id"],
            )


@pytest.mark.django_db
def test_current_version_unique_per_language(sample_user, sample_evidence_draft):
    """Ràng buộc UNIQUE(evidence_id, language_code) cho phép khác ngôn ngữ nhưng chặn trùng (evidence_id, language_code)."""
    evidence = sample_evidence_draft["evidence"]
    digest_v2 = hashlib.sha256(b"evidence-v2-en-payload").hexdigest()
    file_v2 = StoredFile.objects.create(
        original_filename="H1.01.01.01_v2_en.docx",
        storage_key=f"2026/12/{digest_v2[:2]}/{digest_v2}_{uuid.uuid4().hex}.docx",
        mime_type="application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        size_bytes=1024,
        sha256_hash=digest_v2,
        uploaded_by_id=sample_user["id"],
    )
    version_en = EvidenceVersion.objects.create(
        evidence=evidence,
        version_no=2,
        language_code="en",
        docx_file=file_v2,
        status=EvidenceVersionStatus.DRAFT,
        file_sha256=digest_v2,
        source=EvidenceVersionSource.UPLOAD,
        created_by_id=sample_user["id"],
    )

    # Khác ngôn ngữ ('en' vs 'vi') phải hợp lệ
    ptr_en = EvidenceCurrentVersion.objects.create(
        evidence=evidence,
        language_code="en",
        current_version=version_en,
        updated_by_id=sample_user["id"],
    )
    assert ptr_en.language_code == "en"

    # Trùng (evidence_id, 'vi') phải ném IntegrityError
    with pytest.raises(IntegrityError):
        with transaction.atomic():
            EvidenceCurrentVersion.objects.create(
                evidence=evidence,
                language_code="vi",
                current_version=version_en,
                updated_by_id=sample_user["id"],
            )


@pytest.mark.django_db(transaction=True)
def test_migration_idempotent(db_schema_dependencies):
    """Chạy migrate cho app evidence_files 2 lần liên tiếp phải idempotent, không lỗi."""
    call_command("migrate", "evidence_files", verbosity=0)
    call_command("migrate", "evidence_files", verbosity=0)


@pytest.mark.django_db(transaction=True)
def test_repo_lock_evidence_for_update(sample_evidence_draft):
    """lock_evidence_for_update giữ pg_advisory_xact_lock(hashtext(evidence_id)) trong suốt transaction.atomic()."""
    evidence = sample_evidence_draft["evidence"]

    with transaction.atomic():
        locked = EvidenceRepository.lock_evidence_for_update(evidence.id)
        assert locked.id == evidence.id

        with connection.cursor() as cursor:
            cursor.execute(
                """
                SELECT COUNT(*)
                FROM pg_locks
                WHERE pid = pg_backend_pid()
                  AND locktype = 'advisory'
                  AND granted = TRUE
                """
            )
            advisory_lock_count = cursor.fetchone()[0]
        assert advisory_lock_count >= 1

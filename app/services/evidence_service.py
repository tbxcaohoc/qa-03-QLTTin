"""Evidence domain service wrapping the project's shared DB and Django module."""

from app.config import BASE_DIR, settings


def get_evidence_overview() -> dict:
    return {
        "module": "evidence_files",
        "database": settings.pg_database,
        "physicalStorageDir": settings.physical_storage_root.name,
        "migrations": [
            str(p.relative_to(BASE_DIR))
            for p in sorted((BASE_DIR / "db" / "migrations").glob("*.sql"))
        ],
        "note": "Toàn bộ luồng tạo mẫu, biên tập, tải lên và phê duyệt đang chạy nguyên vẹn qua server.ts & evidence_files/.",
    }

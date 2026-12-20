"""Environment-driven application settings (no hardcoded secrets)."""

from dataclasses import dataclass
import os
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent


def _load_dotenv_if_present() -> None:
    env_file = BASE_DIR / ".env"
    if not env_file.is_file():
        return
    for raw_line in env_file.read_text(encoding="utf-8").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, val = line.split("=", 1)
        key = key.strip()
        val = val.strip().strip('"').strip("'")
        os.environ.setdefault(key, val)


_load_dotenv_if_present()


@dataclass(frozen=True)
class Settings:
    app_name: str = "QEMS v7 — Phân hệ Soạn thảo & Kho minh chứng"
    app_version: str = "1.0.0"
    port: int = int(os.getenv("PORT", "8003") or "8003")
    pg_host: str = os.getenv("PGHOST", "127.0.0.1")
    pg_port: int = int(os.getenv("PGPORT", "5432") or "5432")
    pg_user: str = os.getenv("PGUSER", "postgres")
    pg_database: str = os.getenv("PGDATABASE", "qa_db")
    database_url: str = os.getenv("DATABASE_URL", "")
    storage_root: Path = Path(os.getenv("STORAGE_ROOT", ".private_evidence_storage"))
    physical_storage_root: Path = Path(os.getenv("PHYSICAL_STORAGE_ROOT", "kho_minh_chung"))
    max_upload_mb: int = int(os.getenv("MAX_UPLOAD_MB", "50") or "50")
    allow_docm: bool = os.getenv("ALLOW_DOCM", "false").lower() in ("1", "true", "yes")

    def resolve_path(self, target: Path) -> Path:
        return target if target.is_absolute() else (BASE_DIR / target).resolve()


settings = Settings()

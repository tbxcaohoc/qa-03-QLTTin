"""PostgreSQL database connection helpers (no hardcoded credentials)."""

from urllib.parse import quote_plus
import os
from app.config import settings


def get_database_url() -> str:
    """Return DATABASE_URL from environment, or compose one when LOCAL_PG_PASSWORD is set."""
    if settings.database_url:
        return settings.database_url
    password = os.getenv("LOCAL_PG_PASSWORD", "")
    if not password:
        return ""
    user = quote_plus(settings.pg_user)
    pw = quote_plus(password)
    return f"postgresql://{user}:{pw}@{settings.pg_host}:{settings.pg_port}/{settings.pg_database}"


def check_connection() -> dict:
    """Verify PostgreSQL connectivity using psycopg when installed."""
    dsn = get_database_url()
    if not dsn:
        return {"ok": False, "detail": "Chưa cấu hình DATABASE_URL trong biến môi trường hoặc .env."}
    try:
        import psycopg  # type: ignore

        with psycopg.connect(dsn, connect_timeout=3, options="-c timezone=UTC") as conn:
            with conn.cursor() as cur:
                cur.execute("SELECT 1, current_setting('TimeZone')")
                row = cur.fetchone()
        return {
            "ok": bool(row and row[0] == 1),
            "database": settings.pg_database,
            "timezone": row[1] if row and len(row) > 1 else "UTC",
        }
    except ImportError:
        return {"ok": False, "detail": "Chưa cài đặt driver psycopg (chạy pip install -r requirements.txt)."}
    except Exception as exc:  # pragma: no cover - environment specific
        return {"ok": False, "detail": str(exc)}

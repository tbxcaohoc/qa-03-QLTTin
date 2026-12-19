import os
import secrets
import tempfile
from urllib.parse import urlparse
from django.core.exceptions import ImproperlyConfigured

SECRET_KEY = (
    os.environ.get("DJANGO_SECRET_KEY")
    or os.environ.get("SECRET_KEY")
    or secrets.token_urlsafe(48)
)
DEBUG = False
ALLOWED_HOSTS = ["localhost", "127.0.0.1", "testserver"]

USE_TZ = True
TIME_ZONE = "Asia/Ho_Chi_Minh"
DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"

INSTALLED_APPS = [
    "django.contrib.contenttypes",
    "django.contrib.auth",
    "rest_framework",
    "evidence_files",
]

MIDDLEWARE = [
    "django.middleware.security.SecurityMiddleware",
    "django.contrib.sessions.middleware.SessionMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
]

ROOT_URLCONF = "evidence_files.urls"


def _build_postgres_database_from_env() -> dict:
    raw_url = os.environ.get("DATABASE_URL", "").strip()
    if not raw_url:
        raise ImproperlyConfigured(
            "Thiếu biến môi trường DATABASE_URL (ví dụ: postgres://user:pass@localhost:5432/qems_dev). "
            "Không được hardcode tên CSDL dùng chung trong settings/test.py."
        )

    parsed = urlparse(raw_url)
    if parsed.scheme not in {"postgres", "postgresql"}:
        raise ImproperlyConfigured(
            "DATABASE_URL phải dùng giao thức postgres:// hoặc postgresql://."
        )

    db_name = parsed.path.lstrip("/")
    if not db_name:
        raise ImproperlyConfigured("DATABASE_URL không chứa tên cơ sở dữ liệu.")

    test_db_name = db_name if db_name.startswith("test_") else f"test_{db_name}"
    return {
        "ENGINE": "django.db.backends.postgresql",
        "NAME": db_name,
        "USER": parsed.username or "",
        "PASSWORD": parsed.password or "",
        "HOST": parsed.hostname or "127.0.0.1",
        "PORT": str(parsed.port or 5432),
        "TEST": {
            "NAME": test_db_name,
        },
        "CONN_MAX_AGE": 0,
    }


DATABASES = {
    "default": _build_postgres_database_from_env(),
}

EVIDENCE_STORAGE_ROOT = (
    os.environ.get("STORAGE_ROOT")
    or os.environ.get("EVIDENCE_STORAGE_ROOT")
    or tempfile.mkdtemp(prefix="qems_test_private_storage_")
)
ONLYOFFICE_SERVER_URL = (
    os.environ.get("ONLYOFFICE_URL")
    or os.environ.get("ONLYOFFICE_SERVER_URL")
    or "https://onlyoffice.test.local"
)
ONLYOFFICE_JWT_SECRET = os.environ.get("ONLYOFFICE_JWT_SECRET") or secrets.token_urlsafe(32)
ONLYOFFICE_CALLBACK_BASE_URL = os.environ.get("ONLYOFFICE_CALLBACK_BASE_URL", "https://qems.test.local")
ALLOW_DOCM = os.environ.get("ALLOW_DOCM", "0") == "1"
MAX_UPLOAD_MB = int(os.environ.get("MAX_UPLOAD_MB", "50"))

PASSWORD_HASHERS = [
    "django.contrib.auth.hashers.MD5PasswordHasher",
]

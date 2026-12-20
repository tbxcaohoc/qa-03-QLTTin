"""Health check router."""

from fastapi import APIRouter
from app.config import settings
from app.db import check_connection

router = APIRouter(tags=["Health"])


@router.get("/health")
def health() -> dict:
    return {
        "status": "ok",
        "service": settings.app_name,
        "version": settings.app_version,
        "port": settings.port,
    }


@router.get("/api/v1/health/db")
def health_db() -> dict:
    return check_connection()

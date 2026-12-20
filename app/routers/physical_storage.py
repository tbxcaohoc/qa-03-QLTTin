"""Physical storage mirror inspection router."""

from fastapi import APIRouter
from app.services.physical_storage_service import get_physical_storage_summary

router = APIRouter()


@router.get("/status")
def physical_storage_status() -> dict:
    return get_physical_storage_summary()

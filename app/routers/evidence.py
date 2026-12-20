"""Evidence catalog and tree router."""

from fastapi import APIRouter
from app.services.evidence_service import get_evidence_overview

router = APIRouter()


@router.get("/overview")
def evidence_overview() -> dict:
    return get_evidence_overview()

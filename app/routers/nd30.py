"""ND 30/2020/ND-CP compliance rules router."""

from fastapi import APIRouter
from app.services.nd30_service import load_nd30_rules_summary

router = APIRouter()


@router.get("/rules")
def nd30_rules() -> dict:
    return load_nd30_rules_summary()

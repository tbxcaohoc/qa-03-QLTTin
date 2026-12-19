import json
from typing import Any, Optional
from uuid import UUID
from evidence_files.models import AuditLog, Profile


def _to_jsonb_safe(payload: Optional[dict[str, Any]]) -> Optional[dict[str, Any]]:
    if payload is None:
        return None
    return json.loads(json.dumps(payload, default=str, ensure_ascii=False))


class AuditService:
    """Writes mandatory Group G audit_log entries with JSONB old_values/new_values."""

    @staticmethod
    def log(
        *,
        actor: Profile,
        action: str,
        table_name: str,
        record_id: UUID,
        old_values: Optional[dict[str, Any]] = None,
        new_values: Optional[dict[str, Any]] = None,
        ip_address: Optional[str] = None,
    ) -> AuditLog:
        return AuditLog.objects.create(
            actor=actor,
            action=action,
            table_name=table_name,
            record_id=record_id,
            old_values=_to_jsonb_safe(old_values),
            new_values=_to_jsonb_safe(new_values),
            ip_address=ip_address,
        )

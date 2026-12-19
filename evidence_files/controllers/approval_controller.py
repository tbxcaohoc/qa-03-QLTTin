from uuid import UUID
from django.core.exceptions import ObjectDoesNotExist, PermissionDenied, ValidationError
from rest_framework import status
from rest_framework.permissions import IsAuthenticated
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from evidence_files.services.approval_service import (
    ApprovalConflictError,
    approve_evidence,
    reject_evidence,
    replace_evidence,
    submit_for_approval,
)


def _client_ip(request: Request) -> str | None:
    forwarded = request.META.get("HTTP_X_FORWARDED_FOR")
    if forwarded:
        return forwarded.split(",")[0].strip()
    return request.META.get("REMOTE_ADDR")


class SubmitApprovalController(APIView):
    """POST /api/evidence-versions/<id>/submit/ — controller mỏng, không kiểm tra role trực tiếp."""

    permission_classes = [IsAuthenticated]

    def post(self, request: Request, version_id: UUID) -> Response:
        data = request.data if isinstance(request.data, dict) else {}
        comment = data.get("comment") if data.get("comment") is not None else data.get("reason")
        try:
            result = submit_for_approval(
                version_id=version_id,
                user=request.user,
                comment=comment,
                ip_address=_client_ip(request),
            )
        except PermissionDenied as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_403_FORBIDDEN)
        except ApprovalConflictError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_409_CONFLICT)
        except ObjectDoesNotExist as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_404_NOT_FOUND)
        except ValidationError as exc:
            detail = exc.messages[0] if getattr(exc, "messages", None) else str(exc)
            return Response({"detail": detail}, status=status.HTTP_400_BAD_REQUEST)

        gate_info = (result.approval_event.new_values or {}).get("submit_gate")
        return Response(
            {
                "approval_event_id": str(result.approval_event.id),
                "action": result.approval_event.action,
                "version_id": str(result.version.id),
                "version_no": result.version.version_no,
                "status": result.version.status,
                "format_score": result.version.format_score,
                "submit_gate": gate_info,
            },
            status=status.HTTP_201_CREATED,
        )


class ApproveEvidenceController(APIView):
    """POST /api/approval-events/<id>/approve/ — controller mỏng gọi approve_evidence."""

    permission_classes = [IsAuthenticated]

    def post(self, request: Request, approval_event_id: UUID) -> Response:
        comment = request.data.get("comment") if isinstance(request.data, dict) else None
        try:
            result = approve_evidence(
                approval_event_id=approval_event_id,
                user=request.user,
                comment=comment,
                ip_address=_client_ip(request),
            )
        except PermissionDenied as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_403_FORBIDDEN)
        except ApprovalConflictError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_409_CONFLICT)
        except ObjectDoesNotExist as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_404_NOT_FOUND)
        except ValidationError as exc:
            detail = exc.messages[0] if getattr(exc, "messages", None) else str(exc)
            return Response({"detail": detail}, status=status.HTTP_400_BAD_REQUEST)

        return Response(
            {
                "approval_event_id": str(result.approval_event.id),
                "action": result.approval_event.action,
                "version_id": str(result.version.id),
                "version_no": result.version.version_no,
                "status": result.version.status,
                "current_version_id": (
                    str(result.current_pointer.current_version_id)
                    if result.current_pointer
                    else None
                ),
                "superseded_version_ids": [str(vid) for vid in result.superseded_version_ids],
            },
            status=status.HTTP_200_OK,
        )


class RejectEvidenceController(APIView):
    """POST /api/approval-events/<id>/reject/ — controller mỏng gọi reject_evidence."""

    permission_classes = [IsAuthenticated]

    def post(self, request: Request, approval_event_id: UUID) -> Response:
        reason = request.data.get("reason", "") if isinstance(request.data, dict) else ""
        try:
            result = reject_evidence(
                approval_event_id=approval_event_id,
                user=request.user,
                reason=str(reason),
                ip_address=_client_ip(request),
            )
        except PermissionDenied as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_403_FORBIDDEN)
        except ApprovalConflictError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_409_CONFLICT)
        except ObjectDoesNotExist as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_404_NOT_FOUND)
        except ValidationError as exc:
            detail = exc.messages[0] if getattr(exc, "messages", None) else str(exc)
            return Response({"detail": detail}, status=status.HTTP_400_BAD_REQUEST)

        return Response(
            {
                "approval_event_id": str(result.approval_event.id),
                "action": result.approval_event.action,
                "version_id": str(result.version.id),
                "version_no": result.version.version_no,
                "status": result.version.status,
                "reason": result.approval_event.comment,
            },
            status=status.HTTP_200_OK,
        )


class ReplaceEvidenceController(APIView):
    """POST /api/evidences/<id>/replace/ — controller mỏng gọi replace_evidence."""

    permission_classes = [IsAuthenticated]

    def post(self, request: Request, evidence_id: UUID) -> Response:
        data = request.data if isinstance(request.data, dict) else {}
        try:
            old_version_id = UUID(str(data.get("old_version_id", "")))
            new_version_id = UUID(str(data.get("new_version_id", "")))
        except (ValueError, TypeError):
            return Response(
                {"detail": "Cần cung cấp old_version_id và new_version_id dạng UUID hợp lệ."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        reason = data.get("reason")
        try:
            result = replace_evidence(
                old_version_id=old_version_id,
                new_version_id=new_version_id,
                user=request.user,
                expected_evidence_id=evidence_id,
                reason=reason,
                ip_address=_client_ip(request),
            )
        except PermissionDenied as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_403_FORBIDDEN)
        except ObjectDoesNotExist as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_404_NOT_FOUND)
        except ValidationError as exc:
            detail = exc.messages[0] if getattr(exc, "messages", None) else str(exc)
            return Response({"detail": detail}, status=status.HTTP_400_BAD_REQUEST)

        return Response(
            {
                "approval_event_id": str(result.approval_event.id),
                "action": result.approval_event.action,
                "new_version_id": str(result.version.id),
                "old_version_id": str(old_version_id),
                "status": result.version.status,
                "current_version_id": (
                    str(result.current_pointer.current_version_id)
                    if result.current_pointer
                    else None
                ),
            },
            status=status.HTTP_200_OK,
        )

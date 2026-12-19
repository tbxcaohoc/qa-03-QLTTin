from uuid import UUID
from django.core.exceptions import ObjectDoesNotExist, PermissionDenied, ValidationError
from rest_framework import status
from rest_framework.permissions import IsAuthenticated
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from evidence_files.services.edit_session_service import (
    EditSessionConflictError,
    abort_session,
    heartbeat,
    open_session,
)


def _client_ip(request: Request) -> str | None:
    forwarded = request.META.get("HTTP_X_FORWARDED_FOR")
    if forwarded:
        return forwarded.split(",")[0].strip()
    return request.META.get("REMOTE_ADDR")


class EditSessionOpenController(APIView):
    """POST /api/evidence-versions/<id>/edit-sessions/ — mở phiên biên tập OPENED."""

    permission_classes = [IsAuthenticated]

    def post(self, request: Request, version_id: UUID) -> Response:
        callback_url = request.data.get("callback_url") if isinstance(request.data, dict) else None
        try:
            session = open_session(
                version_id=version_id,
                user=request.user,
                callback_url=callback_url,
                ip_address=_client_ip(request),
            )
        except PermissionDenied as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_403_FORBIDDEN)
        except EditSessionConflictError as exc:
            return Response(
                {
                    "detail": exc.detail,
                    "holder_name": exc.holder_name,
                    "holder_id": str(exc.holder_id),
                    "session_id": str(exc.session_id),
                },
                status=status.HTTP_409_CONFLICT,
            )
        except ObjectDoesNotExist as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_404_NOT_FOUND)
        except ValidationError as exc:
            detail = exc.messages[0] if getattr(exc, "messages", None) else str(exc)
            return Response({"detail": detail}, status=status.HTTP_400_BAD_REQUEST)

        return Response(
            {
                "session_id": str(session.id),
                "version_id": str(session.version_id),
                "document_key": session.document_key,
                "status": session.status,
                "editor_id": str(session.editor_id),
                "editor_name": session.editor.full_name,
                "started_at": session.started_at.isoformat() if session.started_at else None,
                "last_seen_at": session.last_seen_at.isoformat() if session.last_seen_at else None,
            },
            status=status.HTTP_201_CREATED,
        )


class EditSessionHeartbeatController(APIView):
    """POST /api/edit-sessions/<id>/heartbeat/ — gia hạn mốc last_seen_at."""

    permission_classes = [IsAuthenticated]

    def post(self, request: Request, session_id: UUID) -> Response:
        try:
            session = heartbeat(
                session_id=session_id,
                user=request.user,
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
                "session_id": str(session.id),
                "status": session.status,
                "last_seen_at": session.last_seen_at.isoformat() if session.last_seen_at else None,
            },
            status=status.HTTP_200_OK,
        )


class EditSessionAbortController(APIView):
    """POST /api/edit-sessions/<id>/abort/ — đóng tab / hủy phiên biên tập → ABORTED."""

    permission_classes = [IsAuthenticated]

    def post(self, request: Request, session_id: UUID) -> Response:
        reason = "user_abort"
        if isinstance(request.data, dict) and request.data.get("reason"):
            reason = str(request.data["reason"])[:120]

        try:
            session = abort_session(
                session_id=session_id,
                user=request.user,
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
                "session_id": str(session.id),
                "status": session.status,
                "ended_at": session.ended_at.isoformat() if session.ended_at else None,
            },
            status=status.HTTP_200_OK,
        )

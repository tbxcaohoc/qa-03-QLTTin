from uuid import UUID
from django.core.exceptions import ImproperlyConfigured, PermissionDenied, ValidationError
from django.urls import reverse
from rest_framework import status
from rest_framework.parsers import JSONParser
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from evidence_files.models import EvidenceVersion
from evidence_files.services.onlyoffice_service import (
    EditSessionConflictError,
    HashMismatchError,
    build_editor_config,
    handle_onlyoffice_callback,
)


def _client_ip(request: Request) -> str | None:
    forwarded = request.META.get("HTTP_X_FORWARDED_FOR")
    if forwarded:
        return forwarded.split(",")[0].strip()
    return request.META.get("REMOTE_ADDR")


class OnlyOfficeEditorConfigController(APIView):
    """GET /api/evidence-versions/<id>/editor-config/ — DRF APIView mỏng."""

    permission_classes = [IsAuthenticated]

    def get(self, request: Request, version_id: UUID) -> Response:
        version = EvidenceVersion.objects.select_related("docx_file", "pdf_file").filter(id=version_id).first()
        if version is None:
            return Response({"detail": "Không tìm thấy evidence_version."}, status=status.HTTP_404_NOT_FOUND)

        primary_file = version.docx_file or version.pdf_file
        if primary_file is None:
            return Response({"detail": "Phiên bản chưa có tập tin nguồn."}, status=status.HTTP_400_BAD_REQUEST)

        download_url = request.build_absolute_uri(
            reverse("evidence_files:secure-download", kwargs={"file_id": primary_file.id})
        )
        callback_url = request.build_absolute_uri(
            reverse("evidence_files:onlyoffice-callback", kwargs={"version_id": version_id})
        )

        try:
            payload = build_editor_config(
                version_id=version_id,
                user=request.user,
                download_url=download_url,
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
        except ValidationError as exc:
            detail = exc.messages[0] if getattr(exc, "messages", None) else str(exc)
            return Response({"detail": detail}, status=status.HTTP_400_BAD_REQUEST)
        except ImproperlyConfigured as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_503_SERVICE_UNAVAILABLE)

        return Response(payload, status=status.HTTP_200_OK)


class OnlyOfficeCallbackController(APIView):
    """
    POST /onlyoffice/callback/<version_id>/ — nhận callback từ OnlyOffice DocumentServer.
    Xác thực hoàn toàn bằng chữ ký HS256 JWT trong onlyoffice_service; không tự tạo version ở controller.
    """

    permission_classes = [AllowAny]
    authentication_classes = []
    parser_classes = [JSONParser]

    def post(self, request: Request, version_id: UUID) -> Response:
        try:
            result = handle_onlyoffice_callback(
                version_id=version_id,
                payload=request.data if isinstance(request.data, dict) else {},
                auth_header=request.META.get("HTTP_AUTHORIZATION", ""),
                ip_address=_client_ip(request),
            )
        except PermissionDenied as exc:
            return Response({"error": 1, "detail": str(exc)}, status=status.HTTP_403_FORBIDDEN)
        except HashMismatchError as exc:
            detail = exc.messages[0] if getattr(exc, "messages", None) else str(exc)
            return Response({"error": 1, "detail": detail}, status=status.HTTP_400_BAD_REQUEST)
        except ValidationError as exc:
            detail = exc.messages[0] if getattr(exc, "messages", None) else str(exc)
            return Response({"error": 1, "detail": detail}, status=status.HTTP_400_BAD_REQUEST)

        return Response(
            {
                "error": 0,
                "idempotent": result.idempotent,
                "ignored": result.ignored,
                "aborted": result.aborted,
                "new_version_id": str(result.new_version.id) if result.new_version else None,
            },
            status=status.HTTP_200_OK,
        )

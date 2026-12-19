from uuid import UUID
from django.core.exceptions import ObjectDoesNotExist, PermissionDenied, ValidationError
from django.http import FileResponse
from django.urls import reverse
from rest_framework import status
from rest_framework.permissions import IsAuthenticated
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from evidence_files.services.download_service import (
    PreviewConversionError,
    prepare_version_download,
    prepare_version_preview_pdf,
)
from evidence_files.services.version_service import (
    compare_versions,
    restore_version,
)


def _client_ip(request: Request) -> str | None:
    forwarded = request.META.get("HTTP_X_FORWARDED_FOR")
    if forwarded:
        return forwarded.split(",")[0].strip()
    return request.META.get("REMOTE_ADDR")


class VersionDownloadController(APIView):
    """GET /api/evidence-versions/<id>/download/?format=docx|pdf — stream file qua StorageBackend."""

    permission_classes = [IsAuthenticated]

    def get(self, request: Request, version_id: UUID):
        file_format = request.query_params.get("format")
        try:
            result = prepare_version_download(
                version_id=version_id,
                user=request.user,
                file_format=file_format,
                ip_address=_client_ip(request),
            )
        except PermissionDenied as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_403_FORBIDDEN)
        except ObjectDoesNotExist as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_404_NOT_FOUND)
        except FileNotFoundError:
            return Response(
                {"detail": "Tập tin vật lý không tồn tại trong kho lưu trữ."},
                status=status.HTTP_404_NOT_FOUND,
            )
        except ValidationError as exc:
            detail = exc.messages[0] if getattr(exc, "messages", None) else str(exc)
            return Response({"detail": detail}, status=status.HTTP_400_BAD_REQUEST)

        response = FileResponse(
            result.stream,
            as_attachment=True,
            filename=result.download_filename,
            content_type=result.mime_type,
        )
        response["Content-Disposition"] = f'attachment; filename="{result.download_filename}"'
        response["Content-Length"] = str(result.size_bytes)
        response["X-Content-Type-Options"] = "nosniff"
        return response


class VersionPreviewController(APIView):
    """GET /api/evidence-versions/<id>/preview/ — trả PDF inline (sinh & cache qua LibreOffice nếu chỉ có DOCX)."""

    permission_classes = [IsAuthenticated]

    def get(self, request: Request, version_id: UUID):
        try:
            result = prepare_version_preview_pdf(
                version_id=version_id,
                user=request.user,
                ip_address=_client_ip(request),
            )
        except PermissionDenied as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_403_FORBIDDEN)
        except ObjectDoesNotExist as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_404_NOT_FOUND)
        except PreviewConversionError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_502_BAD_GATEWAY)
        except FileNotFoundError:
            return Response(
                {"detail": "Tập tin xem trước không tồn tại trong kho lưu trữ."},
                status=status.HTTP_404_NOT_FOUND,
            )

        response = FileResponse(
            result.stream,
            as_attachment=False,
            filename=result.download_filename,
            content_type="application/pdf",
        )
        response["Content-Disposition"] = f'inline; filename="{result.download_filename}"'
        response["Content-Length"] = str(result.size_bytes)
        response["X-Content-Type-Options"] = "nosniff"
        return response


class VersionRestoreController(APIView):
    """POST /api/evidence-versions/<id>/restore/ — tạo phiên bản mới DRAFT từ bản nguồn."""

    permission_classes = [IsAuthenticated]

    def post(self, request: Request, version_id: UUID) -> Response:
        try:
            result = restore_version(
                source_version_id=version_id,
                user=request.user,
                ip_address=_client_ip(request),
            )
        except PermissionDenied as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_403_FORBIDDEN)
        except ObjectDoesNotExist as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_404_NOT_FOUND)
        except FileNotFoundError:
            return Response(
                {"detail": "Không đọc được tệp nguồn để khôi phục."},
                status=status.HTTP_404_NOT_FOUND,
            )

        restored = result.restored_version
        return Response(
            {
                "source_version_id": str(result.source_version.id),
                "version_id": str(restored.id),
                "version_no": restored.version_no,
                "status": restored.status,
                "source": restored.source,
                "language_code": restored.language_code,
                "file_sha256": restored.file_sha256,
                "download_url": request.build_absolute_uri(
                    reverse("evidence_files:version-download", kwargs={"version_id": restored.id})
                ),
            },
            status=status.HTTP_201_CREATED,
        )


class VersionCompareController(APIView):
    """GET /api/evidence-versions/compare/?a=<uuid>&b=<uuid> — so sánh metadata và diff DOCX JSON."""

    permission_classes = [IsAuthenticated]

    def get(self, request: Request) -> Response:
        raw_a = request.query_params.get("a", "")
        raw_b = request.query_params.get("b", "")
        try:
            a_id = UUID(raw_a)
            b_id = UUID(raw_b)
        except (ValueError, TypeError):
            return Response(
                {"detail": "Cần truyền đầy đủ tham số UUID hợp lệ 'a' và 'b'."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            payload = compare_versions(a_id=a_id, b_id=b_id, user=request.user)
        except PermissionDenied as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_403_FORBIDDEN)
        except ObjectDoesNotExist as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_404_NOT_FOUND)

        return Response(payload, status=status.HTTP_200_OK)

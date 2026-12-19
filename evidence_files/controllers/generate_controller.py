from django.core.exceptions import ImproperlyConfigured, PermissionDenied, ValidationError
from django.urls import reverse
from rest_framework import serializers, status
from rest_framework.parsers import JSONParser
from rest_framework.permissions import IsAuthenticated
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from evidence_files.services.generate_service import generate_evidence_from_template


def _extract_client_ip(request: Request) -> str | None:
    forwarded = request.META.get("HTTP_X_FORWARDED_FOR")
    if forwarded:
        return forwarded.split(",")[0].strip()
    return request.META.get("REMOTE_ADDR")


class GenerateEvidenceRequestSerializer(serializers.Serializer):
    requirement_id = serializers.UUIDField()
    context = serializers.DictField(required=False, default=dict)


class GenerateEvidenceController(APIView):
    """
    DRF APIView mỏng (tầng C):
    - Chỉ parse input, gọi generate_evidence_from_template, trả version_id + link tải DOCX/PDF.
    - KHÔNG tự kiểm tra quyền chi tiết (ủy quyền cho dịch vụ phân quyền phân hệ A trong service).
    """

    permission_classes = [IsAuthenticated]
    parser_classes = [JSONParser]

    def post(self, request: Request) -> Response:
        serializer = GenerateEvidenceRequestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        try:
            result = generate_evidence_from_template(
                requirement_id=serializer.validated_data["requirement_id"],
                user=request.user,
                context=serializer.validated_data["context"],
                ip_address=_extract_client_ip(request),
            )
        except PermissionDenied as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_403_FORBIDDEN)
        except ValidationError as exc:
            detail = exc.messages[0] if getattr(exc, "messages", None) else str(exc)
            return Response({"detail": detail}, status=status.HTTP_400_BAD_REQUEST)
        except ImproperlyConfigured as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_503_SERVICE_UNAVAILABLE)

        docx_url = reverse("evidence_files:secure-download", kwargs={"file_id": result.docx_file.id})
        pdf_url = reverse("evidence_files:secure-download", kwargs={"file_id": result.pdf_file.id})

        return Response(
            {
                "version_id": str(result.version.id),
                "evidence_id": str(result.version.evidence_id),
                "evidence_code": result.version.evidence.code,
                "version_no": result.version.version_no,
                "language_code": result.version.language_code,
                "status": result.version.status,
                "docx_file_id": str(result.docx_file.id),
                "pdf_file_id": str(result.pdf_file.id),
                "docx_download_url": request.build_absolute_uri(docx_url),
                "pdf_download_url": request.build_absolute_uri(pdf_url),
            },
            status=status.HTTP_200_OK,
        )

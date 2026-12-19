from uuid import UUID
from django.core.exceptions import ObjectDoesNotExist, PermissionDenied, ValidationError
from django.urls import reverse
from rest_framework import status
from rest_framework.parsers import FormParser, MultiPartParser
from rest_framework.permissions import IsAuthenticated
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from evidence_files.repositories.evidence_repo import EvidenceRepository
from evidence_files.services.auth_client import SubsystemAPermissionService
from evidence_files.services.upload_service import (
    list_evidence_versions,
    upload_external_evidence,
)


def _client_ip(request: Request) -> str | None:
    forwarded = request.META.get("HTTP_X_FORWARDED_FOR")
    if forwarded:
        return forwarded.split(",")[0].strip()
    return request.META.get("REMOTE_ADDR")


class EvidenceUploadController(APIView):
    """POST /api/evidences/<id>/upload/ — DRF APIView mỏng gọi upload_external_evidence."""

    permission_classes = [IsAuthenticated]
    parser_classes = [MultiPartParser, FormParser]

    def post(self, request: Request, evidence_id: UUID) -> Response:
        uploaded_file = request.FILES.get("file")
        if uploaded_file is None:
            return Response(
                {"detail": "Thiếu trường tập tin 'file' trong multipart/form-data."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        metadata = {
            "language_code": request.data.get("language_code", "vi"),
            "change_note": request.data.get("change_note", ""),
            "requirement_id": request.data.get("requirement_id"),
            "program_id": request.data.get("program_id"),
            "standard_set_version_id": request.data.get("standard_set_version_id"),
            "criterion_id": request.data.get("criterion_id"),
            "code": request.data.get("code") or request.data.get("evidence_code"),
            "title": request.data.get("title"),
            "description": request.data.get("description"),
        }

        try:
            result = upload_external_evidence(
                file=uploaded_file,
                evidence_id=evidence_id,
                user=request.user,
                metadata=metadata,
                ip_address=_client_ip(request),
            )
        except PermissionDenied as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_403_FORBIDDEN)
        except ValidationError as exc:
            detail = exc.messages[0] if getattr(exc, "messages", None) else str(exc)
            return Response({"detail": detail}, status=status.HTTP_400_BAD_REQUEST)

        download_url = request.build_absolute_uri(
            reverse("evidence_files:secure-download", kwargs={"file_id": result.stored_file.id})
        )
        return Response(
            {
                "evidence_id": str(result.evidence.id),
                "evidence_code": result.evidence.code,
                "evidence_created": result.evidence_created,
                "version_id": str(result.version.id),
                "version_no": result.version.version_no,
                "language_code": result.version.language_code,
                "status": result.version.status,
                "status_label": result.version.get_status_display(),
                "stored_file_id": str(result.stored_file.id),
                "original_name": result.stored_file.original_filename,
                "size_bytes": result.stored_file.size_bytes,
                "sha256": result.stored_file.sha256_hash,
                "created_at": result.version.created_at.isoformat(),
                "created_by_name": result.version.created_by.full_name,
                "download_url": download_url,
            },
            status=status.HTTP_201_CREATED,
        )


class EvidenceVersionsController(APIView):
    """GET /api/evidences/<id>/versions/ — danh sách phiên bản cho tab Lịch sử phiên bản."""

    permission_classes = [IsAuthenticated]

    def get(self, request: Request, evidence_id: UUID) -> Response:
        language_code = request.query_params.get("language_code")
        try:
            versions = list_evidence_versions(
                evidence_id=evidence_id,
                user=request.user,
                language_code=language_code,
            )
        except PermissionDenied as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_403_FORBIDDEN)
        except ObjectDoesNotExist as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_404_NOT_FOUND)

        from evidence_files.models import EvidenceCurrentVersion
        from evidence_files.nd30.loader import load_rules

        current_rule_set_version = None
        try:
            current_rule_set_version = load_rules().rule_set_version
        except Exception:
            current_rule_set_version = None

        current_ids = set(
            EvidenceCurrentVersion.objects.filter(evidence_id=evidence_id).values_list(
                "current_version_id", flat=True
            )
        )

        rows = []
        for ver in versions:
            base_dl_url = request.build_absolute_uri(
                reverse("evidence_files:version-download", kwargs={"version_id": ver.id})
            )
            docx_url = f"{base_dl_url}?format=docx" if ver.docx_file_id else None
            pdf_url = f"{base_dl_url}?format=pdf" if ver.pdf_file_id else None
            preview_url = request.build_absolute_uri(
                reverse("evidence_files:version-preview", kwargs={"version_id": ver.id})
            )
            primary_file = ver.pdf_file or ver.docx_file
            report_json = ver.format_check_json if isinstance(ver.format_check_json, dict) else None
            duplicates = [
                {
                    "id": str(dup.id),
                    "matched_version_id": str(dup.matched_version_id),
                    "matched_evidence_id": str(dup.matched_version.evidence_id),
                    "matched_evidence_code": dup.matched_version.evidence.code,
                    "matched_version_no": dup.matched_version.version_no,
                    "similarity_score": float(dup.similarity_score),
                    "reason": dup.reason,
                    "status": dup.status,
                }
                for dup in ver.duplicate_candidates.select_related(
                    "matched_version", "matched_version__evidence"
                ).all()
            ]
            rows.append(
                {
                    "id": str(ver.id),
                    "version_no": ver.version_no,
                    "language_code": ver.language_code,
                    "created_at": ver.created_at.isoformat(),
                    "status": ver.status,
                    "status_label": ver.get_status_display(),
                    "source": ver.source,
                    "is_current": ver.id in current_ids,
                    "created_by_name": ver.created_by.full_name if ver.created_by_id else "",
                    "original_name": primary_file.original_filename if primary_file else "",
                    "size_bytes": primary_file.size_bytes if primary_file else 0,
                    "file_sha256": ver.file_sha256,
                    "format_score": ver.format_score,
                    "format_grade": report_json.get("grade") if report_json else None,
                    "rule_set_version": report_json.get("rule_set_version") if report_json else None,
                    "current_rule_set_version": current_rule_set_version,
                    "format_check_json": report_json,
                    "docx_download_url": docx_url,
                    "pdf_download_url": pdf_url,
                    "download_url": pdf_url or docx_url,
                    "preview_url": preview_url,
                    "duplicates": duplicates,
                }
            )

        return Response(rows, status=status.HTTP_200_OK)


def _parse_optional_uuid_query(raw: str | None, param_name: str) -> UUID | None:
    if not raw or not str(raw).strip():
        return None
    try:
        return UUID(str(raw).strip())
    except (ValueError, TypeError) as exc:
        raise ValidationError(f"Tham số '{param_name}' phải là UUID hợp lệ.") from exc


class EvidenceTreeApiController(APIView):
    """GET /api/evidences/tree/?standard_set_version_id=&program_id= — cây TC -> Tiêu chí -> Minh chứng."""

    permission_classes = [IsAuthenticated]

    def get(self, request: Request) -> Response:
        try:
            ssv_id = _parse_optional_uuid_query(
                request.query_params.get("standard_set_version_id"),
                "standard_set_version_id",
            )
            program_id = _parse_optional_uuid_query(
                request.query_params.get("program_id")
                or request.query_params.get("training_program_id"),
                "program_id",
            )
            SubsystemAPermissionService.assert_can_list_evidences(
                request.user, program_id=program_id
            )
        except PermissionDenied as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_403_FORBIDDEN)
        except ValidationError as exc:
            detail = exc.messages[0] if getattr(exc, "messages", None) else str(exc)
            return Response({"detail": detail}, status=status.HTTP_400_BAD_REQUEST)

        standards = EvidenceRepository.list_evidence_tree(
            standard_set_version_id=ssv_id,
            program_id=program_id,
            status=request.query_params.get("status") or None,
            q=request.query_params.get("q") or request.query_params.get("search") or None,
            language_code=request.query_params.get("language_code") or "vi",
        )
        return Response(
            {
                "standard_set_version_id": str(ssv_id) if ssv_id else None,
                "program_id": str(program_id) if program_id else None,
                "standards": standards,
            },
            status=status.HTTP_200_OK,
        )


class EvidenceListController(APIView):
    """
    GET /api/evidences/?program_id=&major_id=&standard_set_version_id=&q=
    Phục vụ bảng "Phê duyệt & Log" và ô "Tìm nhanh mã / tên...".
    """

    permission_classes = [IsAuthenticated]

    def get(self, request: Request) -> Response:
        try:
            program_id = _parse_optional_uuid_query(
                request.query_params.get("program_id"), "program_id"
            )
            major_id = _parse_optional_uuid_query(
                request.query_params.get("major_id"), "major_id"
            )
            ssv_id = _parse_optional_uuid_query(
                request.query_params.get("standard_set_version_id"),
                "standard_set_version_id",
            )
            SubsystemAPermissionService.assert_can_list_evidences(
                request.user, program_id=program_id
            )
        except PermissionDenied as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_403_FORBIDDEN)
        except ValidationError as exc:
            detail = exc.messages[0] if getattr(exc, "messages", None) else str(exc)
            return Response({"detail": detail}, status=status.HTTP_400_BAD_REQUEST)

        results = EvidenceRepository.list_evidences_filtered(
            program_id=program_id,
            major_id=major_id,
            standard_set_version_id=ssv_id,
            education_level=request.query_params.get("education_level") or None,
            q=request.query_params.get("q") or None,
            status=request.query_params.get("status") or None,
            language_code=request.query_params.get("language_code") or "vi",
        )
        return Response({"count": len(results), "results": results}, status=status.HTTP_200_OK)


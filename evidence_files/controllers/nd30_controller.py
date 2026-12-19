from __future__ import annotations

from typing import Any
from uuid import UUID

from django.core.exceptions import PermissionDenied, ValidationError as DjangoValidationError
from django.http import HttpResponse
from django.urls import reverse
from rest_framework import exceptions as drf_exceptions, status
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.permissions import IsAuthenticated
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from evidence_files.nd30.importer import Nd30ImportError
from evidence_files.nd30.loader import RuleSetError
from evidence_files.services.nd30_service import (
    Nd30ServiceError,
    compose_evidence_version,
    get_doc_types_config,
    get_latest_evidence_draft,
    get_rules_config,
    import_nd30_document,
    preview_draft_pdf,
    run_version_autofix,
    run_version_format_check,
    save_evidence_draft,
)


def _client_ip(request: Request) -> str | None:
    forwarded = request.META.get("HTTP_X_FORWARDED_FOR")
    if forwarded:
        return forwarded.split(",")[0].strip()
    return request.META.get("REMOTE_ADDR")


def _error_response(
    *,
    code: str,
    message_vi: str,
    http_status: int,
    details: Any = None,
) -> Response:
    return Response(
        {
            "code": code,
            "message_vi": message_vi,
            "details": details if details is not None else {},
        },
        status=http_status,
    )


class _BaseNd30Controller(APIView):
    """Lớp nền tầng C cho các API NĐ 30/2020: chuẩn hóa mọi lỗi về {code, message_vi, details}."""

    permission_classes = [IsAuthenticated]

    def handle_exception(self, exc: Exception) -> Response:
        if isinstance(exc, (Nd30ServiceError, Nd30ImportError)):
            return _error_response(
                code=exc.code,
                message_vi=exc.message_vi,
                http_status=exc.http_status,
                details=exc.details,
            )
        if isinstance(exc, PermissionDenied):
            return _error_response(
                code="PERMISSION_DENIED",
                message_vi=str(exc) or "Bạn không có quyền thực hiện thao tác này.",
                http_status=status.HTTP_403_FORBIDDEN,
            )
        if isinstance(exc, (drf_exceptions.NotAuthenticated, drf_exceptions.AuthenticationFailed)):
            return _error_response(
                code="UNAUTHORIZED",
                message_vi="Vui lòng đăng nhập để sử dụng chức năng này.",
                http_status=exc.status_code,
            )
        if isinstance(exc, drf_exceptions.PermissionDenied):
            return _error_response(
                code="PERMISSION_DENIED",
                message_vi="Bạn không có quyền thực hiện thao tác này.",
                http_status=status.HTTP_403_FORBIDDEN,
            )
        if isinstance(exc, drf_exceptions.ParseError):
            return _error_response(
                code="INVALID_REQUEST_BODY",
                message_vi="Nội dung yêu cầu không đúng định dạng JSON/Multipart hợp lệ.",
                http_status=status.HTTP_400_BAD_REQUEST,
                details={"error": str(exc)},
            )
        if isinstance(exc, (DjangoValidationError, RuleSetError, ValueError)):
            detail_msg = exc.messages[0] if getattr(exc, "messages", None) else str(exc)
            return _error_response(
                code="VALIDATION_ERROR",
                message_vi=detail_msg,
                http_status=status.HTTP_400_BAD_REQUEST,
            )
        if isinstance(exc, drf_exceptions.APIException):
            return _error_response(
                code=str(getattr(exc, "default_code", "API_ERROR")).upper(),
                message_vi=str(exc.detail),
                http_status=exc.status_code,
            )
        return super().handle_exception(exc)


class Nd30PreviewController(_BaseNd30Controller):
    """POST /api/nd30/preview/ — trả PDF xem trước (không lưu version)."""

    parser_classes = [JSONParser]

    def post(self, request: Request) -> HttpResponse:
        if not isinstance(request.data, dict):
            return _error_response(
                code="INVALID_REQUEST_BODY",
                message_vi="Thân yêu cầu phải là JSON object DraftData.",
                http_status=status.HTTP_400_BAD_REQUEST,
            )

        payload = dict(request.data)
        evidence_id = payload.pop("evidence_id", None) or request.query_params.get("evidence_id")
        draft_payload = payload.get("draft_data") if isinstance(payload.get("draft_data"), dict) else payload

        pdf_bytes = preview_draft_pdf(
            draft_payload,
            request.user,
            evidence_id=evidence_id,
            ip_address=_client_ip(request),
        )
        response = HttpResponse(pdf_bytes, content_type="application/pdf", status=status.HTTP_200_OK)
        response["Content-Disposition"] = 'inline; filename="nd30_preview.pdf"'
        response["Content-Length"] = str(len(pdf_bytes))
        response["X-Content-Type-Options"] = "nosniff"
        return response


class Nd30DraftSaveController(_BaseNd30Controller):
    """POST /api/evidences/<id>/drafts/ — lưu nháp DraftData JSON."""

    parser_classes = [JSONParser]

    def post(self, request: Request, evidence_id: UUID) -> Response:
        if not isinstance(request.data, dict):
            return _error_response(
                code="INVALID_REQUEST_BODY",
                message_vi="Thân yêu cầu phải là JSON object DraftData.",
                http_status=status.HTTP_400_BAD_REQUEST,
            )

        draft_payload = (
            request.data.get("draft_data")
            if isinstance(request.data.get("draft_data"), dict)
            else request.data
        )
        draft_record = save_evidence_draft(
            evidence_id=evidence_id,
            payload=draft_payload,
            user=request.user,
            ip_address=_client_ip(request),
        )
        return Response(
            {
                "draft_id": str(draft_record.id),
                "evidence_id": str(draft_record.evidence_id),
                "doc_type": draft_record.doc_type,
                "draft_data": draft_record.draft_json,
                "created_at": draft_record.created_at.isoformat(),
                "updated_at": draft_record.updated_at.isoformat(),
            },
            status=status.HTTP_201_CREATED,
        )


class Nd30DraftLatestController(_BaseNd30Controller):
    """GET /api/evidences/<id>/drafts/latest/ — lấy bản nháp mới nhất."""

    def get(self, request: Request, evidence_id: UUID) -> Response:
        draft_record = get_latest_evidence_draft(
            evidence_id=evidence_id,
            user=request.user,
            ip_address=_client_ip(request),
        )
        return Response(
            {
                "draft_id": str(draft_record.id),
                "evidence_id": str(draft_record.evidence_id),
                "doc_type": draft_record.doc_type,
                "draft_data": draft_record.draft_json,
                "created_by_name": draft_record.created_by.full_name,
                "created_at": draft_record.created_at.isoformat(),
                "updated_at": draft_record.updated_at.isoformat(),
            },
            status=status.HTTP_200_OK,
        )


class Nd30ComposeController(_BaseNd30Controller):
    """POST /api/evidences/<id>/compose/ — dựng DOCX + PDF, tạo evidence_version mới + full_report."""

    parser_classes = [JSONParser]

    def post(self, request: Request, evidence_id: UUID) -> Response:
        if not isinstance(request.data, dict):
            return _error_response(
                code="INVALID_REQUEST_BODY",
                message_vi="Thân yêu cầu phải là JSON object DraftData.",
                http_status=status.HTTP_400_BAD_REQUEST,
            )

        payload = dict(request.data)
        change_note = payload.pop("change_note", None)
        language_code = str(payload.pop("language_code", "vi") or "vi")
        draft_payload = payload.get("draft_data") if isinstance(payload.get("draft_data"), dict) else payload

        result = compose_evidence_version(
            evidence_id=evidence_id,
            payload=draft_payload,
            user=request.user,
            change_note=str(change_note) if change_note is not None else None,
            language_code=language_code,
            ip_address=_client_ip(request),
        )

        docx_dl = reverse("evidence_files:secure-download", kwargs={"file_id": result.docx_file.id})
        pdf_dl = reverse("evidence_files:secure-download", kwargs={"file_id": result.pdf_file.id})

        return Response(
            {
                "evidence_id": str(result.evidence.id),
                "evidence_code": result.evidence.code,
                "version_id": str(result.version.id),
                "version_no": result.version.version_no,
                "language_code": result.version.language_code,
                "source": result.version.source,
                "status": result.version.status,
                "file_sha256": result.version.file_sha256,
                "docx_file_id": str(result.docx_file.id),
                "pdf_file_id": str(result.pdf_file.id),
                "docx_download_url": request.build_absolute_uri(docx_dl),
                "pdf_download_url": request.build_absolute_uri(pdf_dl),
                "format_score": result.version.format_score,
                "report": result.report.to_dict(),
            },
            status=status.HTTP_201_CREATED,
        )


class Nd30ImportController(_BaseNd30Controller):
    """POST /api/nd30/import/ — trích cấu trúc DraftData từ .docx / .pdf có lớp chữ / .txt."""

    parser_classes = [MultiPartParser, FormParser]

    def post(self, request: Request) -> Response:
        uploaded_file = request.FILES.get("file")
        if uploaded_file is None:
            return _error_response(
                code="MISSING_FILE",
                message_vi="Thiếu trường tệp 'file' trong multipart/form-data.",
                http_status=status.HTTP_400_BAD_REQUEST,
                details={"field": "file"},
            )

        evidence_id = request.data.get("evidence_id") or request.query_params.get("evidence_id")
        result = import_nd30_document(
            uploaded_file=uploaded_file,
            user=request.user,
            evidence_id=evidence_id,
            ip_address=_client_ip(request),
        )
        return Response(result.to_dict(), status=status.HTTP_200_OK)


class Nd30FormatCheckController(_BaseNd30Controller):
    """POST /api/evidence-versions/<id>/format-check/ — chạy lại soát lỗi thể thức + chính tả."""

    parser_classes = [JSONParser]

    def post(self, request: Request, version_id: UUID) -> Response:
        doc_type = None
        if isinstance(request.data, dict) and request.data.get("doc_type"):
            doc_type = str(request.data["doc_type"]).strip()

        report = run_version_format_check(
            version_id=version_id,
            user=request.user,
            doc_type=doc_type,
            ip_address=_client_ip(request),
        )
        return Response(
            {
                "version_id": str(version_id),
                "format_score": report.total_score,
                "report": report.to_dict(),
            },
            status=status.HTTP_200_OK,
        )


class Nd30AutofixController(_BaseNd30Controller):
    """POST /api/evidence-versions/<id>/autofix/ — S-3 tự sửa thể thức và văn bản, tạo phiên bản mới."""

    parser_classes = [JSONParser]

    def post(self, request: Request, version_id: UUID) -> Response:
        doc_type = None
        if isinstance(request.data, dict) and request.data.get("doc_type"):
            doc_type = str(request.data["doc_type"]).strip()

        result = run_version_autofix(
            version_id=version_id,
            user=request.user,
            doc_type=doc_type,
            ip_address=_client_ip(request),
        )
        new_ver = result.new_version
        return Response(
            {
                "source_version_id": str(result.source_version.id),
                "version_id": str(new_ver.id),
                "version_no": new_ver.version_no,
                "source": new_ver.source,
                "status": new_ver.status,
                "file_sha256": new_ver.file_sha256,
                "format_score": new_ver.format_score,
                "fixed_ids": list(result.fixed_ids),
                "skipped_ids": list(result.skipped_ids),
                "before_report": result.before_report.to_dict(),
                "after_report": result.after_report.to_dict(),
            },
            status=status.HTTP_201_CREATED,
        )


class Nd30DocTypesController(_BaseNd30Controller):
    """GET /api/nd30/doc-types/ — cấu hình hiển thị các loại văn bản NĐ 30/2020."""

    def get(self, request: Request) -> Response:
        doc_types = get_doc_types_config(request.user, ip_address=_client_ip(request))
        return Response({"doc_types": doc_types}, status=status.HTTP_200_OK)


class Nd30RulesController(_BaseNd30Controller):
    """GET /api/nd30/rules/ — cấu hình hiển thị bộ quy tắc NĐ 30/2020."""

    def get(self, request: Request) -> Response:
        rules_payload = get_rules_config(request.user, ip_address=_client_ip(request))
        return Response(rules_payload, status=status.HTTP_200_OK)

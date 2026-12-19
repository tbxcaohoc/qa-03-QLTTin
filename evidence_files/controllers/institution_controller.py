from __future__ import annotations

from datetime import date
from uuid import UUID

from django.core.exceptions import PermissionDenied, ValidationError
from rest_framework import status
from rest_framework.permissions import IsAuthenticated
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from evidence_files.nd30.institution_profile import InstitutionProfileError
from evidence_files.nd30.loader import RuleSetError
from evidence_files.services.auth_client import SubsystemAPermissionService
from evidence_files.services.institution_service import get_profile, suggest_so_ky_hieu


def _parse_optional_uuid(raw: str | None) -> UUID | None:
    if not raw or not str(raw).strip():
        return None
    try:
        return UUID(str(raw).strip())
    except (ValueError, TypeError):
        return None


class InstitutionProfileController(APIView):
    """
    GET /api/nd30/institution-profile/?program_id=
    Trả về hồ sơ cơ quan ban hành văn bản (chỉ đọc từ Phân hệ A / tệp cấu hình).
    """

    permission_classes = [IsAuthenticated]

    def get(self, request: Request) -> Response:
        raw_program_id = request.query_params.get("program_id") or None
        program_uuid = _parse_optional_uuid(raw_program_id)

        try:
            SubsystemAPermissionService.assert_can_list_evidences(
                request.user, program_id=program_uuid
            )
            profile = get_profile(program_id=raw_program_id)
        except PermissionDenied as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_403_FORBIDDEN)
        except InstitutionProfileError as exc:
            err_msg = str(exc)
            http_status = (
                status.HTTP_404_NOT_FOUND
                if "Không tìm thấy" in err_msg
                else status.HTTP_503_SERVICE_UNAVAILABLE
            )
            return Response({"detail": err_msg}, status=http_status)

        return Response(profile.to_dict(), status=status.HTTP_200_OK)


class NextNumberController(APIView):
    """
    GET /api/nd30/next-number/?doc_type=QD&year=2026
    Gợi ý số và ký hiệu văn bản tiếp theo theo cơ quan / loại văn bản / năm (không ghi CSDL).
    """

    permission_classes = [IsAuthenticated]

    def get(self, request: Request) -> Response:
        doc_type = (request.query_params.get("doc_type") or "").strip()
        if not doc_type:
            return Response(
                {"detail": "Thiếu tham số bắt buộc 'doc_type' (ví dụ: QD, CV, TB, KH, BC, BB, TTR, HD)."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        raw_year = request.query_params.get("year")
        if raw_year is not None and str(raw_year).strip() != "":
            try:
                target_year = int(str(raw_year).strip())
            except ValueError:
                return Response(
                    {"detail": f"Tham số 'year' không hợp lệ: '{raw_year}'."},
                    status=status.HTTP_400_BAD_REQUEST,
                )
        else:
            target_year = date.today().year

        raw_program_id = request.query_params.get("program_id") or None
        program_uuid = _parse_optional_uuid(raw_program_id)
        don_vi_soan = (request.query_params.get("don_vi_soan") or "").strip() or None

        try:
            SubsystemAPermissionService.assert_can_list_evidences(
                request.user, program_id=program_uuid
            )
            suggestion = suggest_so_ky_hieu(
                doc_type=doc_type,
                year=target_year,
                program_id=raw_program_id,
                don_vi_soan=don_vi_soan,
            )
        except PermissionDenied as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_403_FORBIDDEN)
        except InstitutionProfileError as exc:
            err_msg = str(exc)
            http_status = (
                status.HTTP_404_NOT_FOUND
                if "Không tìm thấy" in err_msg
                else status.HTTP_503_SERVICE_UNAVAILABLE
            )
            return Response({"detail": err_msg}, status=http_status)
        except (RuleSetError, ValidationError, ValueError) as exc:
            detail = exc.messages[0] if getattr(exc, "messages", None) else str(exc)
            return Response({"detail": detail}, status=status.HTTP_400_BAD_REQUEST)

        return Response(suggestion.to_dict(), status=status.HTTP_200_OK)

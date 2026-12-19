from uuid import UUID
from django.core.exceptions import PermissionDenied, ValidationError
from django.http import FileResponse
from rest_framework import status
from rest_framework.parsers import JSONParser, MultiPartParser
from rest_framework.permissions import IsAuthenticated
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from evidence_files.models import Evidence
from evidence_files.repositories.evidence_repo import EvidenceRepository
from evidence_files.serializers.evidence_serializers import (
    AuditLogSerializer,
    CreateFromTemplateRequestSerializer,
    DocumentTemplateSerializer,
    DuplicateCandidateSerializer,
    EvidenceVersionSerializer,
    TransitionStatusRequestSerializer,
    UploadExternalFileRequestSerializer,
)
from evidence_files.services.auth_client import SubsystemAPermissionService
from evidence_files.services.evidence_service import EvidenceService


def _client_ip(request: Request) -> str | None:
    forwarded = request.META.get("HTTP_X_FORWARDED_FOR")
    if forwarded:
        return forwarded.split(",")[0].strip()
    return request.META.get("REMOTE_ADDR")


class TemplateListController(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request: Request) -> Response:
        try:
            SubsystemAPermissionService.assert_can_view_templates(request.user)
        except PermissionDenied as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_403_FORBIDDEN)
        ssv_id = request.query_params.get("standard_set_version_id")
        templates = EvidenceRepository.list_active_templates(UUID(ssv_id) if ssv_id else None)
        return Response(DocumentTemplateSerializer(templates, many=True).data)


class EvidenceTreeController(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request: Request) -> Response:
        ssv_id = request.query_params.get("standard_set_version_id")
        if not ssv_id:
            return Response(
                {"detail": "Thiếu tham số standard_set_version_id."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        tp_id = request.query_params.get("program_id") or request.query_params.get(
            "training_program_id"
        )
        try:
            SubsystemAPermissionService.assert_can_list_evidences(
                request.user, program_id=UUID(tp_id) if tp_id else None
            )
        except PermissionDenied as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_403_FORBIDDEN)
        tree = EvidenceRepository.list_evidence_tree(
            standard_set_version_id=UUID(ssv_id),
            program_id=UUID(tp_id) if tp_id else None,
            status=request.query_params.get("status") or None,
            q=request.query_params.get("q") or request.query_params.get("search") or None,
        )
        return Response({"standards": tree})


class EvidenceVersionListController(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request: Request, evidence_id: UUID) -> Response:
        evidence = Evidence.objects.filter(id=evidence_id).first()
        if evidence is None:
            return Response({"detail": "Không tìm thấy minh chứng."}, status=status.HTTP_404_NOT_FOUND)
        try:
            SubsystemAPermissionService.assert_can_view_evidence(request.user, evidence)
        except PermissionDenied as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_403_FORBIDDEN)
        versions = EvidenceRepository.list_versions(evidence_id)
        return Response(EvidenceVersionSerializer(versions, many=True).data)


class CreateFromTemplateController(APIView):
    permission_classes = [IsAuthenticated]
    parser_classes = [JSONParser]

    def post(self, request: Request) -> Response:
        serializer = CreateFromTemplateRequestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        try:
            version = EvidenceService.create_docx_from_template(
                user_id=request.user.id,
                evidence_id=serializer.validated_data["evidence_id"],
                template_id=serializer.validated_data["template_id"],
                context_data=serializer.validated_data["context_data"],
                change_note=serializer.validated_data["change_note"],
                ip_address=_client_ip(request),
            )
        except PermissionDenied as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_403_FORBIDDEN)
        except ValidationError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)
        return Response(EvidenceVersionSerializer(version).data, status=status.HTTP_201_CREATED)


class UploadExternalFileController(APIView):
    permission_classes = [IsAuthenticated]
    parser_classes = [MultiPartParser]

    def post(self, request: Request) -> Response:
        serializer = UploadExternalFileRequestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        uploaded = serializer.validated_data["file"]
        try:
            version, duplicates = EvidenceService.upload_external_file(
                user_id=request.user.id,
                evidence_id=serializer.validated_data["evidence_id"],
                filename=uploaded.name,
                mime_type=uploaded.content_type or "",
                content=uploaded.read(),
                change_note=serializer.validated_data["change_note"],
                ip_address=_client_ip(request),
            )
        except PermissionDenied as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_403_FORBIDDEN)
        except ValidationError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)
        return Response(
            {
                "version": EvidenceVersionSerializer(version).data,
                "duplicates": DuplicateCandidateSerializer(duplicates, many=True).data,
            },
            status=status.HTTP_201_CREATED,
        )


class OpenEditSessionController(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request: Request, version_id: UUID) -> Response:
        try:
            payload = EvidenceService.open_onlyoffice_session(
                user_id=request.user.id,
                version_id=version_id,
                ip_address=_client_ip(request),
            )
        except PermissionDenied as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_403_FORBIDDEN)
        except ValidationError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)
        return Response(payload, status=status.HTTP_201_CREATED)


class TransitionVersionStatusController(APIView):
    permission_classes = [IsAuthenticated]
    parser_classes = [JSONParser]

    def post(self, request: Request, version_id: UUID) -> Response:
        serializer = TransitionStatusRequestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        try:
            version = EvidenceService.transition_version_status(
                user_id=request.user.id,
                version_id=version_id,
                target_status=serializer.validated_data["target_status"],
                comment=serializer.validated_data["comment"],
                ip_address=_client_ip(request),
            )
        except PermissionDenied as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_403_FORBIDDEN)
        except ValidationError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)
        return Response(EvidenceVersionSerializer(version).data)


class SecureFileDownloadController(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request: Request, file_id: UUID):
        try:
            stored_file, safe_path = EvidenceService.authorize_file_download(
                user_id=request.user.id,
                file_id=file_id,
            )
        except PermissionDenied as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_403_FORBIDDEN)
        except ValidationError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_404_NOT_FOUND)

        response = FileResponse(
            safe_path.open("rb"),
            content_type=stored_file.mime_type,
            as_attachment=True,
            filename=stored_file.original_filename,
        )
        response["X-Content-Type-Options"] = "nosniff"
        return response


class EvidenceAuditLogController(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request: Request, evidence_id: UUID) -> Response:
        evidence = Evidence.objects.filter(id=evidence_id).first()
        if evidence is None:
            return Response({"detail": "Không tìm thấy minh chứng."}, status=status.HTTP_404_NOT_FOUND)
        try:
            SubsystemAPermissionService.assert_can_view_audit_logs(request.user, evidence)
        except PermissionDenied as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_403_FORBIDDEN)
        versions = EvidenceRepository.list_versions(evidence_id)
        record_ids = [evidence_id, *[v.id for v in versions]]
        logs = EvidenceRepository.list_audit_logs_for_records(record_ids)
        return Response(AuditLogSerializer(logs, many=True).data)

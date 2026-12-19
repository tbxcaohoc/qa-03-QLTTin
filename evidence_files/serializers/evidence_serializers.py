from rest_framework import serializers
from evidence_files.constants import EvidenceVersionStatus
from evidence_files.models import (
    AuditLog,
    DocumentTemplate,
    EvidenceDuplicateCandidate,
    EvidenceVersion,
    StoredFile,
)


class StoredFileSerializer(serializers.ModelSerializer):
    class Meta:
        model = StoredFile
        fields = [
            "id",
            "original_filename",
            "mime_type",
            "size_bytes",
            "sha256_hash",
            "created_at",
        ]
        read_only_fields = fields


class DocumentTemplateSerializer(serializers.ModelSerializer):
    template_filename = serializers.CharField(source="file.original_filename", read_only=True)

    class Meta:
        model = DocumentTemplate
        fields = [
            "id",
            "code",
            "name",
            "description",
            "requirement_id",
            "status",
            "schema_fields",
            "standard_set_version_id",
            "template_filename",
            "is_active",
        ]
        read_only_fields = fields


class DuplicateCandidateSerializer(serializers.ModelSerializer):
    matched_evidence_code = serializers.CharField(source="matched_version.evidence.code", read_only=True)
    matched_version_no = serializers.IntegerField(source="matched_version.version_no", read_only=True)

    class Meta:
        model = EvidenceDuplicateCandidate
        fields = [
            "id",
            "matched_version_id",
            "matched_evidence_code",
            "matched_version_no",
            "sha256_hash",
            "similarity_score",
            "status",
            "detected_at",
        ]
        read_only_fields = fields


class EvidenceVersionSerializer(serializers.ModelSerializer):
    docx_file = StoredFileSerializer(read_only=True)
    pdf_file = StoredFileSerializer(read_only=True)
    created_by_name = serializers.CharField(source="created_by.full_name", read_only=True)
    status_label = serializers.CharField(source="get_status_display", read_only=True)
    duplicate_candidates = DuplicateCandidateSerializer(many=True, read_only=True)

    class Meta:
        model = EvidenceVersion
        fields = [
            "id",
            "evidence_id",
            "version_no",
            "language_code",
            "status",
            "status_label",
            "source",
            "file_sha256",
            "change_note",
            "created_by_name",
            "created_at",
            "updated_at",
            "docx_file",
            "pdf_file",
            "duplicate_candidates",
        ]
        read_only_fields = fields


class CreateFromTemplateRequestSerializer(serializers.Serializer):
    evidence_id = serializers.UUIDField()
    template_id = serializers.UUIDField()
    context_data = serializers.DictField(child=serializers.CharField(allow_blank=True))
    change_note = serializers.CharField(required=False, allow_blank=True, default="")


class UploadExternalFileRequestSerializer(serializers.Serializer):
    evidence_id = serializers.UUIDField()
    file = serializers.FileField()
    change_note = serializers.CharField(required=False, allow_blank=True, default="")


class TransitionStatusRequestSerializer(serializers.Serializer):
    target_status = serializers.ChoiceField(choices=EvidenceVersionStatus.choices)
    comment = serializers.CharField(required=False, allow_blank=True, default="")


class AuditLogSerializer(serializers.ModelSerializer):
    actor_name = serializers.CharField(source="actor.full_name", read_only=True, default="")

    class Meta:
        model = AuditLog
        fields = [
            "id",
            "actor_name",
            "action",
            "table_name",
            "record_id",
            "old_values",
            "new_values",
            "created_at",
        ]
        read_only_fields = fields

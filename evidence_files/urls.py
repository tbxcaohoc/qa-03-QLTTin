from django.urls import path
from evidence_files.controllers.approval_controller import (
    ApproveEvidenceController,
    RejectEvidenceController,
    ReplaceEvidenceController,
    SubmitApprovalController,
)
from evidence_files.controllers.download_controller import (
    VersionCompareController,
    VersionDownloadController,
    VersionPreviewController,
    VersionRestoreController,
)
from evidence_files.controllers.edit_session_controller import (
    EditSessionAbortController,
    EditSessionHeartbeatController,
    EditSessionOpenController,
)
from evidence_files.controllers.evidence_controller import (
    EvidenceListController,
    EvidenceTreeApiController,
    EvidenceUploadController,
    EvidenceVersionsController,
)
from evidence_files.controllers.generate_controller import GenerateEvidenceController
from evidence_files.controllers.institution_controller import (
    InstitutionProfileController,
    NextNumberController,
)
from evidence_files.controllers.nd30_controller import (
    Nd30AutofixController,
    Nd30ComposeController,
    Nd30DocTypesController,
    Nd30DraftLatestController,
    Nd30DraftSaveController,
    Nd30FormatCheckController,
    Nd30ImportController,
    Nd30PreviewController,
    Nd30RulesController,
)
from evidence_files.controllers.onlyoffice_controller import (
    OnlyOfficeCallbackController,
    OnlyOfficeEditorConfigController,
)
from evidence_files.controllers.views import (
    CreateFromTemplateController,
    EvidenceAuditLogController,
    EvidenceTreeController,
    EvidenceVersionListController,
    OpenEditSessionController,
    SecureFileDownloadController,
    TemplateListController,
    TransitionVersionStatusController,
    UploadExternalFileController,
)

app_name = "evidence_files"

urlpatterns = [
    path("templates/", TemplateListController.as_view(), name="template-list"),
    path("tree/", EvidenceTreeController.as_view(), name="evidence-tree"),
    path("evidences/<uuid:evidence_id>/versions/", EvidenceVersionListController.as_view(), name="version-list"),
    path("evidences/<uuid:evidence_id>/audit-logs/", EvidenceAuditLogController.as_view(), name="audit-log-list"),
    path("generate/", GenerateEvidenceController.as_view(), name="generate-from-template"),
    path(
        "api/evidences/tree/",
        EvidenceTreeApiController.as_view(),
        name="api-evidence-tree",
    ),
    path(
        "api/evidences/",
        EvidenceListController.as_view(),
        name="api-evidence-list",
    ),
    path(
        "api/evidences/<uuid:evidence_id>/upload/",
        EvidenceUploadController.as_view(),
        name="evidence-upload",
    ),
    path(
        "api/evidences/<uuid:evidence_id>/versions/",
        EvidenceVersionsController.as_view(),
        name="evidence-versions",
    ),
    path(
        "api/evidences/<uuid:evidence_id>/drafts/",
        Nd30DraftSaveController.as_view(),
        name="nd30-draft-save",
    ),
    path(
        "api/evidences/<uuid:evidence_id>/drafts/latest/",
        Nd30DraftLatestController.as_view(),
        name="nd30-draft-latest",
    ),
    path(
        "api/evidences/<uuid:evidence_id>/compose/",
        Nd30ComposeController.as_view(),
        name="nd30-compose",
    ),
    path(
        "api/evidences/<uuid:evidence_id>/replace/",
        ReplaceEvidenceController.as_view(),
        name="evidence-replace",
    ),
    path(
        "api/evidence-versions/compare/",
        VersionCompareController.as_view(),
        name="version-compare",
    ),
    path(
        "api/evidence-versions/<uuid:version_id>/download/",
        VersionDownloadController.as_view(),
        name="version-download",
    ),
    path(
        "api/evidence-versions/<uuid:version_id>/preview/",
        VersionPreviewController.as_view(),
        name="version-preview",
    ),
    path(
        "api/evidence-versions/<uuid:version_id>/restore/",
        VersionRestoreController.as_view(),
        name="version-restore",
    ),
    path(
        "api/evidence-versions/<uuid:version_id>/format-check/",
        Nd30FormatCheckController.as_view(),
        name="nd30-format-check",
    ),
    path(
        "api/evidence-versions/<uuid:version_id>/autofix/",
        Nd30AutofixController.as_view(),
        name="nd30-autofix",
    ),
    path(
        "api/evidence-versions/<uuid:version_id>/submit/",
        SubmitApprovalController.as_view(),
        name="version-submit",
    ),
    path(
        "api/approval-events/<uuid:approval_event_id>/approve/",
        ApproveEvidenceController.as_view(),
        name="approval-event-approve",
    ),
    path(
        "api/approval-events/<uuid:approval_event_id>/reject/",
        RejectEvidenceController.as_view(),
        name="approval-event-reject",
    ),
    path(
        "api/evidence-versions/<uuid:version_id>/editor-config/",
        OnlyOfficeEditorConfigController.as_view(),
        name="onlyoffice-editor-config",
    ),
    path(
        "api/evidence-versions/<uuid:version_id>/edit-sessions/",
        EditSessionOpenController.as_view(),
        name="edit-session-open",
    ),
    path(
        "api/edit-sessions/<uuid:session_id>/heartbeat/",
        EditSessionHeartbeatController.as_view(),
        name="edit-session-heartbeat",
    ),
    path(
        "api/edit-sessions/<uuid:session_id>/abort/",
        EditSessionAbortController.as_view(),
        name="edit-session-abort",
    ),
    path(
        "onlyoffice/callback/<uuid:version_id>/",
        OnlyOfficeCallbackController.as_view(),
        name="onlyoffice-callback",
    ),
    path(
        "api/nd30/institution-profile/",
        InstitutionProfileController.as_view(),
        name="nd30-institution-profile",
    ),
    path(
        "api/nd30/next-number/",
        NextNumberController.as_view(),
        name="nd30-next-number",
    ),
    path(
        "api/nd30/preview/",
        Nd30PreviewController.as_view(),
        name="nd30-preview",
    ),
    path(
        "api/nd30/import/",
        Nd30ImportController.as_view(),
        name="nd30-import",
    ),
    path(
        "api/nd30/doc-types/",
        Nd30DocTypesController.as_view(),
        name="nd30-doc-types",
    ),
    path(
        "api/nd30/rules/",
        Nd30RulesController.as_view(),
        name="nd30-rules",
    ),
    path("versions/create-from-template/", CreateFromTemplateController.as_view(), name="create-from-template"),
    path("versions/upload/", UploadExternalFileController.as_view(), name="upload-external"),
    path("versions/<uuid:version_id>/edit-session/", OpenEditSessionController.as_view(), name="open-edit-session"),
    path("versions/<uuid:version_id>/transition/", TransitionVersionStatusController.as_view(), name="transition-status"),
    path("files/<uuid:file_id>/download/", SecureFileDownloadController.as_view(), name="secure-download"),
]

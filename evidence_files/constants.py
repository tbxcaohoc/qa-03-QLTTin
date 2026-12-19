from django.db import models


class EvidenceVersionStatus(models.TextChoices):
    DRAFT = "DRAFT", "Đang soạn"
    SUBMITTED = "SUBMITTED", "Chờ phê duyệt"
    APPROVED = "APPROVED", "Đã phê duyệt"
    SUPERSEDED = "SUPERSEDED", "Đã thay thế"
    REJECTED = "REJECTED", "Từ chối"


VALID_STATUS_TRANSITIONS = {
    EvidenceVersionStatus.DRAFT: {EvidenceVersionStatus.SUBMITTED},
    EvidenceVersionStatus.SUBMITTED: {
        EvidenceVersionStatus.APPROVED,
        EvidenceVersionStatus.REJECTED,
    },
    EvidenceVersionStatus.REJECTED: {
        EvidenceVersionStatus.DRAFT,
        EvidenceVersionStatus.SUBMITTED,
    },
    EvidenceVersionStatus.APPROVED: {EvidenceVersionStatus.SUPERSEDED},
    EvidenceVersionStatus.SUPERSEDED: set(),
}


class EvidenceVersionSource(models.TextChoices):
    TEMPLATE = "TEMPLATE", "Tạo từ mẫu DOCX"
    EDITOR = "EDITOR", "Biên tập OnlyOffice"
    UPLOAD = "UPLOAD", "Tải lên tập tin ngoài"
    RESTORE = "RESTORE", "Khôi phục phiên bản cũ"
    AUTOFIX = "AUTOFIX", "Tự sửa thể thức NĐ 30/2020"


class DocumentTemplateStatus(models.TextChoices):
    DRAFT = "DRAFT", "Bản nháp"
    APPROVED = "APPROVED", "Đã phê duyệt"
    ARCHIVED = "ARCHIVED", "Đã lưu trữ"


class DocEditSessionStatus(models.TextChoices):
    OPENED = "OPENED", "Đang mở biên tập"
    SAVED = "SAVED", "Đã lưu phiên bản"
    ABORTED = "ABORTED", "Đã hủy"


class DuplicateCandidateStatus(models.TextChoices):
    PENDING = "PENDING", "Chờ kiểm tra"
    CONFIRMED = "CONFIRMED", "Xác nhận trùng"
    DISMISSED = "DISMISSED", "Bỏ qua"


class AuditAction(models.TextChoices):
    GENERATE_FROM_TEMPLATE = "GENERATE_FROM_TEMPLATE", "Sinh minh chứng từ mẫu DOCX"
    UPLOAD_EVIDENCE = "UPLOAD_EVIDENCE", "Tải lên tập tin minh chứng ngoài"
    CREATE_FROM_TEMPLATE = "EVIDENCE_CREATE_FROM_TEMPLATE", "Tạo DOCX từ mẫu"
    UPLOAD_EXTERNAL = "EVIDENCE_UPLOAD_EXTERNAL", "Tải lên minh chứng ngoài"
    OPEN_EDIT_SESSION = "EVIDENCE_OPEN_EDIT_SESSION", "Mở phiên OnlyOffice"
    ABORT_EDIT_SESSION = "EVIDENCE_ABORT_EDIT_SESSION", "Hủy phiên biên tập OnlyOffice"
    EXPIRE_EDIT_SESSION = "EVIDENCE_EXPIRE_EDIT_SESSION", "Hết hạn phiên biên tập OnlyOffice"
    SAVE_EDIT_SESSION = "EVIDENCE_SAVE_EDIT_SESSION", "Lưu phiên OnlyOffice"
    ONLYOFFICE_CALLBACK_SAVED = "ONLYOFFICE_CALLBACK_SAVED", "Lưu phiên bản mới từ callback OnlyOffice"
    ONLYOFFICE_JWT_INVALID = "ONLYOFFICE_JWT_INVALID", "Từ chối callback OnlyOffice do sai JWT"
    ONLYOFFICE_HASH_MISMATCH = "ONLYOFFICE_HASH_MISMATCH", "Từ chối callback OnlyOffice do sai SHA-256"
    TRANSITION_STATUS = "EVIDENCE_TRANSITION_STATUS", "Chuyển trạng thái phiên bản"
    SUPERSEDE_VERSION = "EVIDENCE_SUPERSEDE_VERSION", "Thay thế phiên bản hiện hành"
    DETECT_DUPLICATE = "EVIDENCE_DETECT_DUPLICATE", "Phát hiện trùng lặp tập tin"
    DOWNLOAD = "DOWNLOAD", "Tải xuống tập tin minh chứng"
    RESTORE_VERSION = "RESTORE_VERSION", "Khôi phục phiên bản minh chứng"
    APPROVAL_SUBMIT = "APPROVAL_SUBMIT", "Gửi phê duyệt phiên bản minh chứng"
    APPROVAL_APPROVE = "APPROVAL_APPROVE", "Phê duyệt phiên bản minh chứng"
    APPROVAL_REJECT = "APPROVAL_REJECT", "Từ chối phiên bản minh chứng"
    APPROVAL_REPLACE = "APPROVAL_REPLACE", "Thay thế phiên bản minh chứng"
    FORMAT_CHECK = "FORMAT_CHECK", "Kiểm tra thể thức NĐ 30/2020"
    AUTOFIX_FORMAT = "AUTOFIX_FORMAT", "Tự sửa lỗi thể thức NĐ 30/2020"
    ND30_PREVIEW = "ND30_PREVIEW", "Xem trước PDF NĐ 30/2020"
    ND30_SAVE_DRAFT = "ND30_SAVE_DRAFT", "Lưu nháp dữ liệu soạn thảo NĐ 30/2020"
    ND30_COMPOSE = "ND30_COMPOSE", "Soạn và dựng phiên bản minh chứng NĐ 30/2020"
    ND30_IMPORT = "ND30_IMPORT", "Nhập và trích cấu trúc văn bản NĐ 30/2020"
    ND30_VIEW_CONFIG = "ND30_VIEW_CONFIG", "Xem cấu hình quy tắc NĐ 30/2020"


class ApprovalAction(models.TextChoices):
    SUBMIT = "SUBMIT", "Gửi phê duyệt"
    APPROVE = "APPROVE", "Phê duyệt"
    REPLACE = "REPLACE", "Thay thế"
    REJECT = "REJECT", "Từ chối"


class RoleCode(models.TextChoices):
    ADMIN = "ADMIN", "Quản trị hệ thống"
    QA_MANAGER = "QA_MANAGER", "Quản lý ĐBCL"
    APPROVER = "APPROVER", "Người phê duyệt"
    EVIDENCE_OWNER = "EVIDENCE_OWNER", "Người phụ trách minh chứng"
    VIEWER = "VIEWER", "Người xem"


APPROVER_ROLE_CODES = frozenset({RoleCode.ADMIN, RoleCode.QA_MANAGER, RoleCode.APPROVER})
EDITOR_ROLE_CODES = frozenset(
    {RoleCode.ADMIN, RoleCode.QA_MANAGER, RoleCode.APPROVER, RoleCode.EVIDENCE_OWNER}
)
READER_ROLE_CODES = frozenset(
    {RoleCode.ADMIN, RoleCode.QA_MANAGER, RoleCode.APPROVER, RoleCode.EVIDENCE_OWNER, RoleCode.VIEWER}
)

ALLOWED_UPLOAD_EXTENSIONS = frozenset({"docx", "pdf"})
ALLOWED_UPLOAD_MIME_TYPES = frozenset(
    {
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        "application/pdf",
    }
)
MAX_UPLOAD_SIZE_BYTES = 50 * 1024 * 1024


class PermissionCode(models.TextChoices):
    EVIDENCE_VIEW = "evidence.view", "Xem danh sách và cây minh chứng"
    EVIDENCE_GENERATE = "evidence.generate", "Sinh minh chứng từ mẫu DOCX"
    EVIDENCE_UPLOAD = "evidence.upload", "Tải lên tập tin minh chứng ngoài"
    EVIDENCE_EDIT = "evidence.edit", "Biên tập và khôi phục phiên bản minh chứng"
    EVIDENCE_DOWNLOAD = "evidence.download", "Tải xuống và xem trước tập tin minh chứng"
    EVIDENCE_SUBMIT = "evidence.submit", "Gửi phê duyệt phiên bản minh chứng"
    EVIDENCE_APPROVE = "evidence.approve", "Phê duyệt phiên bản minh chứng"
    EVIDENCE_REJECT = "evidence.reject", "Từ chối phiên bản minh chứng"
    EVIDENCE_REPLACE = "evidence.replace", "Thay thế phiên bản minh chứng"
    EVIDENCE_AUDIT_VIEW = "evidence.audit.view", "Xem nhật ký thao tác minh chứng"
    EVIDENCE_SESSION_ABORT_ANY = "evidence.session.abort_any", "Hủy phiên biên tập của người khác"
    TEMPLATE_VIEW = "template.view", "Xem danh sách mẫu văn bản"


EVIDENCE_STATUS_LABELS: dict[str, str] = {
    EvidenceVersionStatus.DRAFT: "Đang soạn",
    EvidenceVersionStatus.SUBMITTED: "Chờ duyệt",
    EvidenceVersionStatus.APPROVED: "Đã duyệt",
    EvidenceVersionStatus.SUPERSEDED: "Đã thay thế",
    EvidenceVersionStatus.REJECTED: "Từ chối",
}


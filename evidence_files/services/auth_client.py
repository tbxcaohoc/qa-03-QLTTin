from typing import Optional
from uuid import UUID
from django.core.exceptions import PermissionDenied
from evidence_files.constants import (
    APPROVER_ROLE_CODES,
    EDITOR_ROLE_CODES,
    PermissionCode,
    READER_ROLE_CODES,
    RoleCode,
)
from evidence_files.models import Profile
from evidence_files.repositories.evidence_repo import EvidenceRepository


PERMISSION_ROLE_MAP: dict[str, frozenset[str]] = {
    PermissionCode.EVIDENCE_VIEW: READER_ROLE_CODES,
    PermissionCode.EVIDENCE_DOWNLOAD: READER_ROLE_CODES,
    PermissionCode.EVIDENCE_AUDIT_VIEW: READER_ROLE_CODES,
    PermissionCode.TEMPLATE_VIEW: READER_ROLE_CODES,
    PermissionCode.EVIDENCE_GENERATE: EDITOR_ROLE_CODES,
    PermissionCode.EVIDENCE_UPLOAD: EDITOR_ROLE_CODES,
    PermissionCode.EVIDENCE_EDIT: EDITOR_ROLE_CODES,
    PermissionCode.EVIDENCE_SUBMIT: EDITOR_ROLE_CODES,
    PermissionCode.EVIDENCE_APPROVE: APPROVER_ROLE_CODES,
    PermissionCode.EVIDENCE_REJECT: APPROVER_ROLE_CODES,
    PermissionCode.EVIDENCE_REPLACE: APPROVER_ROLE_CODES,
    PermissionCode.EVIDENCE_SESSION_ABORT_ANY: frozenset({RoleCode.ADMIN, RoleCode.QA_MANAGER}),
}

_OWNER_SCOPED_PERMISSIONS = frozenset(
    {
        PermissionCode.EVIDENCE_EDIT,
        PermissionCode.EVIDENCE_UPLOAD,
        PermissionCode.EVIDENCE_SUBMIT,
    }
)
_VIEW_SCOPED_PERMISSIONS = frozenset(
    {
        PermissionCode.EVIDENCE_VIEW,
        PermissionCode.EVIDENCE_DOWNLOAD,
        PermissionCode.EVIDENCE_AUDIT_VIEW,
    }
)


class SubsystemAPermissionService:
    """
    Cổng gọi dịch vụ phân quyền của Phân hệ A (profiles, roles, user_roles).
    Controller không tự kiểm tra role; mọi endpoint kiểm tra theo permission_code cụ thể tại đây.
    """

    @staticmethod
    def resolve_profile(user) -> Profile:
        if isinstance(user, Profile):
            profile = user
        elif isinstance(user, dict) and user.get("id"):
            profile = Profile.objects.filter(id=user["id"], is_active=True).first()
        else:
            user_id = getattr(user, "user_id", None) or getattr(user, "id", None)
            profile = EvidenceRepository.get_profile_by_user_id(user_id) if user_id else None
            if profile is None and user_id is not None:
                profile = Profile.objects.filter(id=user_id, is_active=True).first()

        if profile is None or not profile.is_active:
            raise PermissionDenied("Tài khoản không có hồ sơ hoạt động trong phân hệ A.")
        return profile

    @staticmethod
    def _has_role_for_permission(role_codes: set[str], permission_code: str) -> bool:
        allowed = PERMISSION_ROLE_MAP.get(permission_code, frozenset())
        if any(code in allowed for code in role_codes):
            return True
        if RoleCode.EVIDENCE_OWNER in allowed and any(
            code.startswith("EVIDENCE_OWNER") for code in role_codes
        ):
            return True
        return False

    @classmethod
    def assert_permission(
        cls,
        user,
        permission_code: str,
        *,
        evidence=None,
        program_id: Optional[UUID] = None,
        requirement_id: Optional[UUID] = None,
    ) -> Profile:
        profile = cls.resolve_profile(user)
        role_codes = EvidenceRepository.get_role_codes_for_profile(profile.id)

        if evidence is not None and permission_code in _VIEW_SCOPED_PERMISSIONS:
            if evidence.owner_id == profile.id:
                return profile
            if evidence.org_unit_id and profile.org_unit_id == evidence.org_unit_id:
                return profile
            if cls._has_role_for_permission(role_codes, permission_code):
                return profile
            raise PermissionDenied(
                f"Tài khoản không có quyền '{permission_code}' trên minh chứng này (phân hệ A)."
            )

        if not cls._has_role_for_permission(role_codes, permission_code):
            raise PermissionDenied(
                f"Tài khoản không có quyền '{permission_code}' trong phân hệ A."
            )

        if evidence is not None and permission_code in _OWNER_SCOPED_PERMISSIONS:
            if evidence.owner_id == profile.id:
                return profile
            if evidence.org_unit_id and profile.org_unit_id == evidence.org_unit_id:
                return profile
            if any(code in APPROVER_ROLE_CODES for code in role_codes):
                return profile
            raise PermissionDenied(
                f"Tài khoản không có quyền '{permission_code}' trên minh chứng thuộc đơn vị/CTĐT này."
            )

        return profile

    @classmethod
    def assert_can_generate_evidence(cls, user, requirement_id: UUID) -> Profile:
        return cls.assert_permission(
            user, PermissionCode.EVIDENCE_GENERATE, requirement_id=requirement_id
        )

    @classmethod
    def assert_can_edit_evidence(cls, user, evidence) -> Profile:
        return cls.assert_permission(user, PermissionCode.EVIDENCE_EDIT, evidence=evidence)

    @classmethod
    def assert_can_upload_evidence(cls, user, evidence=None) -> Profile:
        return cls.assert_permission(user, PermissionCode.EVIDENCE_UPLOAD, evidence=evidence)

    @classmethod
    def assert_can_view_evidence(cls, user, evidence) -> Profile:
        return cls.assert_permission(user, PermissionCode.EVIDENCE_VIEW, evidence=evidence)

    @classmethod
    def assert_can_download_evidence(cls, user, evidence) -> Profile:
        return cls.assert_permission(user, PermissionCode.EVIDENCE_DOWNLOAD, evidence=evidence)

    @classmethod
    def assert_can_list_evidences(cls, user, program_id: Optional[UUID] = None) -> Profile:
        return cls.assert_permission(user, PermissionCode.EVIDENCE_VIEW, program_id=program_id)

    @classmethod
    def assert_can_view_templates(cls, user) -> Profile:
        return cls.assert_permission(user, PermissionCode.TEMPLATE_VIEW)

    @classmethod
    def assert_can_view_audit_logs(cls, user, evidence=None) -> Profile:
        return cls.assert_permission(user, PermissionCode.EVIDENCE_AUDIT_VIEW, evidence=evidence)

    @classmethod
    def assert_can_submit_evidence(cls, user, evidence) -> Profile:
        return cls.assert_permission(user, PermissionCode.EVIDENCE_SUBMIT, evidence=evidence)

    @classmethod
    def assert_can_approve_evidence(cls, user, evidence) -> Profile:
        return cls.assert_permission(user, PermissionCode.EVIDENCE_APPROVE, evidence=evidence)

    @classmethod
    def assert_can_reject_evidence(cls, user, evidence) -> Profile:
        return cls.assert_permission(user, PermissionCode.EVIDENCE_REJECT, evidence=evidence)

    @classmethod
    def assert_can_replace_evidence(cls, user, evidence) -> Profile:
        return cls.assert_permission(user, PermissionCode.EVIDENCE_REPLACE, evidence=evidence)

    @classmethod
    def assert_can_abort_other_session(cls, user) -> Profile:
        return cls.assert_permission(user, PermissionCode.EVIDENCE_SESSION_ABORT_ANY)


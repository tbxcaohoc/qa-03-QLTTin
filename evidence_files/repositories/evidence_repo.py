from typing import Iterable, Optional
from uuid import UUID
from django.db import connection
from django.db.models import Max, Prefetch, Q, QuerySet
from evidence_files.constants import (
    ApprovalAction,
    EVIDENCE_STATUS_LABELS,
    EvidenceVersionStatus,
)
from evidence_files.models import (
    ApprovalEvent,
    AuditLog,
    Criterion,
    DocEditSession,
    DocumentTemplate,
    Evidence,
    EvidenceCurrentVersion,
    EvidenceLink,
    EvidenceVersion,
    Profile,
    Standard,
    StoredFile,
    UserRole,
)


class EvidenceRepository:
    """
    Tầng M (Repository): chỉ chứa ORM/SQL thuần cho nhóm D + E và bảng liên quan.
    Không chứa quy tắc nghiệp vụ, không chứa HTTP.
    """

    @staticmethod
    def get_evidence_by_code(
        code: str,
        program_id: Optional[UUID] = None,
    ) -> Optional[Evidence]:
        qs = Evidence.objects.select_related("program", "requirement", "owner", "org_unit").filter(
            code=code
        )
        if program_id is not None:
            qs = qs.filter(program_id=program_id)
        return qs.first()

    @staticmethod
    def list_versions(
        evidence_id: UUID,
        language_code: Optional[str] = None,
    ) -> QuerySet[EvidenceVersion]:
        qs = (
            EvidenceVersion.objects.filter(evidence_id=evidence_id)
            .select_related("docx_file", "pdf_file", "template", "created_by")
            .prefetch_related("duplicate_candidates")
            .order_by("-version_no")
        )
        if language_code:
            qs = qs.filter(language_code=language_code)
        return qs

    @staticmethod
    def lock_evidence_for_update(evidence_id: UUID) -> Evidence:
        """
        Giữ khóa advisory cấp transaction trong PostgreSQL theo hashtext(evidence_id)
        và khóa dòng evidence bằng SELECT ... FOR UPDATE.
        Phải được gọi bên trong transaction.atomic().
        """
        with connection.cursor() as cursor:
            cursor.execute("SELECT pg_advisory_xact_lock(hashtext(%s))", [str(evidence_id)])
        return (
            Evidence.objects.select_for_update()
            .select_related("owner", "org_unit", "program")
            .get(id=evidence_id)
        )

    @staticmethod
    def get_approved_template_for_requirement(requirement_id: UUID) -> Optional[DocumentTemplate]:
        return (
            DocumentTemplate.objects.select_related(
                "file",
                "requirement",
                "requirement__criterion",
                "requirement__criterion__standard",
                "requirement__criterion__standard__standard_set_version",
            )
            .filter(
                requirement_id=requirement_id,
                status="APPROVED",
                is_active=True,
            )
            .order_by("-updated_at")
            .first()
        )

    @staticmethod
    def get_requirement_with_hierarchy(requirement_id: UUID):
        from evidence_files.models import EvidenceRequirement

        return (
            EvidenceRequirement.objects.select_related(
                "criterion",
                "criterion__standard",
                "criterion__standard__standard_set_version",
            )
            .filter(id=requirement_id)
            .first()
        )

    @staticmethod
    def get_or_create_evidence_by_requirement(
        *,
        program_id: UUID,
        requirement_id: UUID,
        criterion_id: UUID,
        standard_set_version_id: UUID,
        owner_id: UUID,
        org_unit_id: Optional[UUID],
        code: str,
        title: str,
    ) -> tuple[Evidence, bool]:
        """
        Truy vấn hoặc khởi tạo evidence theo (program_id, requirement_id) dưới khóa advisory
        cấp transaction để chống race condition. Không chứa quy tắc nghiệp vụ.
        """
        lock_key = f"ev_req:{program_id}:{requirement_id}"
        with connection.cursor() as cursor:
            cursor.execute("SELECT pg_advisory_xact_lock(hashtext(%s))", [lock_key])

        existing = (
            Evidence.objects.select_for_update()
            .filter(program_id=program_id, requirement_id=requirement_id)
            .order_by("created_at")
            .first()
        )
        if existing is not None:
            EvidenceLink.objects.get_or_create(
                evidence=existing,
                criterion_id=criterion_id,
                evidence_requirement_id=requirement_id,
                defaults={"is_primary": True},
            )
            return existing, False

        evidence = Evidence.objects.create(
            code=code,
            title=title,
            program_id=program_id,
            requirement_id=requirement_id,
            standard_set_version_id=standard_set_version_id,
            org_unit_id=org_unit_id,
            owner_id=owner_id,
        )
        EvidenceLink.objects.get_or_create(
            evidence=evidence,
            criterion_id=criterion_id,
            evidence_requirement_id=requirement_id,
            defaults={"is_primary": True},
        )
        return evidence, True

    @classmethod
    def get_next_version_no(cls, evidence_id: UUID) -> int:
        cls.lock_evidence_for_update(evidence_id)
        agg = EvidenceVersion.objects.filter(evidence_id=evidence_id).aggregate(max_no=Max("version_no"))
        return (agg["max_no"] or 0) + 1

    @staticmethod
    def get_profile_by_user_id(user_id: UUID) -> Optional[Profile]:
        return Profile.objects.select_related("org_unit").filter(user_id=user_id, is_active=True).first()

    @staticmethod
    def get_role_codes_for_profile(profile_id: UUID) -> set[str]:
        return set(
            UserRole.objects.filter(profile_id=profile_id)
            .select_related("role")
            .values_list("role__code", flat=True)
        )

    @staticmethod
    def list_active_templates(standard_set_version_id: Optional[UUID] = None) -> QuerySet[DocumentTemplate]:
        qs = DocumentTemplate.objects.select_related("file", "requirement", "standard_set_version").filter(
            is_active=True
        )
        if standard_set_version_id:
            qs = qs.filter(standard_set_version_id=standard_set_version_id)
        return qs

    @staticmethod
    def get_template_by_id(template_id: UUID) -> DocumentTemplate:
        return DocumentTemplate.objects.select_related("file").get(id=template_id, is_active=True)

    @staticmethod
    def get_version_for_update(version_id: UUID) -> EvidenceVersion:
        return (
            EvidenceVersion.objects.select_for_update()
            .select_related("evidence", "docx_file", "pdf_file", "created_by")
            .get(id=version_id)
        )

    @staticmethod
    def get_stored_file_by_id(file_id: UUID) -> StoredFile:
        return StoredFile.objects.select_related("uploaded_by").get(id=file_id)

    @staticmethod
    def find_versions_by_sha256(
        sha256_hash: str,
        exclude_evidence_id: Optional[UUID] = None,
    ) -> QuerySet[EvidenceVersion]:
        qs = EvidenceVersion.objects.filter(file_sha256=sha256_hash).select_related(
            "evidence", "docx_file", "pdf_file"
        )
        if exclude_evidence_id:
            qs = qs.exclude(evidence_id=exclude_evidence_id)
        return qs

    @staticmethod
    def get_edit_session_by_key(document_key: str) -> DocEditSession:
        return (
            DocEditSession.objects.select_for_update()
            .select_related("version", "version__evidence", "editor")
            .get(document_key=document_key)
        )

    @staticmethod
    def _resolve_effective_version(ev: Evidence, language_code: str = "vi") -> tuple[Optional[EvidenceVersion], Optional[EvidenceVersion]]:
        pointers = list(ev.current_version_pointers.all())
        cur_ver = pointers[0].current_version if pointers else None
        versions = list(ev.versions.all())
        latest_ver = next((v for v in versions if v.language_code == language_code), None) or (
            versions[0] if versions else None
        )
        return cur_ver, latest_ver

    @classmethod
    def list_evidence_tree(
        cls,
        *,
        standard_set_version_id: Optional[UUID] = None,
        program_id: Optional[UUID] = None,
        training_program_id: Optional[UUID] = None,
        status: Optional[str] = None,
        search: Optional[str] = None,
        q: Optional[str] = None,
        language_code: str = "vi",
    ) -> list[dict]:
        effective_program_id = program_id or training_program_id
        effective_q = (q if q is not None else search) or ""
        effective_q = effective_q.strip()

        links_qs = EvidenceLink.objects.select_related(
            "evidence",
            "evidence__owner",
            "evidence__org_unit",
            "evidence__program",
            "evidence_requirement",
        ).prefetch_related(
            Prefetch(
                "evidence__current_version_pointers",
                queryset=EvidenceCurrentVersion.objects.filter(language_code=language_code).select_related(
                    "current_version", "current_version__docx_file", "current_version__pdf_file"
                ),
            ),
            Prefetch(
                "evidence__versions",
                queryset=EvidenceVersion.objects.select_related("docx_file", "pdf_file").order_by(
                    "-version_no"
                ),
            ),
        )

        if standard_set_version_id:
            links_qs = links_qs.filter(evidence__standard_set_version_id=standard_set_version_id)
        if effective_program_id:
            links_qs = links_qs.filter(evidence__program_id=effective_program_id)
        if effective_q:
            links_qs = links_qs.filter(
                Q(evidence__code__icontains=effective_q) | Q(evidence__title__icontains=effective_q)
            )

        standards_qs = Standard.objects.all()
        if standard_set_version_id:
            standards_qs = standards_qs.filter(standard_set_version_id=standard_set_version_id)

        standards = (
            standards_qs.prefetch_related(
                Prefetch(
                    "criteria",
                    queryset=Criterion.objects.order_by("sort_order", "code").prefetch_related(
                        Prefetch("evidence_links", queryset=links_qs.order_by("evidence__code"))
                    ),
                )
            )
            .order_by("sort_order", "code")
        )

        tree: list[dict] = []
        for std in standards:
            criteria_nodes = []
            for crit in std.criteria.all():
                evidences_nodes = []
                for link in crit.evidence_links.all():
                    ev = link.evidence
                    cur_ver, latest_ver = cls._resolve_effective_version(ev, language_code=language_code)
                    display_ver = cur_ver or latest_ver
                    effective_status = display_ver.status if display_ver else EvidenceVersionStatus.DRAFT
                    if status and effective_status != status:
                        continue
                    primary_file = (
                        (display_ver.pdf_file or display_ver.docx_file) if display_ver else None
                    )
                    assignee_name = ev.owner.full_name if ev.owner_id else ""
                    evidences_nodes.append(
                        {
                            "id": str(ev.id),
                            "code": ev.code,
                            "title": ev.title,
                            "assignee_name": assignee_name,
                            "owner_name": assignee_name,
                            "org_unit_name": ev.org_unit.name if ev.org_unit_id else "",
                            "requirement_id": str(link.evidence_requirement_id) if link.evidence_requirement_id else None,
                            "is_primary": link.is_primary,
                            "current_version_id": str(cur_ver.id) if cur_ver else None,
                            "current_version_no": cur_ver.version_no if cur_ver else None,
                            "latest_version_id": str(latest_ver.id) if latest_ver else None,
                            "version_no": display_ver.version_no if display_ver else None,
                            "status": effective_status,
                            "status_label": EVIDENCE_STATUS_LABELS.get(effective_status, effective_status),
                            "stored_file_id": str(primary_file.id) if primary_file else None,
                            "original_filename": primary_file.original_filename if primary_file else None,
                            "format_score": display_ver.format_score if display_ver else None,
                            "format_check_json": display_ver.format_check_json if display_ver else None,
                            "updated_at": ev.updated_at.isoformat(),
                        }
                    )
                criteria_nodes.append(
                    {"id": str(crit.id), "code": crit.code, "name": crit.name, "evidences": evidences_nodes}
                )
            tree.append({"id": str(std.id), "code": std.code, "name": std.name, "criteria": criteria_nodes})
        return tree

    @classmethod
    def list_evidences_filtered(
        cls,
        *,
        program_id: Optional[UUID] = None,
        major_id: Optional[UUID] = None,
        standard_set_version_id: Optional[UUID] = None,
        education_level: Optional[str] = None,
        q: Optional[str] = None,
        status: Optional[str] = None,
        language_code: str = "vi",
    ) -> list[dict]:
        qs = (
            Evidence.objects.select_related(
                "owner",
                "org_unit",
                "program",
                "program__major",
                "standard_set_version",
                "requirement",
            )
            .prefetch_related(
                Prefetch(
                    "current_version_pointers",
                    queryset=EvidenceCurrentVersion.objects.filter(language_code=language_code).select_related(
                        "current_version"
                    ),
                ),
                Prefetch(
                    "versions",
                    queryset=EvidenceVersion.objects.order_by("-version_no"),
                ),
            )
            .order_by("code")
        )

        if program_id:
            qs = qs.filter(program_id=program_id)
        if major_id:
            qs = qs.filter(program__major_id=major_id)
        if standard_set_version_id:
            qs = qs.filter(standard_set_version_id=standard_set_version_id)
        if education_level and education_level.strip():
            level = education_level.strip()
            qs = qs.filter(
                Q(program__major__education_level__iexact=level)
                | Q(standard_set_version__education_level__iexact=level)
            )
        if q and q.strip():
            term = q.strip()
            qs = qs.filter(Q(code__icontains=term) | Q(title__icontains=term))

        evidences = list(qs)
        submitted_ver_ids = []
        resolved_map: dict[UUID, tuple[Optional[EvidenceVersion], Optional[EvidenceVersion]]] = {}
        for ev in evidences:
            cur_ver, latest_ver = cls._resolve_effective_version(ev, language_code=language_code)
            resolved_map[ev.id] = (cur_ver, latest_ver)
            if latest_ver and latest_ver.status == EvidenceVersionStatus.SUBMITTED:
                submitted_ver_ids.append(latest_ver.id)

        pending_events: dict[UUID, UUID] = {}
        if submitted_ver_ids:
            for evt in (
                ApprovalEvent.objects.filter(
                    entity_type="evidence_version",
                    entity_id__in=submitted_ver_ids,
                    action=ApprovalAction.SUBMIT,
                )
                .order_by("entity_id", "-created_at")
            ):
                pending_events.setdefault(evt.entity_id, evt.id)

        rows: list[dict] = []
        for ev in evidences:
            cur_ver, latest_ver = resolved_map[ev.id]
            display_ver = cur_ver or latest_ver
            effective_status = display_ver.status if display_ver else EvidenceVersionStatus.DRAFT
            if status and effective_status != status:
                continue
            assignee_name = ev.owner.full_name if ev.owner_id else ""
            rows.append(
                {
                    "id": str(ev.id),
                    "code": ev.code,
                    "title": ev.title,
                    "assignee_name": assignee_name,
                    "org_unit_name": ev.org_unit.name if ev.org_unit_id else "",
                    "program_id": str(ev.program_id),
                    "program_code": ev.program.code if ev.program_id else "",
                    "program_name": ev.program.name if ev.program_id else "",
                    "major_id": str(ev.program.major_id) if ev.program_id and ev.program.major_id else None,
                    "major_code": ev.program.major.code if ev.program_id and ev.program.major_id else "",
                    "major_name": ev.program.major.name if ev.program_id and ev.program.major_id else "",
                    "standard_set_version_id": str(ev.standard_set_version_id),
                    "standard_set_version_code": ev.standard_set_version.code if ev.standard_set_version_id else "",
                    "status": effective_status,
                    "status_label": EVIDENCE_STATUS_LABELS.get(effective_status, effective_status),
                    "current_version_id": str(cur_ver.id) if cur_ver else None,
                    "latest_version_id": str(latest_ver.id) if latest_ver else None,
                    "latest_version_no": latest_ver.version_no if latest_ver else None,
                    "format_score": latest_ver.format_score if latest_ver else (display_ver.format_score if display_ver else None),
                    "format_check_json": latest_ver.format_check_json if latest_ver else (display_ver.format_check_json if display_ver else None),
                    "pending_approval_event_id": (
                        str(pending_events[latest_ver.id])
                        if latest_ver and latest_ver.id in pending_events
                        else None
                    ),
                    "updated_at": ev.updated_at.isoformat(),
                }
            )
        return rows

    @staticmethod
    def list_audit_logs_for_records(record_ids: Iterable[UUID]) -> QuerySet[AuditLog]:
        return (
            AuditLog.objects.filter(record_id__in=list(record_ids))
            .select_related("actor")
            .order_by("-created_at")
        )

from __future__ import annotations

from dataclasses import dataclass
from datetime import date
from pathlib import Path
import re
import threading
from typing import Any, Mapping, Optional, Union
from uuid import UUID

from evidence_files.nd30.builder import DraftData, format_so_ky_hieu
from evidence_files.nd30.institution_profile import (
    DEFAULT_INSTITUTION_PROFILE_PATH,
    InstitutionProfile,
    InstitutionProfileSource,
    JsonFileProfileSource,
    SubsystemAProfileSource,
    apply_profile_to_draft as _apply_profile_to_draft_core,
    build_ky_hieu,
)
from evidence_files.nd30.loader import DocTypeRule, RuleSet, load_rules

_SO_KY_HIEU_INLINE_RE = re.compile(
    r"(?:Số\s*:\s*)?(\d+)\s*/\s*([A-Za-zÀ-ỹĐđ0-9-]+)",
    re.IGNORECASE,
)
_FILENAME_SO_RE = re.compile(
    r"(?:^|[_\s-])(\d{1,5})[_\s-]([A-Za-zÀ-ỹĐđ]{1,6}(?:-[A-Za-zÀ-ỹĐđ0-9-]+)*)",
)

_SUGGESTION_LOCK = threading.RLock()
# Map (org_abbr, doc_type_code, year) -> (observed_db_max, last_suggested_no)
_SUGGESTION_STATE: dict[tuple[str, str, int], tuple[int, int]] = {}


@dataclass(frozen=True)
class NextNumberSuggestion:
    """Kết quả gợi ý số và ký hiệu văn bản tiếp theo (chỉ gợi ý, không ghi CSDL)."""

    doc_type: str
    year: int
    so_int: int
    so: str
    ky_hieu: str
    so_ky_hieu: str
    ky_hieu_co_quan: str
    rule_set_version: str

    def to_dict(self) -> dict[str, Any]:
        return {
            "doc_type": self.doc_type,
            "year": self.year,
            "suggested_number": self.so_int,
            "so": self.so,
            "ky_hieu": self.ky_hieu,
            "so_ky_hieu": self.so_ky_hieu,
            "ky_hieu_co_quan": self.ky_hieu_co_quan,
            "rule_set_version": self.rule_set_version,
        }


def reset_suggestion_registry() -> None:
    """Đặt lại bộ đếm gợi ý tạm trong bộ nhớ (phục vụ cô lập giữa các bài kiểm thử)."""
    with _SUGGESTION_LOCK:
        _SUGGESTION_STATE.clear()


def _resolve_configured_profile_path() -> Path:
    try:
        from django.conf import settings

        if settings.configured:
            configured = getattr(settings, "ND30_INSTITUTION_PROFILE_PATH", None)
            if configured:
                return Path(configured).resolve()
    except Exception:
        pass
    return DEFAULT_INSTITUTION_PROFILE_PATH


def get_default_profile_source() -> InstitutionProfileSource:
    json_fallback = JsonFileProfileSource(path=_resolve_configured_profile_path())
    return SubsystemAProfileSource(fallback_source=json_fallback)


def get_profile(
    program_id: Optional[Union[str, UUID]] = None,
    *,
    source: Optional[InstitutionProfileSource] = None,
) -> InstitutionProfile:
    """Lấy hồ sơ cơ quan hiện hành từ Phân hệ A hoặc tệp cấu hình (chỉ đọc)."""
    active_source = source or get_default_profile_source()
    return active_source.get_profile(program_id=program_id)


def apply_profile_to_draft(
    draft: Union[DraftData, dict[str, Any]],
    profile: Optional[InstitutionProfile] = None,
    *,
    program_id: Optional[Union[str, UUID]] = None,
    source: Optional[InstitutionProfileSource] = None,
    rules: Optional[RuleSet] = None,
    signer_index: int = 0,
    don_vi_soan: Optional[str] = None,
) -> Union[DraftData, dict[str, Any]]:
    """Điền sẵn các trường còn trống trên bản thảo từ hồ sơ cơ quan; không ghi đè trường đã nhập."""
    active_profile = profile or get_profile(program_id=program_id, source=source)
    return _apply_profile_to_draft_core(
        draft,
        active_profile,
        rules=rules,
        signer_index=signer_index,
        don_vi_soan=don_vi_soan,
    )


def _extract_year_value(raw_val: Any) -> Optional[int]:
    if raw_val is None:
        return None
    if isinstance(raw_val, int) and not isinstance(raw_val, bool):
        return raw_val
    text = str(raw_val).strip()
    if not text:
        return None
    if text.isdigit() and len(text) == 4:
        return int(text)
    match = re.match(r"^(\d{4})-\d{2}-\d{2}", text)
    if match:
        return int(match.group(1))
    return None


def _matches_doc_type_and_org(
    ky_hieu_found: Optional[str],
    meta_doc_type: Optional[str],
    doc_rule: DocTypeRule,
    org_abbr: str,
) -> bool:
    if meta_doc_type and meta_doc_type.strip().upper() != doc_rule.code:
        return False

    clean_kh = (ky_hieu_found or "").strip().upper()
    abbr_upper = doc_rule.abbreviation.strip().upper()

    if clean_kh:
        if "-" in clean_kh and org_abbr not in clean_kh.split("-"):
            return False
        if meta_doc_type:
            return True
        if clean_kh == abbr_upper or clean_kh.startswith(f"{abbr_upper}-"):
            return True
        if doc_rule.trich_yeu_style == "5b" and clean_kh.startswith(f"{org_abbr}-"):
            return True
        return False

    return bool(meta_doc_type and meta_doc_type.strip().upper() == doc_rule.code)


def _extract_number_from_version(
    version: Any,
    doc_rule: DocTypeRule,
    org_abbr: str,
    target_year: int,
) -> Optional[int]:
    candidates: list[int] = []
    meta_json = getattr(version, "format_check_json", None)
    if isinstance(meta_json, Mapping):
        dicts_to_inspect: list[Mapping[str, Any]] = [meta_json]
        for nested_key in ("draft", "metadata", "header", "nd30"):
            nested = meta_json.get(nested_key)
            if isinstance(nested, Mapping):
                dicts_to_inspect.append(nested)

        for d in dicts_to_inspect:
            explicit_year = (
                _extract_year_value(d.get("year"))
                or _extract_year_value(d.get("ngay_ban_hanh"))
                or _extract_year_value(d.get("issued_date"))
            )
            effective_year = (
                explicit_year
                if explicit_year is not None
                else getattr(getattr(version, "created_at", None), "year", None)
            )
            if effective_year is not None and effective_year != target_year:
                continue

            meta_doc_type = str(d.get("doc_type") or "").strip().upper() or None
            meta_kh = str(d.get("ky_hieu") or "").strip() or None
            raw_so = d.get("so")
            so_num: Optional[int] = None
            if raw_so is not None and str(raw_so).strip().isdigit():
                so_num = int(str(raw_so).strip())

            raw_full = str(d.get("so_ky_hieu") or d.get("decision_no") or "").strip()
            if raw_full:
                m = _SO_KY_HIEU_INLINE_RE.search(raw_full)
                if m:
                    parsed_so = int(m.group(1))
                    parsed_kh = m.group(2)
                    if _matches_doc_type_and_org(parsed_kh, meta_doc_type, doc_rule, org_abbr):
                        candidates.append(parsed_so)

            if so_num is not None and _matches_doc_type_and_org(
                meta_kh, meta_doc_type, doc_rule, org_abbr
            ):
                candidates.append(so_num)

    version_created_at = getattr(version, "created_at", None)
    if version_created_at is None or getattr(version_created_at, "year", None) == target_year:
        change_note = str(getattr(version, "change_note", "") or "")
        if change_note:
            for m in _SO_KY_HIEU_INLINE_RE.finditer(change_note):
                parsed_so = int(m.group(1))
                parsed_kh = m.group(2)
                if _matches_doc_type_and_org(parsed_kh, None, doc_rule, org_abbr):
                    candidates.append(parsed_so)

        for file_attr in ("docx_file", "pdf_file"):
            stored = getattr(version, file_attr, None)
            fname = str(getattr(stored, "original_filename", "") or "") if stored else ""
            if fname:
                fm = _FILENAME_SO_RE.search(fname)
                if fm and _matches_doc_type_and_org(fm.group(2), None, doc_rule, org_abbr):
                    candidates.append(int(fm.group(1)))

    return max(candidates) if candidates else None


def _query_max_number_in_db(
    *,
    doc_rule: DocTypeRule,
    org_abbr: str,
    target_year: int,
    lock_key: str,
) -> int:
    try:
        from django.conf import settings

        if not settings.configured:
            return 0

        from django.db import DatabaseError, connection, transaction
        from django.db.models import Q
        from evidence_files.models import EvidenceVersion
    except Exception:
        return 0

    try:
        with transaction.atomic():
            if connection.vendor == "postgresql":
                with connection.cursor() as cursor:
                    cursor.execute("SELECT pg_advisory_xact_lock(hashtext(%s))", [lock_key])

            versions = (
                EvidenceVersion.objects.select_related("docx_file", "pdf_file")
                .filter(Q(created_at__year=target_year) | Q(format_check_json__isnull=False))
                .only(
                    "id",
                    "created_at",
                    "change_note",
                    "format_check_json",
                    "docx_file__original_filename",
                    "pdf_file__original_filename",
                )
            )
            max_no = 0
            for ver in versions:
                found = _extract_number_from_version(ver, doc_rule, org_abbr, target_year)
                if found is not None and found > max_no:
                    max_no = found
            return max_no
    except DatabaseError:
        return 0


def suggest_so_ky_hieu(
    doc_type: str,
    year: Optional[int] = None,
    *,
    program_id: Optional[Union[str, UUID]] = None,
    source: Optional[InstitutionProfileSource] = None,
    rules: Optional[RuleSet] = None,
    don_vi_soan: Optional[str] = None,
) -> NextNumberSuggestion:
    """
    Gợi ý số và ký hiệu tiếp theo cho cặp (cơ quan / loại văn bản / năm) dựa trên
    các EvidenceVersion đã tạo trong năm.
    - Chỉ gợi ý, người dùng được quyền sửa; KHÔNG ghi bản ghi mới vào CSDL.
    - An toàn đồng thời nhờ khóa tiến trình kết hợp pg_advisory_xact_lock (khi dùng PostgreSQL).
    """
    active_rules = rules or load_rules()
    doc_rule = active_rules.get_doc_type(doc_type)
    target_year = int(year) if year is not None else date.today().year
    if target_year < 1900 or target_year > 9999:
        raise ValueError(f"Năm ban hành không hợp lệ: {target_year}.")

    profile = get_profile(program_id=program_id, source=source)
    org_abbr = profile.ky_hieu_co_quan.strip().upper()
    ky_hieu = build_ky_hieu(
        doc_rule.code,
        profile,
        don_vi_soan=don_vi_soan,
        rules=active_rules,
    )
    lock_key = f"nd30_next_no:{org_abbr}:{doc_rule.code}:{target_year}"
    state_key = (org_abbr, doc_rule.code, target_year)

    with _SUGGESTION_LOCK:
        db_max_no = _query_max_number_in_db(
            doc_rule=doc_rule,
            org_abbr=org_abbr,
            target_year=target_year,
            lock_key=lock_key,
        )
        prev_state = _SUGGESTION_STATE.get(state_key)
        if prev_state is None or db_max_no < prev_state[0]:
            baseline = db_max_no
        else:
            baseline = max(db_max_no, prev_state[1])

        next_no = baseline + 1
        _SUGGESTION_STATE[state_key] = (db_max_no, next_no)

    min_two_digit = int(active_rules.layout["checker"]["min_two_digit_value"])
    so_formatted = f"{next_no:02d}" if next_no < min_two_digit else str(next_no)
    so_ky_hieu = format_so_ky_hieu(next_no, ky_hieu, rules=active_rules)

    return NextNumberSuggestion(
        doc_type=doc_rule.code,
        year=target_year,
        so_int=next_no,
        so=so_formatted,
        ky_hieu=ky_hieu,
        so_ky_hieu=so_ky_hieu,
        ky_hieu_co_quan=org_abbr,
        rule_set_version=active_rules.rule_set_version,
    )

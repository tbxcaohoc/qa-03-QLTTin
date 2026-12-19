from __future__ import annotations

from abc import ABC, abstractmethod
from dataclasses import dataclass, field
import json
from pathlib import Path
import re
from typing import Any, Mapping, Optional, Union
from uuid import UUID

from evidence_files.nd30.builder import DraftData
from evidence_files.nd30.loader import RuleSet, load_rules

DEFAULT_INSTITUTION_PROFILE_PATH = (
    Path(__file__).resolve().parent / "config" / "institution_profile.json"
)


class InstitutionProfileError(ValueError):
    """Lỗi khi nạp, kiểm tra hoặc áp dụng hồ sơ cơ quan ban hành văn bản."""


@dataclass(frozen=True)
class SignerProfile:
    """Thông tin người ký văn bản hành chính theo hồ sơ cơ quan."""

    ho_ten: str
    chuc_vu: str
    quyen_han_mac_dinh: Optional[str] = None

    def to_dict(self) -> dict[str, Any]:
        return {
            "ho_ten": self.ho_ten,
            "chuc_vu": self.chuc_vu,
            "quyen_han_mac_dinh": self.quyen_han_mac_dinh,
        }

    @classmethod
    def from_dict(cls, raw: Mapping[str, Any]) -> "SignerProfile":
        ho_ten = str(raw.get("ho_ten") or "").strip()
        chuc_vu = str(raw.get("chuc_vu") or "").strip()
        quyen_han = raw.get("quyen_han_mac_dinh")
        clean_qh = str(quyen_han).strip() if quyen_han not in (None, "") else None
        if not ho_ten or not chuc_vu:
            raise InstitutionProfileError(
                "Mỗi người ký trong 'danh_sach_nguoi_ky' phải có đủ 'ho_ten' và 'chuc_vu'."
            )
        return cls(
            ho_ten=ho_ten,
            chuc_vu=chuc_vu,
            quyen_han_mac_dinh=clean_qh,
        )


@dataclass(frozen=True)
class DraftingUnit:
    """Đơn vị soạn thảo văn bản gồm mã viết tắt (VT) và tên đơn vị."""

    ma_vt: str
    ten: str

    def to_dict(self) -> dict[str, str]:
        return {
            "ma_vt": self.ma_vt,
            "ten": self.ten,
        }

    @classmethod
    def from_dict(cls, raw: Mapping[str, Any]) -> "DraftingUnit":
        ma_vt = str(raw.get("ma_vt") or "").strip()
        ten = str(raw.get("ten") or "").strip()
        if not ma_vt or not ten:
            raise InstitutionProfileError(
                "Mỗi đơn vị trong 'danh_sach_don_vi_soan' phải có đủ 'ma_vt' và 'ten'."
            )
        return cls(ma_vt=ma_vt, ten=ten)


@dataclass
class InstitutionProfile:
    """Hồ sơ thông tin cơ quan dùng để điền sẵn mẫu văn bản hành chính theo NĐ 30/2020/NĐ-CP."""

    ten_co_quan_chu_quan: str = ""
    ten_co_quan: str = ""
    ky_hieu_co_quan: str = ""
    dia_danh: str = ""
    dia_chi: str = ""
    email: str = ""
    website: str = ""
    dien_thoai: str = ""
    fax: str = ""
    danh_sach_nguoi_ky: list[SignerProfile] = field(default_factory=list)
    danh_sach_don_vi_soan: list[DraftingUnit] = field(default_factory=list)
    noi_nhan_mac_dinh: dict[str, list[str]] = field(default_factory=dict)
    source: str = "config"
    program_id: Optional[str] = None

    def get_default_recipients(self, doc_type: Optional[str]) -> list[str]:
        if not doc_type:
            return list(self.noi_nhan_mac_dinh.get("DEFAULT", []))
        code = doc_type.strip().upper()
        if code in self.noi_nhan_mac_dinh:
            return list(self.noi_nhan_mac_dinh[code])
        return list(self.noi_nhan_mac_dinh.get("DEFAULT", []))

    def find_signer(self, ho_ten: Optional[str] = None, index: int = 0) -> Optional[SignerProfile]:
        if not self.danh_sach_nguoi_ky:
            return None
        if ho_ten and ho_ten.strip():
            target = ho_ten.strip().lower()
            for signer in self.danh_sach_nguoi_ky:
                if signer.ho_ten.strip().lower() == target:
                    return signer
            return None
        if 0 <= index < len(self.danh_sach_nguoi_ky):
            return self.danh_sach_nguoi_ky[index]
        return self.danh_sach_nguoi_ky[0]

    def to_dict(self) -> dict[str, Any]:
        return {
            "ten_co_quan_chu_quan": self.ten_co_quan_chu_quan,
            "ten_co_quan": self.ten_co_quan,
            "ky_hieu_co_quan": self.ky_hieu_co_quan,
            "dia_danh": self.dia_danh,
            "dia_chi": self.dia_chi,
            "email": self.email,
            "website": self.website,
            "dien_thoai": self.dien_thoai,
            "fax": self.fax,
            "danh_sach_nguoi_ky": [item.to_dict() for item in self.danh_sach_nguoi_ky],
            "danh_sach_don_vi_soan": [item.to_dict() for item in self.danh_sach_don_vi_soan],
            "noi_nhan_mac_dinh": {
                key: list(values) for key, values in self.noi_nhan_mac_dinh.items()
            },
            "source": self.source,
            "program_id": self.program_id,
        }

    @classmethod
    def from_dict(
        cls,
        raw: Mapping[str, Any],
        *,
        source: str = "config",
        program_id: Optional[str] = None,
    ) -> "InstitutionProfile":
        if not isinstance(raw, Mapping):
            raise InstitutionProfileError("Dữ liệu hồ sơ cơ quan phải là đối tượng JSON/dict hợp lệ.")

        ten_co_quan = str(raw.get("ten_co_quan") or "").strip()
        ky_hieu_co_quan = str(raw.get("ky_hieu_co_quan") or "").strip()
        dia_danh = str(raw.get("dia_danh") or "").strip()

        missing = [
            field_name
            for field_name, val in (
                ("ten_co_quan", ten_co_quan),
                ("ky_hieu_co_quan", ky_hieu_co_quan),
                ("dia_danh", dia_danh),
            )
            if not val
        ]
        if missing:
            raise InstitutionProfileError(
                f"Hồ sơ cơ quan thiếu trường bắt buộc: {', '.join(missing)}."
            )

        signers_raw = raw.get("danh_sach_nguoi_ky") or []
        if not isinstance(signers_raw, list):
            raise InstitutionProfileError("Trường 'danh_sach_nguoi_ky' phải là danh sách.")
        signers = [
            item if isinstance(item, SignerProfile) else SignerProfile.from_dict(item)
            for item in signers_raw
        ]

        units_raw = raw.get("danh_sach_don_vi_soan") or []
        if not isinstance(units_raw, list):
            raise InstitutionProfileError("Trường 'danh_sach_don_vi_soan' phải là danh sách.")
        units = [
            item if isinstance(item, DraftingUnit) else DraftingUnit.from_dict(item)
            for item in units_raw
        ]

        nn_raw = raw.get("noi_nhan_mac_dinh") or {}
        if not isinstance(nn_raw, Mapping):
            raise InstitutionProfileError("Trường 'noi_nhan_mac_dinh' phải là đối tượng ánh xạ loại văn bản.")
        noi_nhan = {
            str(doc_key).strip().upper(): [
                str(line).strip() for line in (lines or []) if str(line).strip()
            ]
            for doc_key, lines in nn_raw.items()
        }

        return cls(
            ten_co_quan_chu_quan=str(raw.get("ten_co_quan_chu_quan") or "").strip(),
            ten_co_quan=ten_co_quan,
            ky_hieu_co_quan=ky_hieu_co_quan,
            dia_danh=dia_danh,
            dia_chi=str(raw.get("dia_chi") or "").strip(),
            email=str(raw.get("email") or "").strip(),
            website=str(raw.get("website") or "").strip(),
            dien_thoai=str(raw.get("dien_thoai") or "").strip(),
            fax=str(raw.get("fax") or "").strip(),
            danh_sach_nguoi_ky=signers,
            danh_sach_don_vi_soan=units,
            noi_nhan_mac_dinh=noi_nhan,
            source=source,
            program_id=program_id,
        )


class InstitutionProfileSource(ABC):
    """Giao diện trừu tượng nguồn dữ liệu hồ sơ cơ quan để thay đổi nguồn độc lập."""

    @abstractmethod
    def get_profile(
        self,
        program_id: Optional[Union[str, UUID]] = None,
    ) -> InstitutionProfile:
        raise NotImplementedError


class JsonFileProfileSource(InstitutionProfileSource):
    """Đọc hồ sơ cơ quan từ tệp JSON cấu hình cục bộ (không tạo bảng CSDL)."""

    def __init__(self, path: Optional[Union[str, Path]] = None) -> None:
        self.path = Path(path).resolve() if path is not None else DEFAULT_INSTITUTION_PROFILE_PATH

    def get_profile(
        self,
        program_id: Optional[Union[str, UUID]] = None,
    ) -> InstitutionProfile:
        if not self.path.is_file():
            raise InstitutionProfileError(
                f"Không tìm thấy tệp cấu hình hồ sơ cơ quan tại '{self.path}'."
            )
        try:
            raw_text = self.path.read_text(encoding="utf-8")
        except (OSError, UnicodeDecodeError) as exc:
            raise InstitutionProfileError(
                f"Không thể đọc tệp hồ sơ cơ quan '{self.path}': {exc}"
            ) from exc

        try:
            payload = json.loads(raw_text)
        except json.JSONDecodeError as exc:
            raise InstitutionProfileError(
                f"Tệp hồ sơ cơ quan '{self.path}' không phải JSON hợp lệ "
                f"(dòng {exc.lineno}, cột {exc.colno}): {exc.msg}."
            ) from exc

        if not isinstance(payload, dict) or not payload:
            raise InstitutionProfileError(
                f"Tệp hồ sơ cơ quan '{self.path}' rỗng hoặc không phải JSON object."
            )

        program_key = str(program_id).strip() if program_id else None
        merged = dict(payload)
        programs_map = merged.pop("programs", None)
        if program_key and isinstance(programs_map, Mapping):
            override = programs_map.get(program_key)
            if isinstance(override, Mapping):
                merged.update(override)

        return InstitutionProfile.from_dict(
            merged,
            source="config_json",
            program_id=program_key,
        )


def _derive_org_abbreviation(code: Optional[str], name: Optional[str]) -> str:
    clean_code = re.sub(r"[^A-Za-zÀ-ỹĐđ0-9]", "", (code or "").strip()).upper()
    if clean_code and len(clean_code) <= 12:
        return clean_code
    if name:
        words = [w for w in re.split(r"\s+", name.strip()) if w]
        initials = "".join(w[0].upper() for w in words if w[0].isalpha())
        if len(initials) >= 2:
            return initials[:10]
    return clean_code[:10]


class SubsystemAProfileSource(InstitutionProfileSource):
    """
    Đọc hồ sơ cơ quan chỉ-đọc từ các bảng Phân hệ A (org_unit, training_program, profiles, user_roles)
    khi khả dụng; tự động kết hợp/dự phòng bằng nguồn cấu hình fallback (mặc định JSON).
    """

    def __init__(
        self,
        fallback_source: Optional[InstitutionProfileSource] = None,
        *,
        use_default_json_fallback: bool = True,
    ) -> None:
        if fallback_source is not None:
            self.fallback_source: Optional[InstitutionProfileSource] = fallback_source
        elif use_default_json_fallback:
            self.fallback_source = JsonFileProfileSource()
        else:
            self.fallback_source = None

    def get_profile(
        self,
        program_id: Optional[Union[str, UUID]] = None,
    ) -> InstitutionProfile:
        program_key = str(program_id).strip() if program_id else None
        base_profile: Optional[InstitutionProfile] = None
        fallback_error: Optional[InstitutionProfileError] = None

        if self.fallback_source is not None:
            try:
                base_profile = self.fallback_source.get_profile(program_id=program_key)
            except InstitutionProfileError as exc:
                fallback_error = exc

        a_data = self._read_subsystem_a_readonly(program_key)
        if a_data:
            merged: dict[str, Any] = base_profile.to_dict() if base_profile is not None else {}
            for key, value in a_data.items():
                if value:
                    merged[key] = value
            if "dia_danh" not in merged or not merged.get("dia_danh"):
                if fallback_error is not None:
                    raise fallback_error
            return InstitutionProfile.from_dict(
                merged,
                source="subsystem_a",
                program_id=program_key,
            )

        if base_profile is not None:
            return base_profile

        if fallback_error is not None:
            raise fallback_error

        raise InstitutionProfileError(
            "Không tìm thấy hồ sơ cơ quan trong Phân hệ A và không có nguồn cấu hình dự phòng."
        )

    @staticmethod
    def _read_subsystem_a_readonly(program_id: Optional[str]) -> Optional[dict[str, Any]]:
        try:
            from django.conf import settings

            if not settings.configured:
                return None

            from django.db import DatabaseError
            from evidence_files.constants import APPROVER_ROLE_CODES
            from evidence_files.models import OrgUnit, TrainingProgram, UserRole
        except Exception:
            return None

        try:
            program = None
            if program_id:
                try:
                    parsed_uuid = UUID(str(program_id))
                    program = (
                        TrainingProgram.objects.select_related("org_unit", "org_unit__parent")
                        .filter(id=parsed_uuid)
                        .first()
                    )
                except (ValueError, TypeError):
                    program = (
                        TrainingProgram.objects.select_related("org_unit", "org_unit__parent")
                        .filter(code=str(program_id))
                        .first()
                    )

            org_unit = program.org_unit if program and program.org_unit_id else None
            if org_unit is None:
                org_unit = (
                    OrgUnit.objects.select_related("parent")
                    .filter(parent__isnull=True)
                    .order_by("code")
                    .first()
                    or OrgUnit.objects.select_related("parent").order_by("code").first()
                )

            if org_unit is None:
                return None

            ten_co_quan = org_unit.name.strip().upper()
            ten_co_quan_chu_quan = (
                org_unit.parent.name.strip().upper() if org_unit.parent_id else ""
            )
            ky_hieu_co_quan = _derive_org_abbreviation(org_unit.code, org_unit.name)

            child_units = OrgUnit.objects.filter(parent_id=org_unit.id).order_by("code")
            if not child_units.exists():
                child_units = OrgUnit.objects.exclude(id=org_unit.id).order_by("code")[:10]

            don_vi_list: list[dict[str, str]] = []
            seen_codes: set[str] = set()
            for unit in child_units:
                ma_vt = _derive_org_abbreviation(unit.code, unit.name)
                if ma_vt and ma_vt not in seen_codes:
                    seen_codes.add(ma_vt)
                    don_vi_list.append({"ma_vt": ma_vt, "ten": unit.name.strip()})

            approver_roles = (
                UserRole.objects.select_related("profile", "role")
                .filter(
                    role__code__in=list(APPROVER_ROLE_CODES),
                    profile__is_active=True,
                )
                .order_by("profile__full_name")
            )
            signers: list[dict[str, Any]] = []
            seen_names: set[str] = set()
            for ur in approver_roles:
                full_name = ur.profile.full_name.strip()
                if not full_name or full_name in seen_names:
                    continue
                seen_names.add(full_name)
                signers.append(
                    {
                        "ho_ten": full_name,
                        "chuc_vu": (ur.role.name or ur.role.code).strip().upper(),
                        "quyen_han_mac_dinh": None if ur.role.code == "ADMIN" else "KT.",
                    }
                )

            result: dict[str, Any] = {
                "ten_co_quan": ten_co_quan,
                "ky_hieu_co_quan": ky_hieu_co_quan,
            }
            if ten_co_quan_chu_quan:
                result["ten_co_quan_chu_quan"] = ten_co_quan_chu_quan
            if don_vi_list:
                result["danh_sach_don_vi_soan"] = don_vi_list
            if signers:
                result["danh_sach_nguoi_ky"] = signers
            return result
        except DatabaseError:
            return None


def build_ky_hieu(
    doc_type: str,
    profile: InstitutionProfile,
    *,
    don_vi_soan: Optional[str] = None,
    rules: Optional[RuleSet] = None,
) -> str:
    """
    Dựng phần ký hiệu văn bản từ loại văn bản (nd30_2020.json) và ký hiệu cơ quan.
    Ví dụ: QD + ĐHM -> 'QĐ-ĐHM'; CV + ĐHM + ĐBCL -> 'ĐHM-ĐBCL' (hoặc 'CV-ĐHM').
    """
    active_rules = rules or load_rules()
    doc_rule = active_rules.get_doc_type(doc_type)
    org_abbr = profile.ky_hieu_co_quan.strip().upper()
    if not org_abbr:
        raise InstitutionProfileError("Hồ sơ cơ quan thiếu 'ky_hieu_co_quan'.")

    unit_abbr = (don_vi_soan or "").strip().upper()
    if doc_rule.trich_yeu_style == "5b":
        if unit_abbr:
            return f"{org_abbr}-{unit_abbr}"
        return f"{doc_rule.abbreviation}-{org_abbr}"

    if unit_abbr:
        return f"{doc_rule.abbreviation}-{org_abbr}-{unit_abbr}"
    return f"{doc_rule.abbreviation}-{org_abbr}"


def _is_blank_str(value: Any) -> bool:
    return value is None or (isinstance(value, str) and value.strip() == "")


def apply_profile_to_draft(
    draft: Union[DraftData, dict[str, Any]],
    profile: InstitutionProfile,
    *,
    rules: Optional[RuleSet] = None,
    signer_index: int = 0,
    don_vi_soan: Optional[str] = None,
) -> Union[DraftData, dict[str, Any]]:
    """
    Điền sẵn các trường còn trống của bản thảo văn bản từ InstitutionProfile.
    KHÔNG ghi đè bất kỳ trường nào người dùng đã nhập giá trị.
    """
    if profile is None:
        raise InstitutionProfileError("Không có hồ sơ cơ quan để áp dụng vào văn bản.")

    active_rules = rules or load_rules()

    def _get(field_name: str, default: Any = None) -> Any:
        if isinstance(draft, dict):
            return draft.get(field_name, default)
        return getattr(draft, field_name, default)

    def _set(field_name: str, value: Any) -> None:
        if isinstance(draft, dict):
            draft[field_name] = value
        else:
            setattr(draft, field_name, value)

    if _is_blank_str(_get("co_quan_chu_quan")) and profile.ten_co_quan_chu_quan.strip():
        _set("co_quan_chu_quan", profile.ten_co_quan_chu_quan.strip())

    if _is_blank_str(_get("co_quan_ban_hanh")) and profile.ten_co_quan.strip():
        _set("co_quan_ban_hanh", profile.ten_co_quan.strip())

    if _is_blank_str(_get("dia_danh")) and profile.dia_danh.strip():
        _set("dia_danh", profile.dia_danh.strip())

    if _is_blank_str(_get("dia_chi_co_quan")) and profile.dia_chi.strip():
        _set("dia_chi_co_quan", profile.dia_chi.strip())

    doc_type_raw = str(_get("doc_type") or "").strip()
    if _is_blank_str(_get("ky_hieu")) and doc_type_raw:
        _set(
            "ky_hieu",
            build_ky_hieu(
                doc_type_raw,
                profile,
                don_vi_soan=don_vi_soan,
                rules=active_rules,
            ),
        )

    existing_ho_ten = str(_get("ho_ten_ky") or "").strip()
    matched_signer = (
        profile.find_signer(existing_ho_ten)
        if existing_ho_ten
        else profile.find_signer(None, index=signer_index)
    )

    if not existing_ho_ten and matched_signer is not None:
        _set("ho_ten_ky", matched_signer.ho_ten)

    if _is_blank_str(_get("chuc_vu_ky")):
        signer_for_role = matched_signer or profile.find_signer(None, index=signer_index)
        if signer_for_role is not None:
            _set("chuc_vu_ky", signer_for_role.chuc_vu)

    if _is_blank_str(_get("quyen_han_ky")) and matched_signer is not None:
        if matched_signer.quyen_han_mac_dinh:
            _set("quyen_han_ky", matched_signer.quyen_han_mac_dinh)

    existing_noi_nhan = _get("noi_nhan")
    if not existing_noi_nhan and doc_type_raw:
        default_recipients = profile.get_default_recipients(doc_type_raw)
        if default_recipients:
            _set("noi_nhan", default_recipients)

    if _is_blank_str(_get("nguoi_soan_so_ban")) and don_vi_soan and don_vi_soan.strip():
        _set("nguoi_soan_so_ban", don_vi_soan.strip().upper())

    return draft

from concurrent.futures import ThreadPoolExecutor
from datetime import date
import hashlib
from pathlib import Path
import threading
from types import SimpleNamespace
import uuid

import pytest
from rest_framework.test import APIClient

from evidence_files.constants import EvidenceVersionSource, EvidenceVersionStatus
from evidence_files.models import Evidence, EvidenceVersion, StoredFile
from evidence_files.nd30.builder import DraftData
from evidence_files.nd30.institution_profile import (
    DraftingUnit,
    InstitutionProfile,
    InstitutionProfileError,
    InstitutionProfileSource,
    JsonFileProfileSource,
    SignerProfile,
    SubsystemAProfileSource,
    apply_profile_to_draft,
)
from evidence_files.services import institution_service
from evidence_files.services.institution_service import (
    reset_suggestion_registry,
    suggest_so_ky_hieu,
)


@pytest.fixture(autouse=True)
def _clean_suggestion_registry():
    reset_suggestion_registry()
    yield
    reset_suggestion_registry()


def _build_sample_profile() -> InstitutionProfile:
    return InstitutionProfile(
        ten_co_quan_chu_quan="BỘ GIÁO DỤC VÀ ĐÀO TẠO",
        ten_co_quan="TRƯỜNG ĐẠI HỌC CÔNG NGHỆ MẪU QEMS",
        ky_hieu_co_quan="ĐHM",
        dia_danh="TP. Hồ Chí Minh",
        dia_chi="Số 01 Đường Mẫu, Phường Trung Tâm, TP. Mẫu",
        email="vanthu@qems-example.edu.vn",
        website="https://qems-example.edu.vn",
        dien_thoai="028-0000-0000",
        fax="028-0000-0001",
        danh_sach_nguoi_ky=[
            SignerProfile(
                ho_ten="Nguyễn Văn An",
                chuc_vu="HIỆU TRƯỞNG",
                quyen_han_mac_dinh=None,
            ),
            SignerProfile(
                ho_ten="Trần Thị Bình",
                chuc_vu="PHÓ HIỆU TRƯỞNG",
                quyen_han_mac_dinh="KT.",
            ),
        ],
        danh_sach_don_vi_soan=[
            DraftingUnit(ma_vt="ĐBCL", ten="Phòng Đảm bảo chất lượng"),
        ],
        noi_nhan_mac_dinh={
            "QD": ["Như Điều 3", "Ban Giám hiệu", "Lưu: VT, ĐBCL."],
            "CV": ["Như trên", "Lưu: VT, VP."],
        },
        source="test",
    )


def _seed_version(
    *,
    evidence: Evidence,
    version_no: int,
    user_id: uuid.UUID,
    doc_type: str,
    so: int,
    ky_hieu: str,
    year: int,
) -> EvidenceVersion:
    digest = hashlib.sha256(f"{evidence.id}:{version_no}:{doc_type}:{so}:{year}".encode()).hexdigest()
    stored = StoredFile.objects.create(
        original_filename=f"{evidence.code}_v{version_no}.docx",
        storage_key=f"{year}/01/{digest[:2]}/{digest}_{uuid.uuid4().hex}.docx",
        mime_type="application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        size_bytes=1024,
        sha256_hash=digest,
        uploaded_by_id=user_id,
    )
    return EvidenceVersion.objects.create(
        evidence=evidence,
        version_no=version_no,
        language_code="vi",
        docx_file=stored,
        status=EvidenceVersionStatus.DRAFT,
        file_sha256=digest,
        source=EvidenceVersionSource.TEMPLATE,
        change_note=f"Số: {so:02d}/{ky_hieu}",
        format_check_json={
            "doc_type": doc_type,
            "so": so,
            "ky_hieu": ky_hieu,
            "so_ky_hieu": f"Số: {so:02d}/{ky_hieu}",
            "year": year,
        },
        created_by_id=user_id,
    )


def test_apply_profile_fills_only_empty_fields():
    profile = _build_sample_profile()
    draft = DraftData(
        doc_type="QD",
        co_quan_ban_hanh="TRƯỜNG ĐẠI HỌC ĐÃ NHẬP TAY",
        co_quan_chu_quan="",
        ky_hieu="",
        dia_danh="Hà Nội",
        ngay_ban_hanh=date(2026, 3, 5),
        trich_yeu="Ban hành quy định nội bộ",
        chuc_vu_ky="",
        ho_ten_ky="Trần Thị Bình",
        quyen_han_ky=None,
        noi_nhan=["Cơ quan chủ quản", "Lưu: VT."],
        dia_chi_co_quan="",
    )

    updated = apply_profile_to_draft(draft, profile)

    # Các trường đã nhập trước không bị ghi đè
    assert updated.co_quan_ban_hanh == "TRƯỜNG ĐẠI HỌC ĐÃ NHẬP TAY"
    assert updated.dia_danh == "Hà Nội"
    assert updated.ho_ten_ky == "Trần Thị Bình"
    assert updated.noi_nhan == ["Cơ quan chủ quản", "Lưu: VT."]

    # Các trường đang trống được điền từ hồ sơ cơ quan
    assert updated.co_quan_chu_quan == "BỘ GIÁO DỤC VÀ ĐÀO TẠO"
    assert updated.ky_hieu == "QĐ-ĐHM"
    assert updated.chuc_vu_ky == "PHÓ HIỆU TRƯỞNG"
    assert updated.quyen_han_ky == "KT."
    assert updated.dia_chi_co_quan == "Số 01 Đường Mẫu, Phường Trung Tâm, TP. Mẫu"

    # Khi noi_nhan và ho_ten_ky để trống, điền từ nơi nhận mặc định và người ký đầu tiên
    empty_draft = DraftData(doc_type="CV", co_quan_ban_hanh="")
    apply_profile_to_draft(empty_draft, profile, don_vi_soan="ĐBCL")
    assert empty_draft.co_quan_ban_hanh == "TRƯỜNG ĐẠI HỌC CÔNG NGHỆ MẪU QEMS"
    assert empty_draft.ky_hieu == "ĐHM-ĐBCL"
    assert empty_draft.ho_ten_ky == "Nguyễn Văn An"
    assert empty_draft.noi_nhan == ["Như trên", "Lưu: VT, VP."]


@pytest.mark.django_db
def test_next_number_increments_per_type_and_year(
    sample_user,
    sample_org_unit,
    sample_program,
    sample_requirement,
):
    profile = _build_sample_profile()
    source = SubsystemAProfileSource(
        fallback_source=None,
        use_default_json_fallback=False,
    )
    # Dùng nguồn cấu hình tĩnh sạch để kiểm soát ký hiệu ĐHM độc lập với mã org_unit ngẫu nhiên
    static_source = _StaticSource(profile)

    ev = Evidence.objects.create(
        code="H1.01.01.91",
        title="Minh chứng kiểm thử đánh số",
        program_id=sample_program["training_program_id"],
        requirement_id=sample_requirement["evidence_requirement_id"],
        standard_set_version_id=sample_program["standard_set_version_id"],
        org_unit_id=sample_org_unit["id"],
        owner_id=sample_user["id"],
    )

    _seed_version(
        evidence=ev,
        version_no=1,
        user_id=sample_user["id"],
        doc_type="QD",
        so=1,
        ky_hieu="QĐ-ĐHM",
        year=2026,
    )
    _seed_version(
        evidence=ev,
        version_no=2,
        user_id=sample_user["id"],
        doc_type="QD",
        so=4,
        ky_hieu="QĐ-ĐHM",
        year=2026,
    )
    _seed_version(
        evidence=ev,
        version_no=3,
        user_id=sample_user["id"],
        doc_type="CV",
        so=2,
        ky_hieu="CV-ĐHM",
        year=2026,
    )
    _seed_version(
        evidence=ev,
        version_no=4,
        user_id=sample_user["id"],
        doc_type="QD",
        so=19,
        ky_hieu="QĐ-ĐHM",
        year=2025,
    )

    versions_before = EvidenceVersion.objects.count()

    qd_2026 = suggest_so_ky_hieu("QD", 2026, source=static_source)
    cv_2026 = suggest_so_ky_hieu("CV", 2026, source=static_source)
    qd_2025 = suggest_so_ky_hieu("QD", 2025, source=static_source)
    tb_2026 = suggest_so_ky_hieu("TB", 2026, source=static_source)

    assert qd_2026.so_int == 5
    assert qd_2026.so == "05"
    assert qd_2026.so_ky_hieu == "Số: 05/QĐ-ĐHM"

    assert cv_2026.so_int == 3
    assert cv_2026.so == "03"
    assert cv_2026.so_ky_hieu == "Số: 03/CV-ĐHM"

    assert qd_2025.so_int == 20
    assert qd_2025.so == "20"
    assert qd_2025.so_ky_hieu == "Số: 20/QĐ-ĐHM"

    assert tb_2026.so_int == 1
    assert tb_2026.so == "01"
    assert tb_2026.so_ky_hieu == "Số: 01/TB-ĐHM"

    # Đảm bảo gợi ý số tuyệt đối không ghi thêm dòng vào CSDL
    assert EvidenceVersion.objects.count() == versions_before
    assert source is not None


def test_next_number_no_duplicate_under_concurrency():
    static_source = _StaticSource(_build_sample_profile())
    barrier = threading.Barrier(2)

    def _worker():
        barrier.wait(timeout=5.0)
        return suggest_so_ky_hieu("QD", 2026, source=static_source)

    with ThreadPoolExecutor(max_workers=2) as pool:
        future_a = pool.submit(_worker)
        future_b = pool.submit(_worker)
        res_a = future_a.result(timeout=5.0)
        res_b = future_b.result(timeout=5.0)

    assert res_a.so_int != res_b.so_int
    assert sorted([res_a.so_int, res_b.so_int]) == [1, 2]
    assert {res_a.so_ky_hieu, res_b.so_ky_hieu} == {
        "Số: 01/QĐ-ĐHM",
        "Số: 02/QĐ-ĐHM",
    }


@pytest.mark.django_db
def test_missing_profile_returns_clear_error(tmp_path, monkeypatch, sample_user):
    missing_path = tmp_path / "nonexistent_institution_profile.json"
    missing_source = SubsystemAProfileSource(
        fallback_source=JsonFileProfileSource(missing_path)
    )

    with pytest.raises(InstitutionProfileError) as exc_info:
        missing_source.get_profile()
    assert "Không tìm thấy tệp cấu hình hồ sơ cơ quan" in str(exc_info.value)

    invalid_path = tmp_path / "invalid_institution_profile.json"
    invalid_path.write_text('{"ten_co_quan": ""}', encoding="utf-8")
    with pytest.raises(InstitutionProfileError) as invalid_exc:
        JsonFileProfileSource(invalid_path).get_profile()
    assert "thiếu trường bắt buộc" in str(invalid_exc.value)

    monkeypatch.setattr(
        institution_service,
        "get_default_profile_source",
        lambda: missing_source,
    )

    client = APIClient()
    client.force_authenticate(
        user=SimpleNamespace(
            id=sample_user["user_id"],
            user_id=sample_user["user_id"],
            is_authenticated=True,
        )
    )
    resp = client.get("/api/nd30/institution-profile/")
    assert resp.status_code == 404
    body = resp.json()
    assert "detail" in body and "Không tìm thấy tệp cấu hình hồ sơ cơ quan" in body["detail"]


class _StaticSource(InstitutionProfileSource):
    def __init__(self, profile: InstitutionProfile) -> None:
        self._profile = profile

    def get_profile(self, program_id=None) -> InstitutionProfile:
        return self._profile

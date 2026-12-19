import React, { useEffect, useState } from "react";
import {
  Building2,
  Check,
  Edit3,
  Hash,
  Loader2,
  Mail,
  MapPin,
  Phone,
  Save,
  UserCheck,
  Users,
  X,
} from "lucide-react";
import {
  fetchInstitutionProfile,
  fetchNextDocumentNumber,
  isRequestCanceled,
  saveInstitutionProfileMock,
} from "../../api/evidenceService";
import { useAuthStore } from "../../store/useAuthStore";
import { useQemsStore } from "../../store/useQemsStore";

const DOC_TYPE_OPTIONS = [
  { code: "QD", label: "Quyết định (QĐ)" },
  { code: "CV", label: "Công văn (CV)" },
  { code: "TB", label: "Thông báo (TB)" },
  { code: "KH", label: "Kế hoạch (KH)" },
  { code: "BC", label: "Báo cáo (BC)" },
  { code: "BB", label: "Biên bản (BB)" },
  { code: "TTR", label: "Tờ trình (TTr)" },
  { code: "HD", label: "Hướng dẫn (HD)" },
];

export default function InstitutionProfileDrawer({
  open,
  onClose,
  programId,
  docType = "QD",
  issuedYear,
  onApply,
}) {
  const currentRole = useAuthStore((s) => s.currentRole);
  const addToast = useQemsStore((s) => s.addToast);
  const isAdmin = currentRole?.id === "admin";

  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [editing, setEditing] = useState(false);
  const [draftEdit, setDraftEdit] = useState(null);
  const [savingEdit, setSavingEdit] = useState(false);

  const [activeDocType, setActiveDocType] = useState(docType || "QD");
  const [selectedSignerIdx, setSelectedSignerIdx] = useState(0);
  const [selectedUnitCode, setSelectedUnitCode] = useState("");
  const [nextNumber, setNextNumber] = useState(null);
  const [loadingNumber, setLoadingNumber] = useState(false);

  useEffect(() => {
    if (docType) setActiveDocType(docType);
  }, [docType]);

  useEffect(() => {
    if (!open) {
      setEditing(false);
      return;
    }
    const controller = new AbortController();
    setLoading(true);
    setErrorMsg("");
    fetchInstitutionProfile({ programId }, { signal: controller.signal })
      .then((data) => {
        if (controller.signal.aborted) return;
        setProfile(data);
        setDraftEdit(structuredClone(data));
        setSelectedSignerIdx(0);
      })
      .catch((err) => {
        if (isRequestCanceled(err)) return;
        setErrorMsg(
          err?.response?.data?.detail ||
            err?.message ||
            "Không thể nạp hồ sơ cơ quan từ máy chủ."
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [open, programId]);

  useEffect(() => {
    if (!open || !profile) return;
    const controller = new AbortController();
    const yearVal = issuedYear || new Date().getFullYear();
    setLoadingNumber(true);
    fetchNextDocumentNumber(
      {
        docType: activeDocType,
        year: yearVal,
        programId,
        donViSoan: selectedUnitCode || undefined,
      },
      { signal: controller.signal }
    )
      .then((res) => {
        if (!controller.signal.aborted) setNextNumber(res);
      })
      .catch((err) => {
        if (!isRequestCanceled(err)) setNextNumber(null);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoadingNumber(false);
      });
    return () => controller.abort();
  }, [open, profile, activeDocType, issuedYear, programId, selectedUnitCode]);

  useEffect(() => {
    if (!open) return;
    const handleKey = (e) => {
      if (e.key === "Escape") onClose?.();
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [open, onClose]);

  if (!open) return null;

  const activeRecipients =
    profile?.noi_nhan_mac_dinh?.[activeDocType] ||
    profile?.noi_nhan_mac_dinh?.DEFAULT ||
    [];
  const selectedSigner =
    profile?.danh_sach_nguoi_ky?.[selectedSignerIdx] ||
    profile?.danh_sach_nguoi_ky?.[0] ||
    null;

  const handleSaveEdit = async (e) => {
    e.preventDefault();
    if (!isAdmin || !draftEdit) return;
    setSavingEdit(true);
    try {
      const saved = await saveInstitutionProfileMock(draftEdit);
      setProfile(saved);
      setDraftEdit(structuredClone(saved));
      setEditing(false);
      addToast({
        type: "success",
        title: "Đã cập nhật Sổ tay cơ quan",
        message: `Đã lưu thông tin ${saved.ten_co_quan}.`,
      });
    } finally {
      setSavingEdit(false);
    }
  };

  const handleApply = () => {
    if (!profile) return;
    onApply?.({
      profile,
      selectedSigner,
      selectedUnitCode,
      nextNumber,
      docType: activeDocType,
    });
    onClose?.();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/40"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Sổ tay cơ quan"
    >
      <aside
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg h-full bg-[var(--qems-bg-surface)] border-l border-[var(--qems-border)] shadow-2xl flex flex-col"
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-[var(--qems-border)] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-[var(--qems-accent-soft)] text-[var(--qems-accent)] flex items-center justify-center shrink-0">
              <Building2 className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-bold text-[var(--qems-text-primary)] truncate">
                Sổ tay cơ quan
              </h2>
              <p className="text-[11px] text-[var(--qems-text-muted)]">
                Thể thức cơ quan ban hành theo Nghị định 30/2020/NĐ-CP
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {isAdmin && !editing && profile && (
              <button
                type="button"
                onClick={() => {
                  setDraftEdit(structuredClone(profile));
                  setEditing(true);
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[var(--qems-accent)] bg-[var(--qems-accent-soft)] rounded-lg hover:opacity-90"
              >
                <Edit3 className="w-3.5 h-3.5" />
                Sửa
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Đóng sổ tay cơ quan"
              className="p-1.5 text-[var(--qems-text-muted)] hover:text-[var(--qems-text-primary)] rounded-lg hover:bg-[var(--qems-bg-hover)]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5 qems-scroll">
          {loading ? (
            <div className="flex items-center justify-center py-12 text-xs text-[var(--qems-text-muted)] gap-2">
              <Loader2 className="w-4 h-4 animate-spin" />
              Đang tải thông tin cơ quan...
            </div>
          ) : errorMsg ? (
            <div className="rounded-lg border border-red-200 bg-red-50 p-3.5 text-xs text-red-700">
              {errorMsg}
            </div>
          ) : editing && isAdmin && draftEdit ? (
            <form id="institution-edit-form" onSubmit={handleSaveEdit} className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-[var(--qems-text-secondary)] mb-1">
                  Cơ quan chủ quản
                </label>
                <input
                  type="text"
                  value={draftEdit.ten_co_quan_chu_quan || ""}
                  onChange={(e) =>
                    setDraftEdit((p) => ({ ...p, ten_co_quan_chu_quan: e.target.value }))
                  }
                  className="w-full h-9 px-3 text-xs bg-[var(--qems-bg-surface)] text-[var(--qems-text-primary)] border border-[var(--qems-border)] rounded-lg"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[var(--qems-text-secondary)] mb-1">
                  Tên cơ quan ban hành *
                </label>
                <input
                  type="text"
                  required
                  value={draftEdit.ten_co_quan || ""}
                  onChange={(e) =>
                    setDraftEdit((p) => ({ ...p, ten_co_quan: e.target.value }))
                  }
                  className="w-full h-9 px-3 text-xs bg-[var(--qems-bg-surface)] text-[var(--qems-text-primary)] border border-[var(--qems-border)] rounded-lg"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[var(--qems-text-secondary)] mb-1">
                    Ký hiệu cơ quan *
                  </label>
                  <input
                    type="text"
                    required
                    value={draftEdit.ky_hieu_co_quan || ""}
                    onChange={(e) =>
                      setDraftEdit((p) => ({ ...p, ky_hieu_co_quan: e.target.value }))
                    }
                    className="w-full h-9 px-3 font-mono text-xs bg-[var(--qems-bg-surface)] text-[var(--qems-text-primary)] border border-[var(--qems-border)] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[var(--qems-text-secondary)] mb-1">
                    Địa danh *
                  </label>
                  <input
                    type="text"
                    required
                    value={draftEdit.dia_danh || ""}
                    onChange={(e) =>
                      setDraftEdit((p) => ({ ...p, dia_danh: e.target.value }))
                    }
                    className="w-full h-9 px-3 text-xs bg-[var(--qems-bg-surface)] text-[var(--qems-text-primary)] border border-[var(--qems-border)] rounded-lg"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[var(--qems-text-secondary)] mb-1">
                  Địa chỉ
                </label>
                <input
                  type="text"
                  value={draftEdit.dia_chi || ""}
                  onChange={(e) =>
                    setDraftEdit((p) => ({ ...p, dia_chi: e.target.value }))
                  }
                  className="w-full h-9 px-3 text-xs bg-[var(--qems-bg-surface)] text-[var(--qems-text-primary)] border border-[var(--qems-border)] rounded-lg"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[var(--qems-text-secondary)] mb-1">
                    Điện thoại
                  </label>
                  <input
                    type="text"
                    value={draftEdit.dien_thoai || ""}
                    onChange={(e) =>
                      setDraftEdit((p) => ({ ...p, dien_thoai: e.target.value }))
                    }
                    className="w-full h-9 px-3 text-xs bg-[var(--qems-bg-surface)] text-[var(--qems-text-primary)] border border-[var(--qems-border)] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[var(--qems-text-secondary)] mb-1">
                    Fax
                  </label>
                  <input
                    type="text"
                    value={draftEdit.fax || ""}
                    onChange={(e) =>
                      setDraftEdit((p) => ({ ...p, fax: e.target.value }))
                    }
                    className="w-full h-9 px-3 text-xs bg-[var(--qems-bg-surface)] text-[var(--qems-text-primary)] border border-[var(--qems-border)] rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[var(--qems-text-secondary)] mb-1">
                    Email
                  </label>
                  <input
                    type="email"
                    value={draftEdit.email || ""}
                    onChange={(e) =>
                      setDraftEdit((p) => ({ ...p, email: e.target.value }))
                    }
                    className="w-full h-9 px-3 text-xs bg-[var(--qems-bg-surface)] text-[var(--qems-text-primary)] border border-[var(--qems-border)] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[var(--qems-text-secondary)] mb-1">
                    Website
                  </label>
                  <input
                    type="text"
                    value={draftEdit.website || ""}
                    onChange={(e) =>
                      setDraftEdit((p) => ({ ...p, website: e.target.value }))
                    }
                    className="w-full h-9 px-3 text-xs bg-[var(--qems-bg-surface)] text-[var(--qems-text-primary)] border border-[var(--qems-border)] rounded-lg"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditing(false)}
                  className="px-3 py-1.5 text-xs font-medium text-[var(--qems-text-secondary)] border border-[var(--qems-border)] rounded-lg hover:bg-[var(--qems-bg-hover)]"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={savingEdit}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#2563EB] rounded-lg hover:bg-[#1D4ED8] disabled:opacity-60"
                >
                  <Save className="w-3.5 h-3.5" />
                  Lưu thay đổi
                </button>
              </div>
            </form>
          ) : profile ? (
            <>
              {/* Thông tin chung cơ quan */}
              <section className="rounded-xl border border-[var(--qems-border)] bg-[var(--qems-bg-subtle)] p-4 space-y-2.5">
                {profile.ten_co_quan_chu_quan && (
                  <p className="text-[11px] font-medium uppercase tracking-wide text-[var(--qems-text-muted)]">
                    {profile.ten_co_quan_chu_quan}
                  </p>
                )}
                <div className="flex items-start justify-between gap-2">
                  <p className="text-sm font-bold text-[var(--qems-text-primary)]">
                    {profile.ten_co_quan}
                  </p>
                  <span className="shrink-0 px-2 py-0.5 rounded font-mono text-[11px] font-semibold bg-[var(--qems-accent-soft)] text-[var(--qems-accent)]">
                    {profile.ky_hieu_co_quan}
                  </span>
                </div>

                <div className="grid grid-cols-1 gap-1.5 text-xs text-[var(--qems-text-secondary)] pt-1">
                  <div className="flex items-center gap-2">
                    <MapPin className="w-3.5 h-3.5 text-[var(--qems-text-muted)] shrink-0" />
                    <span>
                      <strong>{profile.dia_danh}</strong>
                      {profile.dia_chi ? ` · ${profile.dia_chi}` : ""}
                    </span>
                  </div>
                  {(profile.dien_thoai || profile.fax) && (
                    <div className="flex items-center gap-2">
                      <Phone className="w-3.5 h-3.5 text-[var(--qems-text-muted)] shrink-0" />
                      <span>
                        ĐT: {profile.dien_thoai || "—"}
                        {profile.fax ? ` · Fax: ${profile.fax}` : ""}
                      </span>
                    </div>
                  )}
                  {(profile.email || profile.website) && (
                    <div className="flex items-center gap-2">
                      <Mail className="w-3.5 h-3.5 text-[var(--qems-text-muted)] shrink-0" />
                      <span className="truncate">
                        {profile.email || "—"}
                        {profile.website ? ` · ${profile.website}` : ""}
                      </span>
                    </div>
                  )}
                </div>
              </section>

              {/* Gợi ý số & ký hiệu + Loại văn bản */}
              <section className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--qems-text-primary)] flex items-center gap-1.5">
                    <Hash className="w-3.5 h-3.5 text-[var(--qems-accent)]" />
                    Gợi ý số &amp; ký hiệu tiếp theo
                  </h3>
                  {loadingNumber && <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--qems-text-muted)]" />}
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-medium text-[var(--qems-text-muted)] mb-1">
                      Loại văn bản
                    </label>
                    <select
                      value={activeDocType}
                      onChange={(e) => setActiveDocType(e.target.value)}
                      className="w-full h-9 px-2.5 text-xs bg-[var(--qems-bg-surface)] text-[var(--qems-text-primary)] border border-[var(--qems-border)] rounded-lg"
                    >
                      {DOC_TYPE_OPTIONS.map((opt) => (
                        <option key={opt.code} value={opt.code}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-medium text-[var(--qems-text-muted)] mb-1">
                      Đơn vị soạn thảo
                    </label>
                    <select
                      value={selectedUnitCode}
                      onChange={(e) => setSelectedUnitCode(e.target.value)}
                      className="w-full h-9 px-2.5 text-xs bg-[var(--qems-bg-surface)] text-[var(--qems-text-primary)] border border-[var(--qems-border)] rounded-lg"
                    >
                      <option value="">Mặc định cơ quan</option>
                      {(profile.danh_sach_don_vi_soan || []).map((unit) => (
                        <option key={unit.ma_vt} value={unit.ma_vt}>
                          {unit.ma_vt} — {unit.ten}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {nextNumber && (
                  <div className="rounded-lg border border-[var(--qems-border)] bg-[var(--qems-bg-subtle)] px-3.5 py-2.5 flex items-center justify-between text-xs">
                    <span className="text-[var(--qems-text-secondary)]">Số gợi ý ({nextNumber.year}):</span>
                    <span className="font-mono font-bold text-[var(--qems-accent)]">
                      {nextNumber.so_ky_hieu}
                    </span>
                  </div>
                )}
              </section>

              {/* Danh sách người ký */}
              <section className="space-y-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--qems-text-primary)] flex items-center gap-1.5">
                  <UserCheck className="w-3.5 h-3.5 text-[var(--qems-accent)]" />
                  Danh sách người ký ({profile.danh_sach_nguoi_ky?.length || 0})
                </h3>
                <div className="space-y-1.5">
                  {(profile.danh_sach_nguoi_ky || []).map((signer, idx) => {
                    const selected = idx === selectedSignerIdx;
                    return (
                      <button
                        key={`${signer.ho_ten}-${idx}`}
                        type="button"
                        onClick={() => setSelectedSignerIdx(idx)}
                        className={`w-full text-left px-3 py-2.5 rounded-lg border transition-colors flex items-center justify-between gap-2 ${
                          selected
                            ? "border-[var(--qems-accent)] bg-[var(--qems-accent-soft)]"
                            : "border-[var(--qems-border)] bg-[var(--qems-bg-surface)] hover:bg-[var(--qems-bg-hover)]"
                        }`}
                      >
                        <div>
                          <p className="text-xs font-semibold text-[var(--qems-text-primary)]">
                            {signer.ho_ten}
                          </p>
                          <p className="text-[11px] text-[var(--qems-text-muted)]">
                            {signer.quyen_han_mac_dinh ? `${signer.quyen_han_mac_dinh} ` : ""}
                            {signer.chuc_vu}
                          </p>
                        </div>
                        {selected && <Check className="w-4 h-4 text-[var(--qems-accent)] shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              </section>

              {/* Nơi nhận mặc định */}
              <section className="space-y-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--qems-text-primary)] flex items-center gap-1.5">
                  <Users className="w-3.5 h-3.5 text-[var(--qems-accent)]" />
                  Nơi nhận mặc định ({activeDocType})
                </h3>
                <div className="rounded-lg border border-[var(--qems-border)] bg-[var(--qems-bg-subtle)] p-3 text-xs text-[var(--qems-text-secondary)]">
                  {activeRecipients.length > 0 ? (
                    <ul className="space-y-1">
                      {activeRecipients.map((line, i) => (
                        <li key={i}>- {line.replace(/^-\s*/, "")}</li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-[var(--qems-text-muted)]">Chưa cấu hình nơi nhận mặc định.</p>
                  )}
                </div>
              </section>
            </>
          ) : null}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-[var(--qems-border)] bg-[var(--qems-bg-subtle)] flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-2 text-xs font-medium text-[var(--qems-text-secondary)] bg-[var(--qems-bg-surface)] border border-[var(--qems-border)] rounded-lg hover:bg-[var(--qems-bg-hover)]"
          >
            Đóng
          </button>
          <button
            type="button"
            disabled={!profile || loading}
            onClick={handleApply}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#2563EB] rounded-lg hover:bg-[#1D4ED8] disabled:bg-[#CBD5E1] disabled:cursor-not-allowed"
          >
            <Check className="w-3.5 h-3.5" />
            Áp dụng vào văn bản
          </button>
        </div>
      </aside>
    </div>
  );
}

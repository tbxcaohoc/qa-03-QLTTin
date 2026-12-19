import React, { useEffect, useMemo, useState } from "react";
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  Building2,
  ChevronDown,
  ChevronRight,
  FileCheck2,
  FolderTree,
  GripVertical,
  Hash,
  ListPlus,
  Loader2,
  Plus,
  Save,
  Table2,
  Trash2,
  X,
} from "lucide-react";
import {
  RECIPIENT_SUGGESTIONS,
  createBlockId,
  evaluateDraftReportLocally,
  fetchNextDocumentNumber,
  formatNd30Date,
  getDocTypeMeta,
  parseFlexibleDate,
  renumberNoiDungBlocks,
} from "../../../api/nd30";
import { applyInstitutionProfileToForm } from "../../../api/evidenceService";
import { useContextStore } from "../../../store/useContextStore";
import { useQemsStore } from "../../../store/useQemsStore";
import InstitutionProfileDrawer from "../InstitutionProfileDrawer";
import A4Preview from "./A4Preview";
import TreeDocPickerModal from "./TreeDocPickerModal";

function CollapsibleGroup({
  title,
  subtitle,
  defaultOpen = true,
  zoneIds,
  onHoverZone,
  children,
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div
      onMouseEnter={() => onHoverZone?.(zoneIds)}
      onMouseLeave={() => onHoverZone?.(null)}
      onFocus={() => onHoverZone?.(zoneIds)}
      className="rounded-xl border border-[var(--qems-border)] bg-[var(--qems-bg-surface)] overflow-hidden"
    >
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="w-full px-3.5 py-2.5 bg-[var(--qems-bg-subtle)] border-b border-[var(--qems-border)] flex items-center justify-between gap-2 text-left"
      >
        <div className="flex items-center gap-2 min-w-0">
          {open ? (
            <ChevronDown className="w-3.5 h-3.5 text-[var(--qems-text-muted)] shrink-0" />
          ) : (
            <ChevronRight className="w-3.5 h-3.5 text-[var(--qems-text-muted)] shrink-0" />
          )}
          <span className="text-xs font-bold text-[var(--qems-text-primary)] truncate">
            {title}
          </span>
        </div>
        {subtitle && (
          <span className="text-[11px] text-[var(--qems-text-muted)] shrink-0">
            {subtitle}
          </span>
        )}
      </button>
      {open && <div className="p-3.5 space-y-3">{children}</div>}
    </div>
  );
}

export default function StepCompose({
  evidence = null,
  draft,
  onChangeDraft,
  lastSavedAt,
  savingDraft,
  onManualSaveDraft,
  onNextReview,
  onPickTreeVersion = undefined,
}) {
  const programId = useContextStore((s) => s.programId);
  const addToast = useQemsStore((s) => s.addToast);

  const [hoveredZone, setHoveredZone] = useState(null);
  const [handbookOpen, setHandbookOpen] = useState(false);
  const [treePickerOpen, setTreePickerOpen] = useState(false);
  const [suggestingNo, setSuggestingNo] = useState(false);
  const [recipientInput, setRecipientInput] = useState("");
  const [dragBlockIdx, setDragBlockIdx] = useState(null);

  const meta = getDocTypeMeta(draft.docType);
  const parsedDate = parseFlexibleDate(draft.ngayBanHanh);
  const formattedDatePreview = formatNd30Date(draft.ngayBanHanh, draft.diaDanh);
  const liveReport = useMemo(() => evaluateDraftReportLocally(draft), [draft]);
  const liveErrorCount = liveReport.counts?.error ?? 0;
  const liveScore = liveReport.score ?? liveReport.total_score ?? 0;

  // Giữ đồng bộ form khi đổi loại văn bản nếu cần
  useEffect(() => {
    setDragBlockIdx(null);
  }, [draft.docType]);

  const updateField = (field, value) => {
    onChangeDraft((prev) => ({ ...prev, [field]: value }));
  };

  const handleSuggestNumber = async () => {
    setSuggestingNo(true);
    try {
      const year = parsedDate?.year || new Date().getFullYear();
      const res = await fetchNextDocumentNumber({
        docType: draft.docType,
        year,
        programId,
      });
      onChangeDraft((prev) => ({
        ...prev,
        so: res.so,
        kyHieu: res.ky_hieu,
      }));
      addToast({
        type: "info",
        title: "Đã gợi ý số & ký hiệu",
        message: `Gợi ý tiếp theo: ${res.so_ky_hieu}`,
      });
    } catch (err) {
      addToast({
        type: "error",
        title: "Không lấy được số gợi ý",
        message: err?.message || "Vui lòng thử lại.",
      });
    } finally {
      setSuggestingNo(false);
    }
  };

  const handleApplyProfile = ({ profile, selectedSigner, nextNumber }) => {
    onChangeDraft((prev) => {
      const formLike = {
        docType: prev.docType,
        coQuanChuQuan: prev.coQuanChuQuan,
        coQuanBanHanh: prev.coQuanBanHanh,
        diaDanh: prev.diaDanh,
        diaChiCoQuan: prev.diaChiCoQuan,
        signerName: prev.hoTenKy,
        chucVuKy: prev.chucVuKy,
        quyenHanKy: prev.quyenHanKy,
        noiNhan: (prev.noiNhan || []).join("\n"),
        decisionNo: prev.so && prev.kyHieu ? `${prev.so}/${prev.kyHieu}` : "",
      };
      const { nextForm, appliedFields } = applyInstitutionProfileToForm(formLike, profile, {
        docType: prev.docType,
        signer: selectedSigner,
        nextNumber,
      });

      const [parsedSo, ...restKy] = String(nextForm.decisionNo || "").split("/");
      const nextRecipients =
        (prev.noiNhan || []).length === 0 && nextForm.noiNhan
          ? nextForm.noiNhan.split(/\r?\n/).filter(Boolean)
          : prev.noiNhan;

      addToast({
        type: "info",
        title: "Áp dụng Sổ tay cơ quan",
        message:
          appliedFields.length > 0
            ? `Đã điền trường trống: ${appliedFields.join(", ")}.`
            : "Các trường đều đã có dữ liệu.",
      });

      return {
        ...prev,
        coQuanChuQuan: nextForm.coQuanChuQuan || "",
        coQuanBanHanh: nextForm.coQuanBanHanh || "",
        diaDanh: nextForm.diaDanh || "",
        diaChiCoQuan: nextForm.diaChiCoQuan || "",
        hoTenKy: nextForm.signerName || "",
        chucVuKy: nextForm.chucVuKy || "",
        quyenHanKy: nextForm.quyenHanKy || "",
        noiNhan: nextRecipients,
        so: prev.so || parsedSo || "",
        kyHieu: prev.kyHieu || restKy.join("/") || "",
      };
    });
  };

  // Thao tác Căn cứ
  const handleAddCanCu = () => {
    updateField("canCu", [...(draft.canCu || []), "Căn cứ "]);
  };
  const handleUpdateCanCu = (idx, val) => {
    const next = [...(draft.canCu || [])];
    next[idx] = val;
    updateField("canCu", next);
  };
  const handleRemoveCanCu = (idx) => {
    updateField(
      "canCu",
      (draft.canCu || []).filter((_, i) => i !== idx)
    );
  };

  // Thao tác khối nội dung (tự động đánh số lại Điều / Khoản + trích dẫn)
  const applyBlocksChange = (updater) => {
    onChangeDraft((prev) => {
      const nextRaw = typeof updater === "function" ? updater(prev.noiDung || []) : updater;
      const renumbered = renumberNoiDungBlocks(nextRaw, { noiNhan: prev.noiNhan });
      return {
        ...prev,
        noiDung: renumbered.blocks,
        noiNhan: renumbered.noiNhan,
      };
    });
  };

  const handleAddBlock = (kind) => {
    if (kind === "dieu") {
      applyBlocksChange((list) => [
        ...list,
        {
          id: createBlockId(),
          type: "heading",
          kind: "dieu",
          level: 1,
          text: "Điều 1. Nội dung điều mới.",
        },
      ]);
    } else if (kind === "khoan") {
      applyBlocksChange((list) => [
        ...list,
        {
          id: createBlockId(),
          type: "heading",
          kind: "khoan",
          level: 2,
          text: "1. Khoản quy định chi tiết.",
        },
      ]);
    } else if (kind === "bullet") {
      applyBlocksChange((list) => [
        ...list,
        { id: createBlockId(), type: "bullet", text: "Nội dung gạch đầu dòng." },
      ]);
    } else if (kind === "table") {
      applyBlocksChange((list) => [
        ...list,
        {
          id: createBlockId(),
          type: "table",
          hasHeader: true,
          text: "",
          rows: [
            ["STT", "Nội dung", "Ghi chú"],
            ["1", "Hồ sơ minh chứng", "Bản chính"],
          ],
        },
      ]);
    } else {
      applyBlocksChange((list) => [
        ...list,
        { id: createBlockId(), type: "paragraph", text: "Đoạn nội dung mới." },
      ]);
    }
  };

  const handleUpdateBlockText = (blockId, text) => {
    onChangeDraft((prev) => ({
      ...prev,
      noiDung: (prev.noiDung || []).map((b) =>
        b.id === blockId ? { ...b, text } : b
      ),
    }));
  };

  const handleUpdateTableCell = (blockId, rIdx, cIdx, val) => {
    onChangeDraft((prev) => ({
      ...prev,
      noiDung: (prev.noiDung || []).map((b) => {
        if (b.id !== blockId) return b;
        const rows = (b.rows || []).map((row, ri) =>
          ri === rIdx ? row.map((cell, ci) => (ci === cIdx ? val : cell)) : row
        );
        return { ...b, rows };
      }),
    }));
  };

  const handleAddTableRow = (blockId) => {
    onChangeDraft((prev) => ({
      ...prev,
      noiDung: (prev.noiDung || []).map((b) => {
        if (b.id !== blockId) return b;
        const colCount = b.rows?.[0]?.length || 3;
        return {
          ...b,
          rows: [...(b.rows || []), Array.from({ length: colCount }, () => "")],
        };
      }),
    }));
  };

  const handleDeleteBlock = (blockId) => {
    applyBlocksChange((list) => list.filter((b) => b.id !== blockId));
  };

  const handleMoveBlock = (fromIdx, toIdx) => {
    if (toIdx < 0 || toIdx >= (draft.noiDung || []).length || fromIdx === toIdx) return;
    applyBlocksChange((list) => {
      const next = [...list];
      const [moved] = next.splice(fromIdx, 1);
      next.splice(toIdx, 0, moved);
      return next;
    });
  };

  // Nơi nhận tag
  const handleAddRecipient = (val) => {
    const clean = String(val || "").trim();
    if (!clean) return;
    const existing = draft.noiNhan || [];
    if (!existing.includes(clean)) {
      updateField("noiNhan", [...existing, clean]);
    }
    setRecipientInput("");
  };

  const handleRemoveRecipient = (idx) => {
    updateField(
      "noiNhan",
      (draft.noiNhan || []).filter((_, i) => i !== idx)
    );
  };

  return (
    <div className="space-y-4">
      {/* Thanh hành động đầu Bước 2 */}
      <div className="rounded-xl border border-[var(--qems-border)] bg-[var(--qems-bg-subtle)] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="px-2 py-0.5 rounded font-mono text-[11px] font-bold bg-[var(--qems-accent-soft)] text-[var(--qems-accent)]">
            {meta.name} ({meta.abbreviation})
          </span>
          <button
            type="button"
            onClick={onNextReview}
            title="Nhấn để mở màn hình Soát lỗi chi tiết theo Nghị định 30"
            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-semibold border transition-colors ${
              liveErrorCount > 0 || liveScore < 75
                ? "bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100"
                : "bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100"
            }`}
          >
            <FileCheck2 className="w-3 h-3" />
            <span>
              NĐ 30: {liveScore}/100 ({liveReport.grade})
              {liveErrorCount > 0 ? ` · ${liveErrorCount} lỗi` : " · Đạt"}
            </span>
          </button>
          <span className="text-[11px] text-[var(--qems-text-muted)] tabular-nums">
            {savingDraft
              ? "Đang lưu nháp..."
              : lastSavedAt
              ? `Đã lưu nháp lúc ${lastSavedAt}`
              : "Tự lưu nháp sau 3 giây"}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onPickTreeVersion && (
            <button
              type="button"
              onClick={() => setTreePickerOpen(true)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-[var(--qems-text-primary)] bg-[var(--qems-bg-surface)] border border-[var(--qems-border)] rounded-lg hover:bg-[var(--qems-bg-hover)]"
            >
              <FolderTree className="w-3.5 h-3.5 text-[var(--qems-accent)]" />
              Chọn từ cây
            </button>
          )}

          <button
            type="button"
            onClick={() => setHandbookOpen(true)}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-[var(--qems-accent)] bg-[var(--qems-bg-surface)] border border-[var(--qems-accent-border)] rounded-lg hover:bg-[var(--qems-accent-soft)]"
          >
            <Building2 className="w-3.5 h-3.5" />
            Sổ tay cơ quan
          </button>

          <button
            type="button"
            disabled={suggestingNo}
            onClick={handleSuggestNumber}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-[var(--qems-text-primary)] bg-[var(--qems-bg-surface)] border border-[var(--qems-border)] rounded-lg hover:bg-[var(--qems-bg-hover)] disabled:opacity-50"
          >
            {suggestingNo ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Hash className="w-3.5 h-3.5 text-[var(--qems-accent)]" />
            )}
            Gợi ý số ký hiệu
          </button>

          <button
            type="button"
            onClick={onManualSaveDraft}
            title="Lưu nháp (Ctrl+S)"
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[var(--qems-text-primary)] bg-[var(--qems-bg-surface)] border border-[var(--qems-border)] rounded-lg hover:bg-[var(--qems-bg-hover)]"
          >
            <Save className="w-3.5 h-3.5" />
            Lưu nháp
          </button>

          <button
            type="button"
            onClick={onNextReview}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[var(--qems-accent)] rounded-lg hover:bg-[var(--qems-accent-hover)]"
          >
            Soát lỗi
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Thông báo nguồn gốc khi đang điều chỉnh văn bản từ cây thư mục / nhập sẵn */}
      {draft.rebuildMode && (
        <div className="rounded-xl border border-[#FDE68A] bg-[#FFFBEB] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-[#92400E]">
          <div className="min-w-0">
            <span className="font-semibold">Đang điều chỉnh cập nhật:</span>{" "}
            <span className="font-mono font-semibold">
              {[
                draft.sourceEvidenceCode || null,
                draft.sourceVersionNo ? `v${draft.sourceVersionNo}` : null,
                draft.sourceFileName || null,
              ]
                .filter(Boolean)
                .join(" · ")}
            </span>
            <span className="ml-1.5 text-[#B45309]">
              — Lưu kết quả ở Bước ④ sẽ tạo phiên bản mới, giữ nguyên bản gốc trong cây thư mục.
            </span>
          </div>
          {onPickTreeVersion && (
            <button
              type="button"
              onClick={() => setTreePickerOpen(true)}
              className="px-2.5 py-1 text-[11px] font-semibold text-[#92400E] bg-white border border-[#FDE68A] rounded-md hover:bg-[#FEF3C7] shrink-0"
            >
              Đổi văn bản khác
            </button>
          )}
        </div>
      )}

      {/* Bố cục 2 cột: Form trái & A4 Preview phải */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
        {/* Cột trái: Form thể thức gập được */}
        <div className="xl:col-span-7 space-y-3">
          {/* 1. Cơ quan & số ký hiệu */}
          <CollapsibleGroup
            title="Cơ quan & số ký hiệu"
            subtitle="Ô 1–3"
            zoneIds={[1, 2, 3]}
            onHoverZone={setHoveredZone}
          >
            <div>
              <label
                htmlFor="nd30-co-quan-chu-quan"
                className="block text-xs font-medium text-[var(--qems-text-secondary)] mb-1"
              >
                Cơ quan chủ quản (tùy chọn)
              </label>
              <input
                id="nd30-co-quan-chu-quan"
                type="text"
                value={draft.coQuanChuQuan}
                onChange={(e) => updateField("coQuanChuQuan", e.target.value)}
                placeholder="Ví dụ: BỘ GIÁO DỤC VÀ ĐÀO TẠO"
                className="w-full h-9 px-3 text-xs bg-[var(--qems-bg-surface)] text-[var(--qems-text-primary)] border border-[var(--qems-border)] rounded-lg"
              />
            </div>

            <div>
              <label
                htmlFor="nd30-co-quan-ban-hanh"
                className="block text-xs font-medium text-[var(--qems-text-secondary)] mb-1"
              >
                Cơ quan ban hành *
              </label>
              <input
                id="nd30-co-quan-ban-hanh"
                type="text"
                value={draft.coQuanBanHanh}
                onChange={(e) => updateField("coQuanBanHanh", e.target.value)}
                placeholder="TRƯỜNG ĐẠI HỌC ..."
                className="w-full h-9 px-3 text-xs bg-[var(--qems-bg-surface)] text-[var(--qems-text-primary)] border border-[var(--qems-border)] rounded-lg"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="nd30-so"
                  className="block text-xs font-medium text-[var(--qems-text-secondary)] mb-1"
                >
                  Số văn bản
                </label>
                <input
                  id="nd30-so"
                  type="text"
                  value={draft.so}
                  onChange={(e) => updateField("so", e.target.value)}
                  placeholder="01"
                  className="w-full h-9 px-3 font-mono text-xs bg-[var(--qems-bg-surface)] text-[var(--qems-text-primary)] border border-[var(--qems-border)] rounded-lg"
                />
              </div>
              <div>
                <label
                  htmlFor="nd30-ky-hieu"
                  className="block text-xs font-medium text-[var(--qems-text-secondary)] mb-1"
                >
                  Ký hiệu
                </label>
                <input
                  id="nd30-ky-hieu"
                  type="text"
                  value={draft.kyHieu}
                  onChange={(e) => updateField("kyHieu", e.target.value)}
                  placeholder={`${meta.abbreviation}-ĐHM`}
                  className="w-full h-9 px-3 font-mono text-xs bg-[var(--qems-bg-surface)] text-[var(--qems-text-primary)] border border-[var(--qems-border)] rounded-lg"
                />
              </div>
            </div>
          </CollapsibleGroup>

          {/* 2. Địa danh, ngày */}
          <CollapsibleGroup
            title="Địa danh, ngày"
            subtitle="Ô 5"
            zoneIds={[5]}
            onHoverZone={setHoveredZone}
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="nd30-dia-danh"
                  className="block text-xs font-medium text-[var(--qems-text-secondary)] mb-1"
                >
                  Địa danh
                </label>
                <input
                  id="nd30-dia-danh"
                  type="text"
                  value={draft.diaDanh}
                  onChange={(e) => updateField("diaDanh", e.target.value)}
                  placeholder="TP. Hồ Chí Minh"
                  className="w-full h-9 px-3 text-xs bg-[var(--qems-bg-surface)] text-[var(--qems-text-primary)] border border-[var(--qems-border)] rounded-lg"
                />
              </div>

              <div>
                <label
                  htmlFor="nd30-ngay-ban-hanh"
                  className="block text-xs font-medium text-[var(--qems-text-secondary)] mb-1"
                >
                  Ngày ban hành
                </label>
                <div className="flex items-center gap-1.5">
                  <input
                    id="nd30-ngay-ban-hanh"
                    aria-label="Ngày ban hành"
                    type="text"
                    value={draft.ngayBanHanh}
                    onChange={(e) => updateField("ngayBanHanh", e.target.value)}
                    placeholder="dd/mm/yyyy hoặc yyyy-mm-dd"
                    className="flex-1 min-w-0 h-9 px-3 font-mono text-xs bg-[var(--qems-bg-surface)] text-[var(--qems-text-primary)] border border-[var(--qems-border)] rounded-lg"
                  />
                  <input
                    type="date"
                    aria-label="Chọn ngày trên lịch"
                    value={parsedDate?.iso || ""}
                    onChange={(e) => updateField("ngayBanHanh", e.target.value)}
                    className="w-9 shrink-0 h-9 px-1.5 text-xs bg-[var(--qems-bg-surface)] text-[var(--qems-text-primary)] border border-[var(--qems-border)] rounded-lg"
                  />
                </div>
                <p className="text-[11px] text-[var(--qems-text-muted)] mt-1 italic">
                  Hiển thị: {formattedDatePreview}
                </p>
              </div>
            </div>
          </CollapsibleGroup>

          {/* 3. Tên loại, trích yếu */}
          <CollapsibleGroup
            title="Tên loại, trích yếu"
            subtitle="Ô 6–7"
            zoneIds={[6, 7]}
            onHoverZone={setHoveredZone}
          >
            {meta.showTenLoai ? (
              <div>
                <label
                  htmlFor="nd30-ten-loai"
                  className="block text-xs font-medium text-[var(--qems-text-secondary)] mb-1"
                >
                  Tên loại văn bản
                </label>
                <input
                  id="nd30-ten-loai"
                  type="text"
                  value={draft.tenLoai}
                  onChange={(e) => updateField("tenLoai", e.target.value)}
                  className="w-full h-9 px-3 text-xs font-semibold uppercase bg-[var(--qems-bg-surface)] text-[var(--qems-text-primary)] border border-[var(--qems-border)] rounded-lg"
                />
              </div>
            ) : (
              <p className="text-[11px] text-[var(--qems-text-muted)] italic">
                Công văn không ghi tên loại văn bản (NĐ 30/2020, Phụ lục I, mục 5b).
              </p>
            )}

            <div>
              <label
                htmlFor="nd30-trich-yeu"
                className="block text-xs font-medium text-[var(--qems-text-secondary)] mb-1"
              >
                Trích yếu nội dung *
              </label>
              <textarea
                id="nd30-trich-yeu"
                rows={2}
                value={draft.trichYeu}
                onChange={(e) => updateField("trichYeu", e.target.value)}
                placeholder={meta.code === "CV" ? "V/v ..." : "Về việc ..."}
                className="w-full px-3 py-2 text-xs bg-[var(--qems-bg-surface)] text-[var(--qems-text-primary)] border border-[var(--qems-border)] rounded-lg"
              />
            </div>

            {meta.showKinhGui && (
              <div>
                <label
                  htmlFor="nd30-kinh-gui"
                  className="block text-xs font-medium text-[var(--qems-text-secondary)] mb-1"
                >
                  Kính gửi
                </label>
                <input
                  id="nd30-kinh-gui"
                  type="text"
                  value={draft.kinhGui || ""}
                  onChange={(e) => updateField("kinhGui", e.target.value)}
                  placeholder="Cơ quan / đơn vị / cá nhân nhận văn bản"
                  className="w-full h-9 px-3 text-xs bg-[var(--qems-bg-surface)] text-[var(--qems-text-primary)] border border-[var(--qems-border)] rounded-lg"
                />
              </div>
            )}
          </CollapsibleGroup>

          {/* 4. Căn cứ */}
          {meta.showCanCu && (
            <CollapsibleGroup
              title="Căn cứ"
              subtitle={`Ô 8 · ${(draft.canCu || []).length} dòng`}
              defaultOpen={meta.code === "QD" || meta.code === "TTR"}
              zoneIds={[8]}
              onHoverZone={setHoveredZone}
            >
              <div className="space-y-2">
                {(draft.canCu || []).map((line, idx) => (
                  <div key={idx} className="flex items-start gap-2">
                    <input
                      type="text"
                      aria-label={`Căn cứ ${idx + 1}`}
                      value={line}
                      onChange={(e) => handleUpdateCanCu(idx, e.target.value)}
                      className="flex-1 h-8 px-2.5 text-xs bg-[var(--qems-bg-surface)] text-[var(--qems-text-primary)] border border-[var(--qems-border)] rounded-lg"
                    />
                    <button
                      type="button"
                      onClick={() => handleRemoveCanCu(idx)}
                      aria-label={`Xóa căn cứ ${idx + 1}`}
                      className="p-1.5 text-[var(--qems-text-muted)] hover:text-[var(--qems-danger)]"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
                <button
                  type="button"
                  onClick={handleAddCanCu}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-[var(--qems-accent)] bg-[var(--qems-accent-soft)] rounded-lg hover:opacity-90"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Thêm căn cứ
                </button>
              </div>
            </CollapsibleGroup>
          )}

          {/* 5. Nội dung (trình soạn thảo khối) */}
          <CollapsibleGroup
            title="Nội dung"
            subtitle={`Ô 9 · ${(draft.noiDung || []).length} khối`}
            zoneIds={[9]}
            onHoverZone={setHoveredZone}
          >
            <div className="flex flex-wrap items-center gap-1.5 pb-2 border-b border-[var(--qems-border)]">
              <button
                type="button"
                onClick={() => handleAddBlock("dieu")}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-[var(--qems-accent)] bg-[var(--qems-accent-soft)] border border-[var(--qems-accent-border)] rounded-lg"
              >
                <Plus className="w-3 h-3" />
                Điều
              </button>
              <button
                type="button"
                onClick={() => handleAddBlock("khoan")}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-[var(--qems-text-primary)] bg-[var(--qems-bg-subtle)] border border-[var(--qems-border)] rounded-lg hover:bg-[var(--qems-bg-hover)]"
              >
                <Plus className="w-3 h-3" />
                Khoản
              </button>
              <button
                type="button"
                onClick={() => handleAddBlock("paragraph")}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-[var(--qems-text-primary)] bg-[var(--qems-bg-subtle)] border border-[var(--qems-border)] rounded-lg hover:bg-[var(--qems-bg-hover)]"
              >
                <ListPlus className="w-3 h-3" />
                Đoạn văn
              </button>
              <button
                type="button"
                onClick={() => handleAddBlock("bullet")}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-[var(--qems-text-primary)] bg-[var(--qems-bg-subtle)] border border-[var(--qems-border)] rounded-lg hover:bg-[var(--qems-bg-hover)]"
              >
                <Plus className="w-3 h-3" />
                Gạch đầu dòng
              </button>
              <button
                type="button"
                onClick={() => handleAddBlock("table")}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-[var(--qems-text-primary)] bg-[var(--qems-bg-subtle)] border border-[var(--qems-border)] rounded-lg hover:bg-[var(--qems-bg-hover)]"
              >
                <Table2 className="w-3 h-3" />
                Bảng
              </button>
            </div>

            <div className="space-y-2.5" data-testid="nd30-blocks-editor">
              {(draft.noiDung || []).map((block, idx) => (
                <div
                  key={block.id}
                  draggable
                  onDragStart={() => setDragBlockIdx(idx)}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={() => {
                    if (dragBlockIdx !== null && dragBlockIdx !== idx) {
                      handleMoveBlock(dragBlockIdx, idx);
                    }
                    setDragBlockIdx(null);
                  }}
                  data-testid={`nd30-block-${idx}`}
                  className="rounded-lg border border-[var(--qems-border)] bg-[var(--qems-bg-subtle)] p-2.5 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[var(--qems-text-muted)]">
                      <GripVertical className="w-3.5 h-3.5 cursor-grab" />
                      <span className="uppercase">
                        {block.kind === "dieu"
                          ? "Điều"
                          : block.kind === "khoan"
                          ? "Khoản"
                          : block.type === "bullet"
                          ? "Gạch đầu dòng"
                          : block.type === "table"
                          ? "Bảng"
                          : block.type === "heading"
                          ? "Mục"
                          : "Đoạn văn"}
                      </span>
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => handleMoveBlock(idx, idx - 1)}
                        aria-label={`Di chuyển khối ${idx + 1} lên`}
                        className="p-1 text-[var(--qems-text-muted)] hover:text-[var(--qems-text-primary)] disabled:opacity-30"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === (draft.noiDung || []).length - 1}
                        onClick={() => handleMoveBlock(idx, idx + 1)}
                        aria-label={`Di chuyển khối ${idx + 1} xuống`}
                        className="p-1 text-[var(--qems-text-muted)] hover:text-[var(--qems-text-primary)] disabled:opacity-30"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteBlock(block.id)}
                        aria-label={`Xóa khối ${idx + 1}`}
                        className="p-1 text-[var(--qems-text-muted)] hover:text-[var(--qems-danger)]"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {block.type === "table" ? (
                    <div className="space-y-1.5">
                      <div className="overflow-x-auto">
                        <table className="w-full border-collapse text-xs">
                          <tbody>
                            {(block.rows || []).map((row, rIdx) => (
                              <tr key={rIdx}>
                                {row.map((cell, cIdx) => (
                                  <td key={cIdx} className="p-0.5">
                                    <input
                                      type="text"
                                      value={cell}
                                      onChange={(e) =>
                                        handleUpdateTableCell(
                                          block.id,
                                          rIdx,
                                          cIdx,
                                          e.target.value
                                        )
                                      }
                                      className="w-full h-7 px-2 text-xs bg-[var(--qems-bg-surface)] text-[var(--qems-text-primary)] border border-[var(--qems-border)] rounded"
                                    />
                                  </td>
                                ))}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleAddTableRow(block.id)}
                        className="text-[11px] font-medium text-[var(--qems-accent)] hover:underline"
                      >
                        + Thêm dòng bảng
                      </button>
                    </div>
                  ) : (
                    <textarea
                      rows={block.type === "paragraph" ? 3 : 2}
                      value={block.text}
                      aria-label={`Nội dung khối ${idx + 1}`}
                      onChange={(e) => handleUpdateBlockText(block.id, e.target.value)}
                      className="w-full px-2.5 py-1.5 text-xs bg-[var(--qems-bg-surface)] text-[var(--qems-text-primary)] border border-[var(--qems-border)] rounded-lg"
                    />
                  )}
                </div>
              ))}
            </div>
          </CollapsibleGroup>

          {/* 6. Người ký */}
          <CollapsibleGroup
            title="Người ký"
            subtitle="Ô 10–12"
            defaultOpen={false}
            zoneIds={[10, 11, 12]}
            onHoverZone={setHoveredZone}
          >
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label
                  htmlFor="nd30-quyen-han-ky"
                  className="block text-xs font-medium text-[var(--qems-text-secondary)] mb-1"
                >
                  Quyền hạn ký
                </label>
                <select
                  id="nd30-quyen-han-ky"
                  value={draft.quyenHanKy}
                  onChange={(e) => updateField("quyenHanKy", e.target.value)}
                  className="w-full h-9 px-2.5 text-xs bg-[var(--qems-bg-surface)] text-[var(--qems-text-primary)] border border-[var(--qems-border)] rounded-lg"
                >
                  <option value="">Trực tiếp ký</option>
                  <option value="TM.">TM. (Thay mặt)</option>
                  <option value="KT.">KT. (Ký thay)</option>
                  <option value="TL.">TL. (Thừa lệnh)</option>
                  <option value="TUQ.">TUQ. (Thừa ủy quyền)</option>
                </select>
              </div>
              <div>
                <label
                  htmlFor="nd30-chuc-vu-ky"
                  className="block text-xs font-medium text-[var(--qems-text-secondary)] mb-1"
                >
                  Chức vụ ký
                </label>
                <input
                  id="nd30-chuc-vu-ky"
                  type="text"
                  value={draft.chucVuKy}
                  onChange={(e) => updateField("chucVuKy", e.target.value)}
                  className="w-full h-9 px-3 text-xs bg-[var(--qems-bg-surface)] text-[var(--qems-text-primary)] border border-[var(--qems-border)] rounded-lg"
                />
              </div>
              <div>
                <label
                  htmlFor="nd30-ho-ten-ky"
                  className="block text-xs font-medium text-[var(--qems-text-secondary)] mb-1"
                >
                  Họ tên người ký
                </label>
                <input
                  id="nd30-ho-ten-ky"
                  type="text"
                  value={draft.hoTenKy}
                  onChange={(e) => updateField("hoTenKy", e.target.value)}
                  className="w-full h-9 px-3 text-xs bg-[var(--qems-bg-surface)] text-[var(--qems-text-primary)] border border-[var(--qems-border)] rounded-lg"
                />
              </div>
            </div>
          </CollapsibleGroup>

          {/* 7. Nơi nhận */}
          <CollapsibleGroup
            title="Nơi nhận"
            subtitle={`Ô 13 · ${(draft.noiNhan || []).length} mục`}
            defaultOpen={meta.code !== "BB"}
            zoneIds={[13]}
            onHoverZone={setHoveredZone}
          >
            <div className="flex flex-wrap gap-1.5">
              {(draft.noiNhan || []).map((tag, idx) => (
                <span
                  key={`${tag}-${idx}`}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[var(--qems-accent-soft)] text-[var(--qems-accent)] border border-[var(--qems-accent-border)] text-xs font-medium"
                >
                  <span>{tag}</span>
                  <button
                    type="button"
                    onClick={() => handleRemoveRecipient(idx)}
                    aria-label={`Xóa nơi nhận ${tag}`}
                    className="hover:text-[var(--qems-danger)]"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </span>
              ))}
            </div>

            <div className="flex items-center gap-2">
              <input
                type="text"
                value={recipientInput}
                onChange={(e) => setRecipientInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    handleAddRecipient(recipientInput);
                  }
                }}
                placeholder="Nhập nơi nhận và nhấn Enter..."
                className="flex-1 h-8 px-2.5 text-xs bg-[var(--qems-bg-surface)] text-[var(--qems-text-primary)] border border-[var(--qems-border)] rounded-lg"
              />
              <button
                type="button"
                onClick={() => handleAddRecipient(recipientInput)}
                className="px-3 h-8 text-xs font-medium text-[var(--qems-text-primary)] bg-[var(--qems-bg-subtle)] border border-[var(--qems-border)] rounded-lg hover:bg-[var(--qems-bg-hover)]"
              >
                Thêm
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] text-[var(--qems-text-muted)]">Gợi ý:</span>
              {RECIPIENT_SUGGESTIONS.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => handleAddRecipient(s)}
                  className="px-2 py-0.5 text-[11px] rounded border border-[var(--qems-border)] bg-[var(--qems-bg-subtle)] text-[var(--qems-text-secondary)] hover:border-[var(--qems-accent)] hover:text-[var(--qems-accent)]"
                >
                  + {s}
                </button>
              ))}
            </div>
          </CollapsibleGroup>

          {/* 8. Ghi chú nội bộ */}
          <CollapsibleGroup
            title="Ghi chú nội bộ"
            subtitle="Ô 14 & ghi chú soạn thảo"
            defaultOpen={false}
            zoneIds={[14]}
            onHoverZone={setHoveredZone}
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="nd30-dia-chi-co-quan"
                  className="block text-xs font-medium text-[var(--qems-text-secondary)] mb-1"
                >
                  Địa chỉ chân trang (nếu có)
                </label>
                <input
                  id="nd30-dia-chi-co-quan"
                  type="text"
                  value={draft.diaChiCoQuan}
                  onChange={(e) => updateField("diaChiCoQuan", e.target.value)}
                  className="w-full h-9 px-3 text-xs bg-[var(--qems-bg-surface)] text-[var(--qems-text-primary)] border border-[var(--qems-border)] rounded-lg"
                />
              </div>
              <div>
                <label
                  htmlFor="nd30-nguoi-soan"
                  className="block text-xs font-medium text-[var(--qems-text-secondary)] mb-1"
                >
                  Ký hiệu người soạn / số bản
                </label>
                <input
                  id="nd30-nguoi-soan"
                  type="text"
                  value={draft.nguoiSoanSoBan}
                  onChange={(e) => updateField("nguoiSoanSoBan", e.target.value)}
                  placeholder="ĐBCL.03b"
                  className="w-full h-9 px-3 text-xs bg-[var(--qems-bg-surface)] text-[var(--qems-text-primary)] border border-[var(--qems-border)] rounded-lg"
                />
              </div>
            </div>
            <div>
              <label
                htmlFor="nd30-ghi-chu-noi-bo"
                className="block text-xs font-medium text-[var(--qems-text-secondary)] mb-1"
              >
                Ghi chú nội bộ (không in ra DOCX)
              </label>
              <textarea
                id="nd30-ghi-chu-noi-bo"
                rows={2}
                value={draft.ghiChuNoiBo}
                onChange={(e) => updateField("ghiChuNoiBo", e.target.value)}
                placeholder="Ghi chú trao đổi giữa người soạn và tổ thẩm định..."
                className="w-full px-3 py-2 text-xs bg-[var(--qems-bg-surface)] text-[var(--qems-text-primary)] border border-[var(--qems-border)] rounded-lg"
              />
            </div>
          </CollapsibleGroup>
        </div>

        {/* Cột phải: Xem trước A4 trực tiếp */}
        <div className="xl:col-span-5 xl:sticky xl:top-2">
          <A4Preview draft={draft} hoveredZone={hoveredZone} />
        </div>
      </div>

      <InstitutionProfileDrawer
        open={handbookOpen}
        onClose={() => setHandbookOpen(false)}
        programId={programId}
        docType={draft.docType}
        issuedYear={parsedDate?.year || undefined}
        onApply={handleApplyProfile}
      />

      <TreeDocPickerModal
        open={treePickerOpen}
        currentEvidenceId={evidence?.id}
        onClose={() => setTreePickerOpen(false)}
        onPick={(picked) => onPickTreeVersion?.(picked)}
      />
    </div>
  );
}

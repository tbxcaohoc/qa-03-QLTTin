import React, { useEffect, useState } from "react";
import { AlertTriangle, X } from "lucide-react";
import { useQemsStore } from "../../store/useQemsStore";

export default function ConfirmModal() {
  const dialog = useQemsStore((s) => s.confirmDialog);
  const closeConfirm = useQemsStore((s) => s.closeConfirm);
  const [inputVal, setInputVal] = useState("");
  const [inputError, setInputError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    setInputVal("");
    setInputError("");
    setSubmitting(false);
  }, [dialog]);

  if (!dialog) return null;

  const isDanger = dialog.tone !== "primary";

  const handleConfirm = async (e) => {
    e.preventDefault();
    const trimmed = inputVal.trim();
    const minLen = Number(dialog.minReasonLength || 0);
    if (dialog.requireReason && !trimmed) {
      setInputError(dialog.reasonError || "Vui lòng nhập lý do bắt buộc.");
      return;
    }
    if (dialog.requireReason && minLen > 0 && trimmed.length < minLen) {
      setInputError(
        dialog.reasonMinError || `Lý do phải có ít nhất ${minLen} ký tự (hiện tại ${trimmed.length} ký tự).`
      );
      return;
    }
    setSubmitting(true);
    try {
      if (typeof dialog.onConfirm === "function") {
        await dialog.onConfirm(trimmed);
      }
      closeConfirm();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="qems-confirm-title"
      onClick={closeConfirm}
    >
      <form
        onSubmit={handleConfirm}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md bg-[var(--qems-bg-surface)] rounded-[12px] border border-[var(--qems-border)] shadow-xl overflow-hidden"
      >
        <div className="flex items-start justify-between gap-3 px-5 pt-5 pb-3">
          <div className="flex items-start gap-3">
            <div
              className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                isDanger
                  ? "bg-[#FEE2E2] text-[#DC2626] dark:bg-red-950/60 dark:text-red-400"
                  : "bg-[var(--qems-accent-soft)] text-[var(--qems-accent)]"
              }`}
            >
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div>
              <h3 id="qems-confirm-title" className="text-base font-semibold text-[var(--qems-text-primary)]">
                {dialog.title}
              </h3>
              <p className="text-sm text-[var(--qems-text-muted)] mt-1 leading-relaxed">
                {dialog.description}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={closeConfirm}
            aria-label="Đóng hộp thoại"
            className="p-1 text-[var(--qems-text-muted)] hover:text-[var(--qems-text-primary)] rounded-lg hover:bg-[var(--qems-bg-hover)]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {dialog.requireReason && (
          <div className="px-5 pb-3">
            <label className="block text-xs font-medium text-[var(--qems-text-primary)] mb-1.5">
              {dialog.reasonLabel || "Lý do thực hiện"} <span className="text-[var(--qems-danger)]">*</span>
            </label>
            <textarea
              rows={3}
              value={inputVal}
              onChange={(e) => {
                setInputVal(e.target.value);
                if (inputError) setInputError("");
              }}
              placeholder={dialog.reasonPlaceholder || "Nhập lý do cụ thể..."}
              className="w-full px-3 py-2 text-sm border border-[var(--qems-border)] bg-[var(--qems-bg-subtle)] rounded-lg text-[var(--qems-text-primary)] placeholder:text-[var(--qems-text-faint)] focus:outline-none focus:bg-[var(--qems-bg-surface)] focus:border-[var(--qems-accent)] focus:ring-2 focus:ring-[var(--qems-accent)]/15"
              autoFocus
            />
            {inputError && <p className="text-xs text-[var(--qems-danger)] mt-1">{inputError}</p>}
          </div>
        )}

        <div className="flex items-center justify-end gap-2 px-5 py-3.5 bg-[var(--qems-bg-subtle)] border-t border-[var(--qems-border)]">
          <button
            type="button"
            onClick={closeConfirm}
            disabled={submitting}
            className="px-4 py-2 text-xs font-medium text-[var(--qems-text-primary)] bg-[var(--qems-bg-surface)] border border-[var(--qems-border)] rounded-lg hover:bg-[var(--qems-bg-hover)] disabled:opacity-50 transition-colors"
          >
            Hủy bỏ
          </button>
          <button
            type="submit"
            disabled={submitting}
            className={`px-4 py-2 text-xs font-semibold text-white rounded-lg disabled:opacity-50 transition-colors ${
              isDanger
                ? "bg-[#DC2626] hover:bg-[#B91C1C]"
                : "bg-[var(--qems-accent)] hover:bg-[var(--qems-accent-hover)]"
            }`}
          >
            {submitting ? "Đang xử lý..." : dialog.confirmLabel || "Xác nhận"}
          </button>
        </div>
      </form>
    </div>
  );
}

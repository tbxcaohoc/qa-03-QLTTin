import React, { useEffect } from "react";
import { GitCompare, X } from "lucide-react";
import StatusBadge from "../common/StatusBadge";
import FormatScoreBadge from "./FormatScoreBadge";

function formatBytes(bytes) {
  if (!bytes) return "0 B";
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatDateTime(iso) {
  if (!iso) return "—";
  try {
    return new Intl.DateTimeFormat("vi-VN", {
      timeZone: "Asia/Ho_Chi_Minh",
      dateStyle: "short",
      timeStyle: "short",
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export default function CompareDrawer({ open, evidenceCode, comparison, onClose }) {
  useEffect(() => {
    if (!open) return undefined;
    const onEsc = () => onClose?.();
    window.addEventListener("qems:escape", onEsc);
    return () => window.removeEventListener("qems:escape", onEsc);
  }, [open, onClose]);

  if (!open || !comparison) return null;

  const { older, newer, leftRows, rightRows } = comparison;
  const scoreDiff =
    comparison.scoreDiff !== null && comparison.scoreDiff !== undefined
      ? Number(comparison.scoreDiff)
      : older?.formatScore !== null &&
        older?.formatScore !== undefined &&
        newer?.formatScore !== null &&
        newer?.formatScore !== undefined
      ? Number(newer.formatScore) - Number(older.formatScore)
      : null;

  return (
    <div
      className="fixed inset-0 z-40 flex justify-end bg-black/45"
      role="dialog"
      aria-modal="true"
      aria-label="So sánh hai phiên bản minh chứng"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-4xl bg-[var(--qems-bg-surface)] h-full shadow-2xl border-l border-[var(--qems-border)] flex flex-col"
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-[var(--qems-border)] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-[var(--qems-accent-soft)] text-[var(--qems-accent)] flex items-center justify-center">
              <GitCompare className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-[var(--qems-text-primary)]">
                So sánh phiên bản —{" "}
                <span className="font-mono text-[var(--qems-accent)]">{evidenceCode}</span>
              </h3>
              <p className="text-xs text-[var(--qems-text-muted)]">
                Đối chiếu <span className="font-mono font-semibold">v{older.versionNo}</span>{" "}
                với <span className="font-mono font-semibold">v{newer.versionNo}</span>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng bảng so sánh"
            className="p-1.5 rounded-lg text-[var(--qems-text-muted)] hover:text-[var(--qems-text-primary)] hover:bg-[var(--qems-bg-hover)]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Nội dung cuộn */}
        <div className="flex-1 overflow-y-auto qems-scroll p-5 space-y-5">
          {/* Metadata song song */}
          <div className="border border-[var(--qems-border)] rounded-xl overflow-hidden">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-[var(--qems-bg-subtle)] border-b border-[var(--qems-border)]">
                  <th className="py-2.5 px-3 w-40 font-semibold text-[var(--qems-text-muted)]">Thuộc tính</th>
                  <th className="py-2.5 px-3 font-semibold text-[var(--qems-text-primary)]">
                    Bản cũ — <span className="font-mono text-[var(--qems-danger)]">v{older.versionNo}</span>
                  </th>
                  <th className="py-2.5 px-3 font-semibold text-[var(--qems-text-primary)]">
                    Bản mới — <span className="font-mono text-[var(--qems-success)]">v{newer.versionNo}</span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--qems-border)]">
                <tr>
                  <td className="py-2 px-3 text-[var(--qems-text-muted)]">Trạng thái</td>
                  <td className="py-2 px-3"><StatusBadge status={older.status} /></td>
                  <td className="py-2 px-3"><StatusBadge status={newer.status} /></td>
                </tr>
                <tr>
                  <td className="py-2 px-3 text-[var(--qems-text-muted)]">Người tạo</td>
                  <td className="py-2 px-3 font-medium text-[var(--qems-text-primary)]">{older.createdBy}</td>
                  <td className="py-2 px-3 font-medium text-[var(--qems-text-primary)]">{newer.createdBy}</td>
                </tr>
                <tr>
                  <td className="py-2 px-3 text-[var(--qems-text-muted)]">Thời điểm</td>
                  <td className="py-2 px-3 tabular-nums text-[var(--qems-text-secondary)]">{formatDateTime(older.createdAt)}</td>
                  <td className="py-2 px-3 tabular-nums text-[var(--qems-text-secondary)]">{formatDateTime(newer.createdAt)}</td>
                </tr>
                <tr>
                  <td className="py-2 px-3 text-[var(--qems-text-muted)]">Kích thước</td>
                  <td className="py-2 px-3 font-mono text-[var(--qems-text-secondary)]">{formatBytes(older.sizeBytes)}</td>
                  <td className="py-2 px-3 font-mono text-[var(--qems-text-secondary)]">{formatBytes(newer.sizeBytes)}</td>
                </tr>
                <tr>
                  <td className="py-2 px-3 text-[var(--qems-text-muted)]">SHA-256</td>
                  <td className="py-2 px-3 font-mono text-[11px] text-[var(--qems-text-secondary)]">
                    {older.sha256?.slice(0, 20)}…
                  </td>
                  <td className="py-2 px-3 font-mono text-[11px] text-[var(--qems-text-secondary)]">
                    {newer.sha256?.slice(0, 20)}…
                  </td>
                </tr>
                <tr>
                  <td className="py-2 px-3 text-[var(--qems-text-muted)]">Thể thức NĐ 30</td>
                  <td className="py-2 px-3">
                    <FormatScoreBadge version={older} compact />
                  </td>
                  <td className="py-2 px-3">
                    <div className="flex items-center gap-2 flex-wrap">
                      <FormatScoreBadge version={newer} compact />
                      {scoreDiff !== null && (
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[11px] font-semibold tabular-nums ${
                            scoreDiff > 0
                              ? "bg-[#DCFCE7] text-[#15803D] border-[#BBF7D0]"
                              : scoreDiff < 0
                              ? "bg-[#FEE2E2] text-[#B91C1C] border-[#FECACA]"
                              : "bg-[var(--qems-bg-subtle)] text-[var(--qems-text-secondary)] border-[var(--qems-border)]"
                          }`}
                        >
                          Chênh lệch điểm: {scoreDiff > 0 ? `+${scoreDiff}` : scoreDiff} điểm
                        </span>
                      )}
                    </div>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          {/* Khác biệt nội dung 2 cột */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <h4 className="font-semibold text-[var(--qems-text-primary)]">Khác biệt nội dung văn bản</h4>
              <div className="flex items-center gap-3 text-[11px] text-[var(--qems-text-secondary)]">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-3 h-3 rounded bg-red-500/20 border border-red-500/40" />
                  Đoạn xóa (bản cũ)
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-3 h-3 rounded bg-emerald-500/20 border border-emerald-500/40" />
                  Đoạn thêm (bản mới)
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div className="rounded-xl border border-[var(--qems-border)] overflow-hidden">
                <div className="px-3 py-2 bg-[var(--qems-bg-subtle)] border-b border-[var(--qems-border)] text-xs font-mono font-semibold text-[var(--qems-text-secondary)]">
                  v{older.versionNo} · {older.fileName}
                </div>
                <div className="p-3 space-y-1.5 text-xs leading-relaxed">
                  {leftRows.map((row, idx) => (
                    <div
                      key={idx}
                      className={`px-2.5 py-1.5 rounded-md ${
                        row.kind === "removed"
                          ? "bg-red-500/15 text-red-700 dark:text-red-300 border border-red-500/30"
                          : "bg-[var(--qems-bg-surface)] text-[var(--qems-text-secondary)]"
                      }`}
                    >
                      {row.kind === "removed" && (
                        <span className="font-mono font-bold mr-1.5">-</span>
                      )}
                      {row.text}
                    </div>
                  ))}
                </div>
              </div>

              <div className="rounded-xl border border-[var(--qems-border)] overflow-hidden">
                <div className="px-3 py-2 bg-[var(--qems-bg-subtle)] border-b border-[var(--qems-border)] text-xs font-mono font-semibold text-[var(--qems-text-secondary)]">
                  v{newer.versionNo} · {newer.fileName}
                </div>
                <div className="p-3 space-y-1.5 text-xs leading-relaxed">
                  {rightRows.map((row, idx) => (
                    <div
                      key={idx}
                      className={`px-2.5 py-1.5 rounded-md ${
                        row.kind === "added"
                          ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30"
                          : "bg-[var(--qems-bg-surface)] text-[var(--qems-text-secondary)]"
                      }`}
                    >
                      {row.kind === "added" && (
                        <span className="font-mono font-bold mr-1.5">+</span>
                      )}
                      {row.text}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

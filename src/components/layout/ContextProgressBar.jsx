import React, { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { EyeOff } from "lucide-react";
import { fetchEvidenceTree } from "../../api/evidenceService";
import { useContextStore } from "../../store/useContextStore";
import { useQemsStore } from "../../store/useQemsStore";
import { useSelectionStore } from "../../store/useSelectionStore";

export default function ContextProgressBar({ onFilterPick }) {
  const navigate = useNavigate();
  const location = useLocation();

  const standardSetId = useContextStore((s) => s.standardSetId);
  const programId = useContextStore((s) => s.programId);
  const dataVersion = useQemsStore((s) => s.dataVersion);
  const setProgressBarVisible = useQemsStore((s) => s.setProgressBarVisible);

  const statusFilter = useSelectionStore((s) => s.statusFilter);
  const setStatusFilter = useSelectionStore((s) => s.setStatusFilter);

  const [stats, setStats] = useState({
    total: 162,
    withFile: 0,
    approved: 0,
    draft: 0,
  });

  useEffect(() => {
    const controller = new AbortController();
    fetchEvidenceTree({ standardSetId, programId }, { signal: controller.signal })
      .then((standards) => {
        if (controller.signal.aborted) return;
        const list = standards.flatMap((s) =>
          s.criteria.flatMap((c) => c.evidences)
        );
        const total = list.length || 162;
        const withFile = list.filter((e) => e.status !== "EMPTY").length;
        const approved = list.filter((e) => e.status === "APPROVED").length;
        const draft = list.filter((e) => e.status === "DRAFT").length;
        setStats({ total, withFile, approved, draft });
      })
      .catch(() => {
        // Keep last known stats when offline or canceled
      });
    return () => {
      controller.abort();
    };
  }, [standardSetId, programId, dataVersion]);

  const applyTreeFilter = (targetStatus) => {
    const next = statusFilter === targetStatus ? "ALL" : targetStatus;
    setStatusFilter(next);
    if (location.pathname !== "/soan-thao-dich" && location.pathname !== "/phe-duyet-log") {
      navigate("/soan-thao-dich");
    }
    onFilterPick?.();
  };

  const pct = stats.total > 0 ? Math.min(100, Math.round((stats.withFile / stats.total) * 100)) : 0;
  const approvedPct = stats.total > 0 ? Math.min(100, Math.round((stats.approved / stats.total) * 100)) : 0;

  return (
    <div
      role="region"
      aria-label="Tiến độ hồ sơ minh chứng theo ngữ cảnh"
      className="shrink-0 bg-[var(--qems-bg-surface)] border-b border-[var(--qems-border)] px-4 py-1.5 flex items-center justify-between gap-3 flex-wrap"
    >
      <div className="flex items-center gap-2 flex-wrap text-xs">
        <button
          type="button"
          onClick={() => applyTreeFilter("ALL")}
          title="Hiển thị toàn bộ mã minh chứng trên cây"
          className={`px-2 py-0.5 rounded-md font-medium transition-colors tabular-nums whitespace-nowrap ${
            statusFilter === "ALL"
              ? "bg-[var(--qems-accent-soft)] text-[var(--qems-accent)]"
              : "text-[var(--qems-text-secondary)] hover:bg-[var(--qems-bg-hover)]"
          }`}
        >
          Đã có hồ sơ <strong className="font-mono">{stats.withFile}/{stats.total}</strong> MC
        </button>

        <span className="text-[var(--qems-text-faint)] select-none" aria-hidden="true">
          —
        </span>

        <button
          type="button"
          onClick={() => applyTreeFilter("APPROVED")}
          title="Lọc cây bên trái theo trạng thái Đã duyệt"
          className={`px-2 py-0.5 rounded-md font-medium transition-colors tabular-nums whitespace-nowrap ${
            statusFilter === "APPROVED"
              ? "bg-[#DCFCE7] text-[#15803D] dark:bg-emerald-950/60 dark:text-emerald-300"
              : "text-[var(--qems-text-secondary)] hover:bg-[var(--qems-bg-hover)]"
          }`}
        >
          Đã duyệt <strong className="font-mono text-[var(--qems-success)]">{stats.approved}</strong>
        </button>

        <span className="text-[var(--qems-text-faint)] select-none" aria-hidden="true">
          —
        </span>

        <button
          type="button"
          onClick={() => applyTreeFilter("DRAFT")}
          title="Lọc cây bên trái theo trạng thái Đang soạn"
          className={`px-2 py-0.5 rounded-md font-medium transition-colors tabular-nums whitespace-nowrap ${
            statusFilter === "DRAFT"
              ? "bg-[#FEF3C7] text-[#B45309] dark:bg-amber-950/60 dark:text-amber-300"
              : "text-[var(--qems-text-secondary)] hover:bg-[var(--qems-bg-hover)]"
          }`}
        >
          Đang soạn <strong className="font-mono text-[var(--qems-warning)]">{stats.draft}</strong>
        </button>
      </div>

      <div className="flex items-center gap-3 ml-auto">
        <div
          className="hidden sm:flex items-center gap-2"
          title={`Tỷ lệ có hồ sơ: ${pct}% · Đã duyệt: ${approvedPct}%`}
        >
          <div className="w-28 h-1.5 rounded-full bg-[var(--qems-bg-subtle)] border border-[var(--qems-border)] overflow-hidden relative">
            <div
              className="h-full bg-[var(--qems-accent)]/40 transition-all"
              style={{ width: `${pct}%` }}
            />
            <div
              className="h-full bg-[var(--qems-success)] absolute inset-y-0 left-0 transition-all"
              style={{ width: `${approvedPct}%` }}
            />
          </div>
          <span className="font-mono text-[11px] text-[var(--qems-text-muted)] tabular-nums">
            {pct}%
          </span>
        </div>

        <button
          type="button"
          onClick={() => setProgressBarVisible(false)}
          title="Ẩn thanh tiến độ ngữ cảnh"
          aria-label="Ẩn thanh tiến độ ngữ cảnh"
          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] text-[var(--qems-text-muted)] hover:text-[var(--qems-text-primary)] hover:bg-[var(--qems-bg-hover)] transition-colors whitespace-nowrap"
        >
          <EyeOff className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Ẩn</span>
        </button>
      </div>
    </div>
  );
}

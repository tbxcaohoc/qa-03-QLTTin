import React, { useEffect, useState } from "react";
import {
  CheckCircle2,
  Clock,
  GitCompare,
  Link2,
  ShieldAlert,
  Star,
  X,
} from "lucide-react";
import { fetchAuditLogs, isRequestCanceled, setPrimaryLink } from "../../api/evidenceService";
import { useAuthStore } from "../../store/useAuthStore";
import { useQemsStore } from "../../store/useQemsStore";
import { SkeletonRows } from "../common/ListStates";

function formatShortTime(iso) {
  if (!iso) return "—";
  try {
    return new Intl.DateTimeFormat("vi-VN", {
      timeZone: "Asia/Ho_Chi_Minh",
      day: "2-digit",
      month: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export default function EvidenceMetaDrawer({ open, evidence, onClose, onUpdated }) {
  const currentRole = useAuthStore((s) => s.currentRole);
  const can = useAuthStore((s) => s.can);
  const addToast = useQemsStore((s) => s.addToast);
  const dataVersion = useQemsStore((s) => s.dataVersion);

  const [logs, setLogs] = useState([]);
  const [loadingLogs, setLoadingLogs] = useState(false);
  const [settingPrimary, setSettingPrimary] = useState(false);

  useEffect(() => {
    if (!open || !evidence?.code) return undefined;
    const controller = new AbortController();
    setLoadingLogs(true);
    fetchAuditLogs({ evidenceCode: evidence.code, limit: 5 }, { signal: controller.signal })
      .then((rows) => {
        if (!controller.signal.aborted) setLogs(rows);
      })
      .catch((err) => {
        if (isRequestCanceled(err)) return;
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoadingLogs(false);
      });
    return () => {
      controller.abort();
    };
  }, [open, evidence?.code, dataVersion]);

  if (!open || !evidence) return null;

  const canEdit = can("edit");

  const handleSetPrimary = async (linkId) => {
    setSettingPrimary(true);
    try {
      await setPrimaryLink({
        evidenceId: evidence.id,
        linkId,
        actorName: currentRole.userName,
      });
      addToast({
        type: "success",
        title: "Đã gắn liên kết chính (is_primary)",
        message: "Yêu cầu bắt buộc đã hợp lệ, bạn có thể gửi phê duyệt.",
      });
      onUpdated?.();
    } catch (err) {
      addToast({
        type: "error",
        title: "Không thể cập nhật liên kết",
        message: err?.message || "Vui lòng thử lại.",
      });
    } finally {
      setSettingPrimary(false);
    }
  };

  return (
    <aside className="w-[310px] shrink-0 border-l border-[var(--qems-border)] bg-[var(--qems-bg-subtle)] flex flex-col min-h-0 rounded-r-lg">
      <div className="px-4 py-3 bg-[var(--qems-bg-surface)] border-b border-[var(--qems-border)] flex items-center justify-between">
        <h3 className="text-xs font-bold text-[var(--qems-text-primary)] uppercase tracking-wider">
          Chi tiết minh chứng
        </h3>
        <button
          type="button"
          onClick={onClose}
          aria-label="Đóng ngăn chi tiết"
          className="p-1 rounded-md text-[var(--qems-text-muted)] hover:text-[var(--qems-text-primary)] hover:bg-[var(--qems-bg-hover)]"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto qems-scroll p-4 space-y-4 text-xs">
        {/* 1. Yêu cầu minh chứng */}
        <section className="bg-[var(--qems-bg-surface)] rounded-xl border border-[var(--qems-border)] p-3.5 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold text-[var(--qems-text-primary)] inline-flex items-center gap-1.5">
              <ShieldAlert className="w-3.5 h-3.5 text-[var(--qems-accent)]" />
              Yêu cầu minh chứng
            </span>
            <span
              className={`px-2 py-0.5 rounded-full text-[11px] font-semibold border ${
                evidence.requirement?.isMandatory
                  ? "bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30"
                  : "bg-[var(--qems-bg-subtle)] text-[var(--qems-text-secondary)] border-[var(--qems-border)]"
              }`}
            >
              {evidence.requirement?.isMandatory ? "Bắt buộc" : "Khuyến nghị"}
            </span>
          </div>
          <p className="font-mono text-[11px] font-semibold text-[var(--qems-accent)]">
            {evidence.requirement?.code}
          </p>
          <p className="text-[var(--qems-text-secondary)] leading-relaxed">
            {evidence.requirement?.description}
          </p>
        </section>

        {/* 2. Liên kết evidence_link */}
        <section className="bg-[var(--qems-bg-surface)] rounded-xl border border-[var(--qems-border)] p-3.5 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-[var(--qems-text-primary)] inline-flex items-center gap-1.5">
              <Link2 className="w-3.5 h-3.5 text-[var(--qems-accent)]" />
              Liên kết (evidence_link)
            </span>
            <span className="font-mono text-[11px] text-[var(--qems-text-muted)]">
              {evidence.links?.length || 0}
            </span>
          </div>

          <div className="space-y-2">
            {(evidence.links || []).map((lnk) => (
              <div
                key={lnk.id}
                className="p-2.5 rounded-lg border border-[var(--qems-border)] bg-[var(--qems-bg-subtle)] space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[11px] font-semibold text-[var(--qems-text-primary)]">
                    {lnk.requirementCode}
                  </span>
                  {lnk.isPrimary ? (
                    <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300 bg-emerald-500/15 px-1.5 py-0.5 rounded">
                      <Star className="w-2.5 h-2.5 fill-current" />
                      Liên kết chính
                    </span>
                  ) : (
                    <button
                      type="button"
                      disabled={!canEdit || settingPrimary}
                      title={
                        !canEdit
                          ? `Vai trò "${currentRole.label}" không có quyền gắn liên kết chính.`
                          : "Đặt làm liên kết chính (is_primary)"
                      }
                      onClick={() => handleSetPrimary(lnk.id)}
                      className="text-[11px] font-medium text-[var(--qems-accent)] hover:underline disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      Đặt liên kết chính
                    </button>
                  )}
                </div>
                <p className="text-[11px] text-[var(--qems-text-muted)]">{lnk.targetLabel}</p>
              </div>
            ))}
          </div>
        </section>

        {/* 3. Tiêu chuẩn tương ứng AUN-QA */}
        <section className="bg-[var(--qems-bg-surface)] rounded-xl border border-[var(--qems-border)] p-3.5 space-y-1.5">
          <span className="font-semibold text-[var(--qems-text-primary)] inline-flex items-center gap-1.5">
            <GitCompare className="w-3.5 h-3.5 text-[var(--qems-accent)]" />
            Đối sánh AUN-QA v4.0
          </span>
          <div className="flex items-center justify-between pt-1">
            <span className="font-mono font-bold text-[var(--qems-accent)]">
              {evidence.aunMapping?.code}
            </span>
            <span className="inline-flex items-center gap-1 text-[11px] text-[var(--qems-success)]">
              <CheckCircle2 className="w-3 h-3" />
              {evidence.aunMapping?.level}
            </span>
          </div>
          <p className="text-[11px] text-[var(--qems-text-secondary)] leading-relaxed">
            {evidence.aunMapping?.title}
          </p>
        </section>

        {/* 4. Nhật ký 5 thao tác gần nhất */}
        <section className="bg-[var(--qems-bg-surface)] rounded-xl border border-[var(--qems-border)] p-3.5 space-y-2.5">
          <span className="font-semibold text-[var(--qems-text-primary)] inline-flex items-center gap-1.5">
            <Clock className="w-3.5 h-3.5 text-[var(--qems-accent)]" />
            5 thao tác gần nhất
          </span>

          {loadingLogs ? (
            <SkeletonRows rows={3} compact />
          ) : logs.length === 0 ? (
            <p className="text-[11px] text-[var(--qems-text-muted)]">
              Chưa có nhật ký nào cho mã {evidence.code}.
            </p>
          ) : (
            <ul className="space-y-2">
              {logs.map((log) => (
                <li
                  key={log.id}
                  className="pl-2.5 border-l-2 border-[var(--qems-accent-border)] space-y-0.5"
                >
                  <p className="font-medium text-[var(--qems-text-primary)] leading-tight">
                    {log.actionLabel}
                  </p>
                  <p className="text-[11px] text-[var(--qems-text-muted)] flex items-center justify-between gap-2">
                    <span className="truncate">{log.actorName}</span>
                    <span className="tabular-nums shrink-0">
                      {formatShortTime(log.createdAt)}
                    </span>
                  </p>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </aside>
  );
}

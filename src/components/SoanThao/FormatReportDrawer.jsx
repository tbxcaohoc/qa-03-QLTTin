import React, { useEffect } from "react";
import { AlertCircle, AlertTriangle, FileCheck2, Info, RefreshCw, X } from "lucide-react";
import FormatScoreBadge, { computeFormatSummary } from "./FormatScoreBadge";

const SEVERITY_META = {
  error: {
    label: "Lỗi bắt buộc",
    icon: AlertCircle,
    cardClass: "border-red-500/30 bg-red-500/5",
    badgeClass: "bg-[#FEE2E2] text-[#B91C1C] border-[#FECACA]",
  },
  warning: {
    label: "Cảnh báo",
    icon: AlertTriangle,
    cardClass: "border-amber-500/30 bg-amber-500/5",
    badgeClass: "bg-[#FEF3C7] text-[#B45309] border-[#FDE68A]",
  },
  info: {
    label: "Gợi ý",
    icon: Info,
    cardClass: "border-[var(--qems-border)] bg-[var(--qems-bg-subtle)]",
    badgeClass: "bg-[var(--qems-bg-surface)] text-[var(--qems-text-secondary)] border-[var(--qems-border)]",
  },
};

export default function FormatReportDrawer({
  open,
  evidenceCode,
  version,
  activeRuleSetVersion = "ND30-2020.1",
  rechecking = false,
  onRecheck,
  onClose,
}) {
  useEffect(() => {
    if (!open) return undefined;
    const onEsc = () => onClose?.();
    window.addEventListener("qems:escape", onEsc);
    return () => window.removeEventListener("qems:escape", onEsc);
  }, [open, onClose]);

  if (!open || !version) return null;

  const summary = computeFormatSummary(version);
  const report = summary.report;
  const formatScore = report?.format_score ?? report?.format_report?.score ?? summary.score;
  const textScore = report?.text_score ?? report?.text_report?.score ?? null;
  const ruleOutdated =
    Boolean(summary.ruleSetVersion) &&
    Boolean(activeRuleSetVersion) &&
    summary.ruleSetVersion !== activeRuleSetVersion;

  return (
    <div
      className="fixed inset-0 z-40 flex justify-end bg-black/45"
      role="dialog"
      aria-modal="true"
      aria-label="Báo cáo soát thể thức NĐ 30/2020"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl bg-[var(--qems-bg-surface)] h-full shadow-2xl border-l border-[var(--qems-border)] flex flex-col"
      >
        <div className="px-5 py-4 border-b border-[var(--qems-border)] flex items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2 flex-wrap">
              <FileCheck2 className="w-4 h-4 text-[var(--qems-accent)]" />
              <h3 className="text-sm font-bold text-[var(--qems-text-primary)]">
                Báo cáo thể thức NĐ 30/2020 —{" "}
                <span className="font-mono text-[var(--qems-accent)]">{evidenceCode}</span>{" "}
                <span className="font-mono text-xs text-[var(--qems-text-muted)]">
                  v{version.versionNo}
                </span>
              </h3>
              <FormatScoreBadge version={version} />
            </div>
            <p className="text-xs text-[var(--qems-text-muted)]">
              Tệp: <span className="font-mono">{version.fileName}</span> · Bộ quy tắc:{" "}
              <strong className="font-mono text-[var(--qems-text-primary)]">
                {summary.ruleSetVersion || "Chưa áp dụng"}
              </strong>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng báo cáo thể thức"
            className="p-1.5 rounded-lg text-[var(--qems-text-muted)] hover:text-[var(--qems-text-primary)] hover:bg-[var(--qems-bg-hover)]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto qems-scroll p-5 space-y-4">
          {/* Cảnh báo quy tắc cũ nếu khác rule_set_version */}
          {ruleOutdated && (
            <div className="rounded-xl border border-[#FDE68A] bg-[#FFFBEB] dark:bg-amber-950/30 dark:border-amber-800/50 p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs text-[#92400E] dark:text-amber-300">
              <div>
                <strong>Bộ quy tắc đã cập nhật ({activeRuleSetVersion}).</strong> Phiên bản này được kiểm
                tra theo quy tắc <span className="font-mono">{summary.ruleSetVersion}</span>.
              </div>
              {onRecheck && (
                <button
                  type="button"
                  disabled={rechecking}
                  onClick={() => onRecheck(version)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white dark:bg-[var(--qems-bg-surface)] border border-[#FDE68A] text-[#B45309] dark:text-amber-300 font-semibold hover:bg-[#FEF3C7] disabled:opacity-50"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${rechecking ? "animate-spin" : ""}`} />
                  {rechecking ? "Đang kiểm tra..." : "Kiểm tra lại theo quy tắc mới"}
                </button>
              )}
            </div>
          )}

          {/* Thẻ tổng hợp điểm */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="rounded-xl border border-[var(--qems-border)] bg-[var(--qems-bg-subtle)] p-3">
              <p className="text-[11px] text-[var(--qems-text-muted)]">Điểm tổng hợp</p>
              <p className="text-lg font-bold font-mono text-[var(--qems-text-primary)] mt-0.5">
                {summary.score !== null ? `${summary.score}/100` : "—"}
              </p>
              <p className="text-[11px] text-[var(--qems-text-secondary)]">
                Loại {summary.grade || "—"}
              </p>
            </div>
            <div className="rounded-xl border border-[var(--qems-border)] bg-[var(--qems-bg-subtle)] p-3">
              <p className="text-[11px] text-[var(--qems-text-muted)]">Thể thức / Văn bản</p>
              <p className="text-sm font-bold font-mono text-[var(--qems-text-primary)] mt-1">
                {formatScore ?? "—"} / {textScore ?? "—"}
              </p>
              <p className="text-[11px] text-[var(--qems-text-secondary)]">Trọng số 70% / 30%</p>
            </div>
            <div className="rounded-xl border border-red-500/25 bg-red-500/5 p-3">
              <p className="text-[11px] text-[#B91C1C] dark:text-red-300">Lỗi (error)</p>
              <p className="text-lg font-bold font-mono text-[#DC2626] dark:text-red-400 mt-0.5">
                {summary.counts.error}
              </p>
              <p className="text-[11px] text-[var(--qems-text-muted)]">Cảnh báo: {summary.counts.warning}</p>
            </div>
            <div className="rounded-xl border border-[var(--qems-border)] bg-[var(--qems-bg-subtle)] p-3">
              <p className="text-[11px] text-[var(--qems-text-muted)]">Gợi ý (info)</p>
              <p className="text-lg font-bold font-mono text-[var(--qems-text-primary)] mt-0.5">
                {summary.counts.info}
              </p>
              <p className="text-[11px] text-[var(--qems-text-muted)]">
                Loại VB: {report?.detected_doc_type || "Tự động"}
              </p>
            </div>
          </div>

          {/* Danh sách lỗi & khuyến nghị */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-semibold text-[var(--qems-text-primary)]">
                Danh sách phát hiện ({summary.issues.length})
              </h4>
              {onRecheck && !ruleOutdated && (
                <button
                  type="button"
                  disabled={rechecking}
                  onClick={() => onRecheck(version)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium border border-[var(--qems-border)] bg-[var(--qems-bg-surface)] text-[var(--qems-text-primary)] hover:bg-[var(--qems-bg-hover)] disabled:opacity-50"
                >
                  <RefreshCw className={`w-3 h-3 ${rechecking ? "animate-spin" : ""}`} />
                  {rechecking ? "Đang soát..." : "Soát lại"}
                </button>
              )}
            </div>

            {summary.score === null ? (
              <div className="rounded-xl border border-dashed border-[var(--qems-border)] p-6 text-center text-xs text-[var(--qems-text-muted)]">
                Phiên bản này chưa có dữ liệu báo cáo soát thể thức. Hãy bấm &ldquo;Soát lại&rdquo; để chạy kiểm tra.
              </div>
            ) : summary.issues.length === 0 ? (
              <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-5 text-center text-xs text-emerald-700 dark:text-emerald-300 font-medium">
                Không phát hiện lỗi thể thức hoặc chính tả nào theo bộ quy tắc {summary.ruleSetVersion || activeRuleSetVersion}.
              </div>
            ) : (
              <ul className="space-y-2">
                {summary.issues.map((issue, idx) => {
                  const meta = SEVERITY_META[issue.severity] || SEVERITY_META.info;
                  const SevIcon = meta.icon;
                  return (
                    <li
                      key={`${issue.rule_id || "issue"}-${idx}`}
                      className={`rounded-xl border p-3 text-xs space-y-1.5 ${meta.cardClass}`}
                    >
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[11px] font-semibold ${meta.badgeClass}`}
                          >
                            <SevIcon className="w-3 h-3" />
                            {meta.label}
                          </span>
                          {issue.rule_id && (
                            <span className="font-mono text-[11px] text-[var(--qems-text-muted)]">
                              {issue.rule_id}
                            </span>
                          )}
                          {issue.location && (
                            <span className="text-[11px] font-medium text-[var(--qems-text-secondary)]">
                              · {issue.location}
                            </span>
                          )}
                        </div>
                        {issue.auto_fixable && (
                          <span className="text-[10px] font-semibold text-[var(--qems-accent)] bg-[var(--qems-accent-soft)] px-1.5 py-0.5 rounded">
                            Có thể tự sửa
                          </span>
                        )}
                      </div>
                      <p className="text-[var(--qems-text-primary)] leading-relaxed">
                        {issue.message}
                      </p>
                      {(issue.found !== undefined || issue.expected !== undefined) && (
                        <div className="flex flex-wrap gap-3 text-[11px] text-[var(--qems-text-secondary)] pt-1 border-t border-[var(--qems-border)]/60">
                          {issue.found !== undefined && (
                            <span>
                              Hiện tại: <code className="font-mono">{String(issue.found)}</code>
                            </span>
                          )}
                          {issue.expected !== undefined && (
                            <span>
                              Chuẩn NĐ 30: <code className="font-mono">{String(issue.expected)}</code>
                            </span>
                          )}
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          <div className="rounded-lg border border-[var(--qems-border)] bg-[var(--qems-bg-subtle)] px-3 py-2 text-[11px] text-[var(--qems-text-muted)]">
            Lưu ý: Kết quả kiểm tra thể thức NĐ 30/2020 chỉ mang tính hỗ trợ, không thay thế quyết định chuyên môn của người phê duyệt và không làm thay đổi phiên bản hiện hành.
          </div>
        </div>
      </div>
    </div>
  );
}

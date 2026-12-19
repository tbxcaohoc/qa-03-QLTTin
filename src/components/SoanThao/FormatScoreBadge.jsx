import React from "react";
import { ShieldAlert, ShieldCheck } from "lucide-react";

const GRADE_STYLES = {
  A: "bg-[#DCFCE7] text-[#15803D] border-[#BBF7D0] dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800/60",
  B: "bg-[#EAF1FF] text-[#1D4ED8] border-[#BFDBFE] dark:bg-blue-950/50 dark:text-blue-300 dark:border-blue-800/60",
  C: "bg-[#FEF3C7] text-[#B45309] border-[#FDE68A] dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800/60",
  D: "bg-[#FEE2E2] text-[#B91C1C] border-[#FECACA] dark:bg-red-950/50 dark:text-red-300 dark:border-red-800/60",
};

export function inferFormatGrade(score) {
  if (score === null || score === undefined || Number.isNaN(Number(score))) return null;
  const num = Number(score);
  if (num >= 90) return "A";
  if (num >= 75) return "B";
  if (num >= 60) return "C";
  return "D";
}

export function extractFormatIssues(report) {
  if (!report || typeof report !== "object") return [];
  if (Array.isArray(report.issues) && report.issues.length > 0) {
    return report.issues;
  }
  const fmtIssues = Array.isArray(report.format_report?.issues)
    ? report.format_report.issues
    : [];
  const txtIssues = Array.isArray(report.text_report?.issues)
    ? report.text_report.issues
    : [];
  return [...fmtIssues, ...txtIssues];
}

export function computeFormatSummary(versionOrReport) {
  if (!versionOrReport) {
    return {
      score: null,
      grade: null,
      counts: { error: 0, warning: 0, info: 0 },
      ruleSetVersion: null,
      issues: [],
      report: null,
    };
  }

  const report =
    versionOrReport.formatCheck ??
    versionOrReport.format_check_json ??
    (versionOrReport.counts || versionOrReport.format_report || versionOrReport.issues
      ? versionOrReport
      : null);

  const rawScore =
    versionOrReport.formatScore ??
    versionOrReport.format_score ??
    report?.total_score ??
    report?.score ??
    null;
  const score =
    rawScore !== null && rawScore !== undefined && !Number.isNaN(Number(rawScore))
      ? Number(rawScore)
      : null;

  const grade =
    versionOrReport.formatGrade ??
    versionOrReport.format_grade ??
    report?.grade ??
    inferFormatGrade(score);

  const issues = extractFormatIssues(report);

  let counts = { error: 0, warning: 0, info: 0 };
  if (report?.counts && typeof report.counts === "object") {
    counts = {
      error: Number(report.counts.error || 0),
      warning: Number(report.counts.warning || 0),
      info: Number(report.counts.info || 0),
    };
  } else if (report?.format_report?.counts || report?.text_report?.counts) {
    counts = {
      error:
        Number(report.format_report?.counts?.error || 0) +
        Number(report.text_report?.counts?.error || 0),
      warning:
        Number(report.format_report?.counts?.warning || 0) +
        Number(report.text_report?.counts?.warning || 0),
      info:
        Number(report.format_report?.counts?.info || 0) +
        Number(report.text_report?.counts?.info || 0),
    };
  } else if (issues.length > 0) {
    for (const issue of issues) {
      if (issue?.severity === "error") counts.error += 1;
      else if (issue?.severity === "warning") counts.warning += 1;
      else counts.info += 1;
    }
  }

  const ruleSetVersion =
    versionOrReport.ruleSetVersion ??
    versionOrReport.rule_set_version ??
    report?.rule_set_version ??
    null;

  return {
    score,
    grade,
    counts,
    ruleSetVersion,
    issues,
    report,
  };
}

export default function FormatScoreBadge({ version, compact = false, className = "" }) {
  const { score, grade, counts } = computeFormatSummary(version);

  if (score === null) {
    return (
      <span
        title="Chưa có kết quả soát thể thức NĐ 30/2020"
        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[11px] font-medium bg-[var(--qems-bg-subtle)] text-[var(--qems-text-muted)] border-[var(--qems-border)] ${className}`}
      >
        Chưa soát
      </span>
    );
  }

  const resolvedGrade = grade || inferFormatGrade(score) || "D";
  const styleClass = GRADE_STYLES[resolvedGrade] || GRADE_STYLES.D;
  const tooltipText = `Thể thức NĐ 30/2020: ${score}/100 (Loại ${resolvedGrade}) — Lỗi: ${counts.error}, Cảnh báo: ${counts.warning}, Gợi ý: ${counts.info}`;

  return (
    <span
      title={tooltipText}
      aria-label={tooltipText}
      className={`group relative inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border text-[11px] font-semibold tabular-nums whitespace-nowrap ${styleClass} ${className}`}
    >
      {counts.error > 0 ? (
        <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
      ) : (
        <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
      )}
      <span>
        {score}/100 · {compact ? resolvedGrade : `Loại ${resolvedGrade}`}
      </span>
      <span
        role="tooltip"
        className="pointer-events-none opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity absolute left-1/2 -translate-x-1/2 bottom-full mb-1.5 z-30 w-max max-w-[240px] rounded-lg border border-[var(--qems-border)] bg-[var(--qems-bg-surface)] px-2.5 py-1.5 text-[11px] font-normal text-[var(--qems-text-primary)] shadow-lg"
      >
        <span className="block font-semibold mb-0.5">Chi tiết soát NĐ 30/2020</span>
        <span className="block text-[var(--qems-text-secondary)]">
          Lỗi (error): <strong>{counts.error}</strong> · Cảnh báo: <strong>{counts.warning}</strong> · Gợi ý:{" "}
          <strong>{counts.info}</strong>
        </span>
      </span>
    </span>
  );
}

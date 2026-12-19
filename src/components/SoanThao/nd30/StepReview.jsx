import React, { useMemo, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Crosshair,
  EyeOff,
  Info,
  Loader2,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  Wrench,
  X,
} from "lucide-react";
import { runAutoFix, runFullReport } from "../../../api/nd30";
import { useAuthStore } from "../../../store/useAuthStore";
import { useQemsStore } from "../../../store/useQemsStore";
import A4Preview from "./A4Preview";

function getScoreStyle(score) {
  if (score >= 90) {
    return {
      stroke: "#16A34A",
      badgeCls: "bg-[#DCFCE7] text-[#15803D] border-[#BBF7D0]",
      textCls: "text-[#16A34A]",
    };
  }
  if (score >= 60) {
    return {
      stroke: "#D97706",
      badgeCls: "bg-[#FEF3C7] text-[#B45309] border-[#FDE68A]",
      textCls: "text-[#D97706]",
    };
  }
  return {
    stroke: "#DC2626",
    badgeCls: "bg-[#FEE2E2] text-[#B91C1C] border-[#FECACA]",
    textCls: "text-[#DC2626]",
  };
}

function SeverityBadge({ severity }) {
  if (severity === "error") {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[#FEE2E2] text-[#B91C1C] border border-[#FECACA]">
        <AlertCircle className="w-3 h-3" />
        Lỗi
      </span>
    );
  }
  if (severity === "warning") {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[#FEF3C7] text-[#B45309] border border-[#FDE68A]">
        <AlertTriangle className="w-3 h-3" />
        Cảnh báo
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[#DBEAFE] text-[#1D4ED8] border border-[#BFDBFE]">
      <Info className="w-3 h-3" />
      Gợi ý
    </span>
  );
}

/**
 * @param {Object} props
 * @param {Record<string, any>} props.evidence
 * @param {import("../../../api/nd30").Nd30Draft} props.draft
 * @param {import("../../../api/nd30").Nd30FullReport | null} [props.report]
 * @param {(report: import("../../../api/nd30").Nd30FullReport | null) => void} [props.onReportChange]
 * @param {(updater: any) => void} [props.onDraftChange]
 * @param {(version: any, report?: any) => void} [props.onAutoFixedVersion]
 * @param {() => void} [props.onBackCompose]
 * @param {() => void} [props.onNextResult]
 */
export default function StepReview({
  evidence,
  draft,
  report = null,
  onReportChange,
  onDraftChange,
  onAutoFixedVersion,
  onBackCompose,
  onNextResult,
}) {
  const currentRole = useAuthStore((s) => s.currentRole);
  const addToast = useQemsStore((s) => s.addToast);

  const [checking, setChecking] = useState(false);
  const [checkError, setCheckError] = useState("");
  const [activeTab, setActiveTab] = useState("format"); // "format" | "text"
  const [severityFilter, setSeverityFilter] = useState("ALL"); // "ALL" | "error" | "warning" | "info"
  const [ignoredMap, setIgnoredMap] = useState({}); // { [issueId]: reason }
  const [ignoringId, setIgnoringId] = useState("");
  const [ignoreReason, setIgnoreReason] = useState("");
  const [showIgnored, setShowIgnored] = useState(false);

  const [highlightedLocationId, setHighlightedLocationId] = useState("");
  const [highlightNonce, setHighlightNonce] = useState(0);

  const [confirmAutoFixOpen, setConfirmAutoFixOpen] = useState(false);
  const [autoFixing, setAutoFixing] = useState(false);
  const [autoFixComparison, setAutoFixComparison] = useState(null);

  const handleRunCheck = async () => {
    setChecking(true);
    setCheckError("");
    try {
      const res = await runFullReport({
        evidenceId: evidence?.id || "ev-draft",
        draft,
      });
      onReportChange?.(res);
    } catch (err) {
      setCheckError(err?.message || "Không thể thực hiện soát lỗi lúc này.");
    } finally {
      setChecking(false);
    }
  };

  const handleLocate = (locationId) => {
    if (!locationId) return;
    setHighlightedLocationId(locationId);
    setHighlightNonce((n) => n + 1);
  };

  const handleConfirmIgnore = (issueId) => {
    const cleanReason = ignoreReason.trim() || "Đã kiểm tra phù hợp thực tế";
    setIgnoredMap((prev) => ({ ...prev, [issueId]: cleanReason }));
    setIgnoringId("");
    setIgnoreReason("");
  };

  const allIssues = report?.issues || [];
  const activeIssues = useMemo(
    () => allIssues.filter((iss) => !ignoredMap[iss.id]),
    [allIssues, ignoredMap]
  );
  const ignoredIssues = useMemo(
    () => allIssues.filter((iss) => Boolean(ignoredMap[iss.id])),
    [allIssues, ignoredMap]
  );

  const tabIssues = useMemo(() => {
    const base = showIgnored ? allIssues : activeIssues;
    return base.filter((iss) => {
      const cat = iss.category || (String(iss.rule_id || "").includes(".TEXT.") ? "text" : "format");
      if (cat !== activeTab) return false;
      if (severityFilter !== "ALL" && iss.severity !== severityFilter) return false;
      return true;
    });
  }, [showIgnored, allIssues, activeIssues, activeTab, severityFilter]);

  const formatCount = useMemo(
    () =>
      activeIssues.filter(
        (i) => (i.category || (String(i.rule_id).includes(".TEXT.") ? "text" : "format")) === "format"
      ).length,
    [activeIssues]
  );
  const textCount = useMemo(
    () =>
      activeIssues.filter(
        (i) => (i.category || (String(i.rule_id).includes(".TEXT.") ? "text" : "format")) === "text"
      ).length,
    [activeIssues]
  );

  const autoFixableCount = useMemo(
    () => activeIssues.filter((i) => i.auto_fixable).length,
    [activeIssues]
  );

  const handleConfirmAutoFix = async () => {
    if (autoFixing) return;
    setAutoFixing(true);
    try {
      const res = await runAutoFix({
        evidenceId: evidence?.id || "ev-draft",
        draft,
        issues: activeIssues,
        actorName: currentRole?.userName || "Chuyên viên ĐBCL",
      });
      setConfirmAutoFixOpen(false);
      if (res.newDraft) onDraftChange?.(res.newDraft);
      if (res.after_report) onReportChange?.(res.after_report);
      if (res.version) onAutoFixedVersion?.(res.version, res.after_report);
      setAutoFixComparison({
        beforeScore: res.before_report?.score ?? report?.score ?? 0,
        afterScore: res.after_report?.score ?? 0,
        beforeGrade: res.before_report?.grade ?? report?.grade ?? "B",
        afterGrade: res.after_report?.grade ?? "A",
        fixedIds: res.fixed_ids || [],
      });
      addToast({
        type: "success",
        title: "Đã tự sửa các lỗi an toàn",
        message: "Hệ thống đã tạo phiên bản mới mà không làm thay đổi nội dung câu chữ.",
      });
    } catch (err) {
      addToast({
        type: "error",
        title: "Tự sửa thất bại",
        message: err?.message || "Không thể tự sửa văn bản.",
      });
    } finally {
      setAutoFixing(false);
    }
  };

  const score = report?.score ?? report?.total_score ?? 0;
  const grade = report?.grade || (score >= 90 ? "A" : score >= 75 ? "B" : score >= 60 ? "C" : "D");
  const scoreStyle = getScoreStyle(score);
  const radius = 34;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference - (Math.max(0, Math.min(100, score)) / 100) * circumference;

  return (
    <div className="space-y-4">
      {/* Thanh hành động Bước 3 */}
      <div className="rounded-xl border border-[var(--qems-border)] bg-[var(--qems-bg-subtle)] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={checking}
            onClick={handleRunCheck}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-[var(--qems-accent)] rounded-lg hover:bg-[var(--qems-accent-hover)] disabled:opacity-60"
          >
            {checking ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Sparkles className="w-3.5 h-3.5" />
            )}
            {checking ? "Đang soát lỗi..." : "Soát lỗi"}
          </button>

          <button
            type="button"
            disabled={autoFixableCount === 0 || checking || autoFixing}
            onClick={() => setConfirmAutoFixOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[var(--qems-text-primary)] bg-[var(--qems-bg-surface)] border border-[var(--qems-border)] rounded-lg hover:bg-[var(--qems-bg-hover)] disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <Wrench className="w-3.5 h-3.5 text-[var(--qems-accent)]" />
            Tự sửa các lỗi an toàn ({autoFixableCount})
          </button>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onBackCompose}
            className="px-3 py-1.5 text-xs font-medium text-[var(--qems-text-secondary)] bg-[var(--qems-bg-surface)] border border-[var(--qems-border)] rounded-lg hover:bg-[var(--qems-bg-hover)]"
          >
            Quay lại soạn nội dung
          </button>
          <button
            type="button"
            onClick={onNextResult}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[var(--qems-accent)] rounded-lg hover:bg-[var(--qems-accent-hover)]"
          >
            Kết quả
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {checking && (
        <div className="rounded-xl border border-[var(--qems-accent-border)] bg-[var(--qems-accent-soft)] px-4 py-2.5 flex items-center gap-2 text-xs font-semibold text-[var(--qems-accent)]">
          <Loader2 className="w-4 h-4 animate-spin" />
          <span>Đang soát lỗi thể thức NĐ 30/2020 &amp; chính tả văn bản trên máy chủ nội bộ...</span>
        </div>
      )}

      {checkError && (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700 flex items-center gap-2"
        >
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{checkError}</span>
        </div>
      )}

      {/* So sánh điểm trước / sau tự sửa */}
      {autoFixComparison && (
        <div
          data-testid="autofix-comparison"
          className="rounded-xl border border-[#BBF7D0] bg-[#F0FDF4] px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs text-[#15803D]"
        >
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>
              <strong>So sánh sau tự sửa:</strong> Điểm trước{" "}
              <strong className="font-mono">
                {autoFixComparison.beforeScore} (Loại {autoFixComparison.beforeGrade})
              </strong>{" "}
              → Điểm sau{" "}
              <strong className="font-mono">
                {autoFixComparison.afterScore} (Loại {autoFixComparison.afterGrade})
              </strong>
            </span>
          </div>
          {autoFixComparison.fixedIds.length > 0 && (
            <span className="font-mono text-[11px]">
              Đã xử lý: {autoFixComparison.fixedIds.join(", ")}
            </span>
          )}
        </div>
      )}

      {/* Bố cục chính: Kết quả soát lỗi (trái) + Xem trước để Đến vị trí (phải) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
        <div className="xl:col-span-7 space-y-4">
          {!report ? (
            <div className="rounded-xl border border-dashed border-[var(--qems-border-strong)] bg-[var(--qems-bg-subtle)] p-8 text-center space-y-2">
              <ShieldAlert className="w-8 h-8 text-[var(--qems-accent)] mx-auto" />
              <p className="text-sm font-semibold text-[var(--qems-text-primary)]">
                Chưa có kết quả soát lỗi cho bản nháp hiện tại
              </p>
              <p className="text-xs text-[var(--qems-text-muted)]">
                Nhấn nút <strong>Soát lỗi</strong> để kiểm tra thể thức NĐ 30/2020 và lỗi câu chữ.
              </p>
            </div>
          ) : (
            <>
              {/* Đồng hồ điểm + 3 thẻ tóm tắt */}
              <div className="rounded-xl border border-[var(--qems-border)] bg-[var(--qems-bg-surface)] p-4 flex flex-wrap items-center gap-5">
                <div className="flex items-center gap-3.5" data-testid="nd30-score-gauge">
                  <div className="relative w-20 h-20 flex items-center justify-center">
                    <svg className="w-20 h-20 -rotate-90" viewBox="0 0 80 80">
                      <circle
                        cx="40"
                        cy="40"
                        r={radius}
                        fill="none"
                        stroke="var(--qems-border)"
                        strokeWidth="7"
                      />
                      <circle
                        cx="40"
                        cy="40"
                        r={radius}
                        fill="none"
                        stroke={scoreStyle.stroke}
                        strokeWidth="7"
                        strokeLinecap="round"
                        strokeDasharray={circumference}
                        strokeDashoffset={dashOffset}
                      />
                    </svg>
                    <span
                      className={`absolute text-base font-bold font-mono tabular-nums ${scoreStyle.textCls}`}
                    >
                      {score}
                    </span>
                  </div>
                  <div>
                    <p className="text-xs text-[var(--qems-text-muted)]">Điểm NĐ 30/2020</p>
                    <div className="flex items-center gap-2 mt-1">
                      <span
                        className={`px-2 py-0.5 rounded-full text-xs font-bold border ${scoreStyle.badgeCls}`}
                      >
                        Loại {grade}
                      </span>
                      <span className="text-[11px] font-mono text-[var(--qems-text-muted)]">
                        {report.rule_set_version || "ND30-2020.1"}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex-1 grid grid-cols-3 gap-2.5 min-w-[240px]">
                  <div className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] p-2.5 text-center">
                    <p className="text-[11px] text-[#991B1B] font-medium">Lỗi</p>
                    <p className="text-lg font-bold font-mono text-[#DC2626] tabular-nums">
                      {report.counts?.error ?? 0}
                    </p>
                  </div>
                  <div className="rounded-lg border border-[#FDE68A] bg-[#FFFBEB] p-2.5 text-center">
                    <p className="text-[11px] text-[#92400E] font-medium">Cảnh báo</p>
                    <p className="text-lg font-bold font-mono text-[#D97706] tabular-nums">
                      {report.counts?.warning ?? 0}
                    </p>
                  </div>
                  <div className="rounded-lg border border-[#BFDBFE] bg-[#EFF6FF] p-2.5 text-center">
                    <p className="text-[11px] text-[#1E40AF] font-medium">Gợi ý</p>
                    <p className="text-lg font-bold font-mono text-[#2563EB] tabular-nums">
                      {report.counts?.info ?? 0}
                    </p>
                  </div>
                </div>
              </div>

              {/* Hai tab Thể thức / Văn bản + Bộ lọc mức độ */}
              <div className="rounded-xl border border-[var(--qems-border)] bg-[var(--qems-bg-surface)] overflow-hidden">
                <div className="px-3.5 pt-2.5 border-b border-[var(--qems-border)] flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1" role="tablist">
                    <button
                      type="button"
                      role="tab"
                      aria-selected={activeTab === "format"}
                      onClick={() => setActiveTab("format")}
                      className={`px-3 py-2 text-xs font-semibold border-b-2 transition-colors ${
                        activeTab === "format"
                          ? "border-[var(--qems-accent)] text-[var(--qems-accent)]"
                          : "border-transparent text-[var(--qems-text-muted)] hover:text-[var(--qems-text-primary)]"
                      }`}
                    >
                      Thể thức ({formatCount})
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={activeTab === "text"}
                      onClick={() => setActiveTab("text")}
                      className={`px-3 py-2 text-xs font-semibold border-b-2 transition-colors ${
                        activeTab === "text"
                          ? "border-[var(--qems-accent)] text-[var(--qems-accent)]"
                          : "border-transparent text-[var(--qems-text-muted)] hover:text-[var(--qems-text-primary)]"
                      }`}
                    >
                      Văn bản ({textCount})
                    </button>
                  </div>

                  <div className="flex items-center gap-1.5 pb-2">
                    <select
                      aria-label="Lọc mức độ lỗi"
                      value={severityFilter}
                      onChange={(e) => setSeverityFilter(e.target.value)}
                      className="h-7 px-2 text-xs bg-[var(--qems-bg-subtle)] text-[var(--qems-text-primary)] border border-[var(--qems-border)] rounded-md"
                    >
                      <option value="ALL">Tất cả mức độ</option>
                      <option value="error">Lỗi</option>
                      <option value="warning">Cảnh báo</option>
                      <option value="info">Gợi ý</option>
                    </select>

                    {ignoredIssues.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setShowIgnored((v) => !v)}
                        className="px-2 h-7 text-[11px] rounded-md border border-[var(--qems-border)] bg-[var(--qems-bg-subtle)] text-[var(--qems-text-muted)] hover:text-[var(--qems-text-primary)]"
                      >
                        {showIgnored ? "Ẩn mục đã bỏ qua" : `Đã bỏ qua (${ignoredIssues.length})`}
                      </button>
                    )}
                  </div>
                </div>

                <div className="divide-y divide-[var(--qems-border)] max-h-[480px] overflow-y-auto qems-scroll">
                  {tabIssues.length === 0 ? (
                    <div className="p-6 text-center text-xs text-[var(--qems-text-muted)]">
                      Không có lỗi hoặc cảnh báo nào ở mục này.
                    </div>
                  ) : (
                    tabIssues.map((issue) => {
                      const isIgnored = Boolean(ignoredMap[issue.id]);
                      const isIgnoringThis = ignoringId === issue.id;
                      return (
                        <div
                          key={issue.id}
                          className={`p-3.5 space-y-2 ${isIgnored ? "opacity-60 bg-[var(--qems-bg-subtle)]" : ""}`}
                        >
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <div className="space-y-1">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="font-mono text-[11px] font-bold px-1.5 py-0.5 rounded bg-[var(--qems-bg-subtle)] border border-[var(--qems-border)] text-[var(--qems-text-primary)]">
                                  {issue.rule_id}
                                </span>
                                <SeverityBadge severity={issue.severity} />
                                <span className="text-[11px] text-[var(--qems-text-muted)]">
                                  {issue.location}
                                </span>
                                {issue.auto_fixable && (
                                  <span className="px-1.5 py-0.5 rounded text-[10px] font-medium bg-emerald-50 text-emerald-700 border border-emerald-200">
                                    Tự sửa an toàn
                                  </span>
                                )}
                              </div>
                              <p className="text-xs font-semibold text-[var(--qems-text-primary)]">
                                {issue.title}
                              </p>
                              <p className="text-xs text-[var(--qems-text-secondary)]">
                                {issue.message_vi}
                              </p>
                            </div>

                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => handleLocate(issue.targetLocationId)}
                                disabled={!issue.targetLocationId}
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-[var(--qems-accent)] bg-[var(--qems-accent-soft)] rounded-md hover:opacity-90 disabled:opacity-40"
                              >
                                <Crosshair className="w-3 h-3" />
                                Đến vị trí
                              </button>

                              {isIgnored ? (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setIgnoredMap((prev) => {
                                      const next = { ...prev };
                                      delete next[issue.id];
                                      return next;
                                    })
                                  }
                                  className="inline-flex items-center gap-1 px-2 py-1 text-[11px] text-[var(--qems-text-muted)] border border-[var(--qems-border)] rounded-md hover:bg-[var(--qems-bg-hover)]"
                                >
                                  <RotateCcw className="w-3 h-3" />
                                  Khôi phục
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setIgnoringId(issue.id);
                                    setIgnoreReason("");
                                  }}
                                  className="inline-flex items-center gap-1 px-2 py-1 text-[11px] text-[var(--qems-text-muted)] border border-[var(--qems-border)] rounded-md hover:bg-[var(--qems-bg-hover)]"
                                >
                                  <EyeOff className="w-3 h-3" />
                                  Bỏ qua
                                </button>
                              )}
                            </div>
                          </div>

                          {(issue.found || issue.expected) && (
                            <div className="rounded-lg bg-[var(--qems-bg-subtle)] border border-[var(--qems-border)] px-3 py-1.5 text-[11px] flex flex-wrap items-center gap-2">
                              <span className="text-[var(--qems-text-muted)]">Tìm thấy:</span>
                              <code className="font-mono text-[#DC2626]">{issue.found}</code>
                              <span className="text-[var(--qems-text-muted)]">→ Yêu cầu:</span>
                              <code className="font-mono text-[#16A34A]">{issue.expected}</code>
                            </div>
                          )}

                          {isIgnored && (
                            <p className="text-[11px] text-[var(--qems-text-muted)] italic">
                              Đã bỏ qua trong phiên: {ignoredMap[issue.id]}
                            </p>
                          )}

                          {isIgnoringThis && (
                            <div className="flex items-center gap-2 pt-1">
                              <input
                                type="text"
                                value={ignoreReason}
                                onChange={(e) => setIgnoreReason(e.target.value)}
                                placeholder="Nhập lý do bỏ qua trong phiên..."
                                className="flex-1 h-8 px-2.5 text-xs bg-[var(--qems-bg-surface)] border border-[var(--qems-border)] rounded-lg"
                              />
                              <button
                                type="button"
                                onClick={() => handleConfirmIgnore(issue.id)}
                                className="px-2.5 h-8 text-xs font-semibold text-white bg-[var(--qems-accent)] rounded-lg"
                              >
                                Xác nhận
                              </button>
                              <button
                                type="button"
                                onClick={() => setIgnoringId("")}
                                className="px-2 h-8 text-xs text-[var(--qems-text-muted)]"
                              >
                                Hủy
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            </>
          )}
        </div>

        {/* Cột phải: Xem trước A4 để Đến vị trí cuộn tới */}
        <div className="xl:col-span-5 xl:sticky xl:top-2">
          <A4Preview
            draft={draft}
            highlightedLocationId={highlightedLocationId}
            highlightNonce={highlightNonce}
          />
        </div>
      </div>

      {/* Hộp thoại xác nhận Tự sửa an toàn */}
      {confirmAutoFixOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="nd30-autofix-title"
          onClick={() => !autoFixing && setConfirmAutoFixOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-xl border border-[var(--qems-border)] bg-[var(--qems-bg-surface)] shadow-xl overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-[var(--qems-border)] flex items-start justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <span className="w-8 h-8 rounded-lg bg-[var(--qems-accent-soft)] text-[var(--qems-accent)] flex items-center justify-center shrink-0">
                  <Wrench className="w-4 h-4" />
                </span>
                <div>
                  <h3
                    id="nd30-autofix-title"
                    className="text-sm font-bold text-[var(--qems-text-primary)]"
                  >
                    Xác nhận tự sửa {autoFixableCount} lỗi an toàn?
                  </h3>
                  <p className="text-xs text-[var(--qems-text-muted)] mt-1 leading-relaxed">
                    Thao tác này sẽ <strong>tạo phiên bản mới</strong> (không ghi đè phiên bản cũ) và{" "}
                    <strong>không đổi nội dung chữ</strong> — chỉ chuẩn hóa khoảng trắng, chữ số 0 đứng trước và Unicode NFC.
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={autoFixing}
                onClick={() => setConfirmAutoFixOpen(false)}
                aria-label="Đóng xác nhận"
                className="p-1 text-[var(--qems-text-muted)] hover:text-[var(--qems-text-primary)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="px-5 py-3 bg-[var(--qems-bg-subtle)] flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={autoFixing}
                onClick={() => setConfirmAutoFixOpen(false)}
                className="px-3.5 py-1.5 text-xs font-medium text-[var(--qems-text-secondary)] bg-[var(--qems-bg-surface)] border border-[var(--qems-border)] rounded-lg"
              >
                Hủy bỏ
              </button>
              <button
                type="button"
                disabled={autoFixing}
                onClick={handleConfirmAutoFix}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-[var(--qems-accent)] rounded-lg hover:bg-[var(--qems-accent-hover)] disabled:opacity-60"
              >
                {autoFixing && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                Xác nhận tự sửa
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

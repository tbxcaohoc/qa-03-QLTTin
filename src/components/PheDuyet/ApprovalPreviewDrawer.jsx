import React, { useEffect, useState } from "react";
import {
  CheckCircle2,
  Clock,
  Download,
  FileText,
  History,
  User,
  X,
  XCircle,
} from "lucide-react";
import { recordDownloadAudit } from "../../api/evidenceService";
import { useAuthStore } from "../../store/useAuthStore";
import { useQemsStore } from "../../store/useQemsStore";
import { buildExportBlob } from "../../utils/documentExport";
import { triggerBlobDownload } from "../common/PreviewDrawer";
import StatusBadge from "../common/StatusBadge";
import FormatScoreBadge, { computeFormatSummary } from "../SoanThao/FormatScoreBadge";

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

export default function ApprovalPreviewDrawer({
  open,
  evidence,
  onClose,
  onApprove,
  onReject,
}) {
  const currentRole = useAuthStore((s) => s.currentRole);
  const can = useAuthStore((s) => s.can);
  const addToast = useQemsStore((s) => s.addToast);
  const bumpDataVersion = useQemsStore((s) => s.bumpDataVersion);

  const [drawerTab, setDrawerTab] = useState("pdf"); // "pdf" | "history"

  useEffect(() => {
    if (!open) return undefined;
    const onEsc = () => onClose?.();
    window.addEventListener("qems:escape", onEsc);
    return () => window.removeEventListener("qems:escape", onEsc);
  }, [open, onClose]);

  useEffect(() => {
    if (open) setDrawerTab("pdf");
  }, [open, evidence?.id]);

  if (!open || !evidence) return null;

  const latestVer = evidence.versions?.[0] || null;
  const formatSummary = computeFormatSummary(latestVer);
  const canApproveRole = can("approve");
  const canRejectRole = can("reject");
  const isSubmitted = evidence.status === "SUBMITTED";

  const approveDisabledReason = !canApproveRole
    ? `Vai trò "${currentRole.label}" không có quyền phê duyệt hồ sơ.`
    : !isSubmitted
    ? "Chỉ phê duyệt được hồ sơ ở trạng thái Chờ duyệt."
    : "";

  const rejectDisabledReason = !canRejectRole
    ? `Vai trò "${currentRole.label}" không có quyền trả lại hồ sơ.`
    : !isSubmitted
    ? "Chỉ trả lại được hồ sơ ở trạng thái Chờ duyệt."
    : "";

  const handleDownloadPdf = async () => {
    if (!latestVer) return;
    const fileName = `${evidence.code}_v${latestVer.versionNo}.pdf`;
    try {
      const blob = await buildExportBlob({
        format: "pdf",
        draft: latestVer.nd30Draft || null,
        contentText: latestVer.contentPreview,
        title: evidence.title,
        evidenceCode: evidence.code,
        versionNo: latestVer.versionNo,
        languageCode: latestVer.languageCode || "vi",
        sha256: latestVer.sha256,
      });
      triggerBlobDownload(fileName, blob);
      await recordDownloadAudit({
        evidenceCode: evidence.code,
        versionNo: latestVer.versionNo,
        format: "pdf",
        actorName: currentRole.userName,
      });
      bumpDataVersion();
      addToast({
        type: "success",
        title: "Đã tải PDF và ghi nhật ký",
        message: `Tệp ${fileName} đã sẵn sàng.`,
      });
    } catch (err) {
      addToast({
        type: "error",
        title: "Tải PDF thất bại",
        message: err?.message || "Không thể tạo tệp PDF.",
      });
    }
  };

  return (
    <div
      className="fixed inset-0 z-40 flex justify-end bg-black/45"
      role="dialog"
      aria-modal="true"
      aria-label="Xem trước PDF và lịch sử duyệt"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl bg-[var(--qems-bg-surface)] h-full shadow-2xl border-l border-[var(--qems-border)] flex flex-col"
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-[var(--qems-border)] flex items-start justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-mono text-sm font-bold text-[var(--qems-accent)]">
                {evidence.code}
              </span>
              {latestVer && (
                <span className="font-mono text-xs px-2 py-0.5 rounded bg-[var(--qems-bg-subtle)] border border-[var(--qems-border)] text-[var(--qems-text-secondary)]">
                  v{latestVer.versionNo} · {(latestVer.languageCode || "vi").toUpperCase()}
                </span>
              )}
              <StatusBadge status={evidence.status} />
              {latestVer && <FormatScoreBadge version={latestVer} />}
            </div>
            <p className="text-sm font-semibold text-[var(--qems-text-primary)] leading-snug">
              {evidence.title}
            </p>
            <p className="text-xs text-[var(--qems-text-muted)]">
              Phụ trách: <strong className="text-[var(--qems-text-secondary)]">{evidence.assigneeName}</strong> ·
              Ngày gửi: <span className="tabular-nums">{formatDateTime(evidence.submittedAt)}</span>
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng ngăn xem trước"
            className="p-1.5 rounded-lg text-[var(--qems-text-muted)] hover:text-[var(--qems-text-primary)] hover:bg-[var(--qems-bg-hover)]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Sub-tabs trong Drawer */}
        <div className="px-5 border-b border-[var(--qems-border)] flex items-center gap-1 bg-[var(--qems-bg-surface)]">
          <button
            type="button"
            onClick={() => setDrawerTab("pdf")}
            className={`inline-flex items-center gap-1.5 px-3 py-2.5 text-xs font-semibold border-b-2 transition-colors ${
              drawerTab === "pdf"
                ? "border-[var(--qems-accent)] text-[var(--qems-accent)]"
                : "border-transparent text-[var(--qems-text-muted)] hover:text-[var(--qems-text-primary)]"
            }`}
          >
            <FileText className="w-3.5 h-3.5" />
            Xem trước PDF
          </button>
          <button
            type="button"
            onClick={() => setDrawerTab("history")}
            className={`inline-flex items-center gap-1.5 px-3 py-2.5 text-xs font-semibold border-b-2 transition-colors ${
              drawerTab === "history"
                ? "border-[var(--qems-accent)] text-[var(--qems-accent)]"
                : "border-transparent text-[var(--qems-text-muted)] hover:text-[var(--qems-text-primary)]"
            }`}
          >
            <History className="w-3.5 h-3.5" />
            Lịch sử duyệt ({evidence.approvalHistory?.length || 0})
          </button>
        </div>

        {/* Nội dung cuộn */}
        <div className="flex-1 overflow-y-auto qems-scroll p-5 bg-[var(--qems-bg-subtle)]">
          {drawerTab === "pdf" ? (
            latestVer ? (
              <div className="space-y-4">
                {/* Thẻ báo cáo thể thức NĐ 30/2020 cho người duyệt tham khảo */}
                <div className="rounded-xl border border-[var(--qems-border)] bg-[var(--qems-bg-surface)] p-4 space-y-2.5">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-xs font-semibold text-[var(--qems-text-primary)]">
                        Kết quả kiểm tra thể thức NĐ 30/2020
                      </span>
                      <FormatScoreBadge version={latestVer} />
                    </div>
                    <span className="text-[11px] font-mono text-[var(--qems-text-muted)]">
                      Bộ quy tắc: {formatSummary.ruleSetVersion || "Chưa kiểm tra"}
                    </span>
                  </div>

                  {formatSummary.score !== null ? (
                    <>
                      <div className="flex items-center gap-4 text-[11px] text-[var(--qems-text-secondary)]">
                        <span>
                          Lỗi (error): <strong className="text-[#DC2626]">{formatSummary.counts.error}</strong>
                        </span>
                        <span>
                          Cảnh báo: <strong className="text-[#B45309]">{formatSummary.counts.warning}</strong>
                        </span>
                        <span>
                          Gợi ý: <strong>{formatSummary.counts.info}</strong>
                        </span>
                      </div>
                      {formatSummary.issues.length > 0 && (
                        <ul className="space-y-1.5 max-h-40 overflow-y-auto qems-scroll pt-1 border-t border-[var(--qems-border)]">
                          {formatSummary.issues.map((issue, idx) => (
                            <li
                              key={`${issue.rule_id || "ap-issue"}-${idx}`}
                              className="text-xs text-[var(--qems-text-secondary)] flex items-start gap-2"
                            >
                              <span
                                className={`shrink-0 px-1.5 py-0.5 rounded text-[10px] font-semibold uppercase ${
                                  issue.severity === "error"
                                    ? "bg-[#FEE2E2] text-[#B91C1C]"
                                    : issue.severity === "warning"
                                    ? "bg-[#FEF3C7] text-[#B45309]"
                                    : "bg-[var(--qems-bg-subtle)] text-[var(--qems-text-muted)]"
                                }`}
                              >
                                {issue.severity || "info"}
                              </span>
                              <span>
                                {issue.rule_id ? (
                                  <strong className="font-mono text-[11px] mr-1">[{issue.rule_id}]</strong>
                                ) : null}
                                {issue.message}
                              </span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </>
                  ) : (
                    <p className="text-xs text-[var(--qems-text-muted)]">
                      Phiên bản chưa có dữ liệu báo cáo thể thức tự động.
                    </p>
                  )}

                  <p className="text-[11px] text-[var(--qems-text-muted)] italic pt-1 border-t border-[var(--qems-border)]">
                    Kết quả kiểm tra thể thức chỉ hỗ trợ tham khảo, không thay thế quyết định phê duyệt.
                  </p>
                </div>

                <div className="bg-[var(--qems-bg-surface)] border border-[var(--qems-border)] rounded-xl shadow-xs p-7 min-h-[340px] space-y-4">
                  <div className="flex items-center justify-between pb-3 border-b border-[var(--qems-border)] text-xs text-[var(--qems-text-muted)]">
                    <span className="font-mono">{latestVer.fileName}</span>
                    <button
                      type="button"
                      onClick={handleDownloadPdf}
                      className="inline-flex items-center gap-1 text-[var(--qems-accent)] font-medium hover:underline"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Tải PDF
                    </button>
                  </div>
                  <div className="whitespace-pre-wrap text-sm leading-7 text-[var(--qems-text-primary)]">
                    {latestVer.contentPreview || evidence.title}
                  </div>
                  <div className="pt-4 border-t border-dashed border-[var(--qems-border)] text-[11px] font-mono text-[var(--qems-text-muted)]">
                    SHA-256: {latestVer.sha256}
                  </div>
                </div>
              </div>
            ) : (
              <div className="bg-[var(--qems-bg-surface)] border border-[var(--qems-border)] rounded-xl p-8 text-center text-xs text-[var(--qems-text-muted)]">
                Minh chứng này chưa có tệp phiên bản nào để xem trước.
              </div>
            )
          ) : (
            <ol className="relative border-l-2 border-[var(--qems-accent-border)] ml-3 pl-5 space-y-3.5">
              {(evidence.approvalHistory || []).length === 0 ? (
                <li className="text-xs text-[var(--qems-text-muted)]">Chưa có sự kiện phê duyệt nào.</li>
              ) : (
                evidence.approvalHistory.map((item) => (
                  <li key={item.id} className="relative">
                    <span
                      className={`absolute -left-[27px] top-2.5 w-3 h-3 rounded-full border-2 border-[var(--qems-bg-surface)] ${
                        item.action === "APPROVE"
                          ? "bg-[var(--qems-success)]"
                          : item.action === "REJECT"
                          ? "bg-[var(--qems-danger)]"
                          : "bg-[var(--qems-accent)]"
                      }`}
                    />
                    <div className="bg-[var(--qems-bg-surface)] border border-[var(--qems-border)] rounded-xl p-3.5 text-xs space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-[var(--qems-text-primary)]">
                          {item.actionLabel}{" "}
                          <span className="font-mono text-[var(--qems-accent)]">v{item.versionNo}</span>
                        </span>
                        <span className="text-[11px] text-[var(--qems-text-muted)] inline-flex items-center gap-1 tabular-nums">
                          <Clock className="w-3 h-3" />
                          {formatDateTime(item.createdAt)}
                        </span>
                      </div>
                      <p className="text-[var(--qems-text-secondary)] inline-flex items-center gap-1">
                        <User className="w-3 h-3 text-[var(--qems-text-faint)]" />
                        {item.actorName}
                      </p>
                      {item.note && (
                        <p className="text-[var(--qems-text-secondary)] pt-1 border-t border-[var(--qems-border)]">
                          {item.note}
                        </p>
                      )}
                    </div>
                  </li>
                ))
              )}
            </ol>
          )}
        </div>

        {/* Footer hành động */}
        <div className="px-5 py-3.5 bg-[var(--qems-bg-surface)] border-t border-[var(--qems-border)] flex items-center justify-between gap-3">
          <span className="text-xs text-[var(--qems-text-muted)]">
            Nhấn <kbd className="font-mono px-1.5 py-0.5 rounded bg-[var(--qems-bg-subtle)] border border-[var(--qems-border)]">Esc</kbd> để đóng
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={Boolean(rejectDisabledReason)}
              title={rejectDisabledReason || "Trả lại hồ sơ kèm lý do"}
              onClick={() => onReject?.(evidence)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[var(--qems-danger)] bg-[var(--qems-bg-surface)] border border-red-500/35 rounded-lg hover:bg-red-500/10 disabled:opacity-45 disabled:cursor-not-allowed"
            >
              <XCircle className="w-3.5 h-3.5" />
              Trả lại
            </button>
            <button
              type="button"
              disabled={Boolean(approveDisabledReason)}
              title={approveDisabledReason || "Phê duyệt hồ sơ làm bản hiện hành"}
              onClick={() => onApprove?.(evidence)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[var(--qems-success)] rounded-lg hover:opacity-90 disabled:bg-[var(--qems-border)] disabled:text-[var(--qems-text-muted)] disabled:cursor-not-allowed"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              Duyệt
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

import React, { useState } from "react";
import {
  AlertTriangle,
  BookmarkPlus,
  CheckCircle2,
  Download,
  Edit3,
  Eye,
  FileCode2,
  Loader2,
  Send,
} from "lucide-react";
import {
  draftToPlainText,
  evaluateDraftReportLocally,
  generateNd30Document,
  getDocTypeMeta,
} from "../../../api/nd30";
import { registerNd30VersionMock } from "../../../api/evidenceService";
import { useAuthStore } from "../../../store/useAuthStore";
import { useQemsStore } from "../../../store/useQemsStore";

const SCORE_WARN_THRESHOLD = 75;

export default function StepResult({
  evidence,
  draft,
  report,
  resultVersion,
  onResultReady,
  onCreated,
  onDownload,
  onPreview,
  onOpenEditor,
  onSubmitForApproval,
  onBackReview,
}) {
  const currentRole = useAuthStore((s) => s.currentRole);
  const can = useAuthStore((s) => s.can);
  const addToast = useQemsStore((s) => s.addToast);

  const [stage, setStage] = useState(""); // "" | "DOCX" | "PDF" | "REPORT"
  const [genError, setGenError] = useState("");
  const [savingVersion, setSavingVersion] = useState(false);

  const effectiveReport = report || evaluateDraftReportLocally(draft);
  const score = effectiveReport.score ?? effectiveReport.total_score ?? 0;
  const grade = effectiveReport.grade || "B";
  const errorCount = effectiveReport.counts?.error ?? 0;
  const showSubmitWarning = score < SCORE_WARN_THRESHOLD || errorCount > 0;

  const missingPrimaryLink =
    Boolean(evidence?.requirement?.isMandatory) && !evidence?.hasPrimaryLink;
  const canGenerate = can("generate");
  const canSubmitRole = can("submit");

  let submitDisabledReason = "";
  if (!canSubmitRole) {
    submitDisabledReason = `Vai trò "${currentRole?.label}" không có quyền gửi phê duyệt.`;
  } else if (missingPrimaryLink) {
    submitDisabledReason =
      "Yêu cầu bắt buộc chưa có liên kết chính (is_primary). Hãy gắn liên kết chính trước khi gửi duyệt.";
  } else if (!resultVersion) {
    submitDisabledReason = "Hãy dựng hoặc lưu thành phiên bản trước khi gửi duyệt.";
  } else if (resultVersion.status !== "DRAFT") {
    submitDisabledReason = "Chỉ gửi duyệt được phiên bản đang ở trạng thái Đang soạn.";
  }

  const handleGenerate = async () => {
    if (!canGenerate || stage) return;
    setGenError("");
    setStage("DOCX");
    try {
      const res = await generateNd30Document({
        evidenceId: evidence.id,
        requirementId: evidence.requirementId || evidence.requirement?.id || evidence.id,
        draft,
        actorName: currentRole?.userName || "Chuyên viên ĐBCL",
        onStage: (s) => setStage(s),
      });
      onResultReady?.(res.version, res.fullReport);
      onCreated?.();
      addToast({
        type: "success",
        title: "Đã dựng Word + PDF thành công",
        message: `Đã tạo phiên bản v${res.version.versionNo} (${res.version.fileName}).`,
      });
    } catch (err) {
      setGenError(err?.message || "Không thể dựng DOCX/PDF trên máy chủ.");
    } finally {
      setStage("");
    }
  };

  const handleSaveAsVersion = async () => {
    if (!canGenerate || savingVersion) return;
    setSavingVersion(true);
    try {
      const meta = getDocTypeMeta(draft.docType);
      const saved = registerNd30VersionMock({
        evidenceId: evidence.id,
        source: "TEMPLATE",
        changeNote: `Lưu phiên bản ${meta.name} (Điểm NĐ 30: ${score}/100)`,
        contentPreview: draftToPlainText(draft),
        actorName: currentRole?.userName || "Chuyên viên ĐBCL",
        formatScore: score,
        nd30Draft: draft,
      });
      if (saved) {
        onResultReady?.(saved, effectiveReport);
        onCreated?.();
        addToast({
          type: "success",
          title: "Đã lưu thành phiên bản mới",
          message: `Phiên bản v${saved.versionNo} đã được lưu vào Lịch sử phiên bản.`,
        });
      }
    } finally {
      setSavingVersion(false);
    }
  };

  const versionNo = resultVersion?.versionNo || (evidence?.versions?.[0]?.versionNo || 0) + 1;
  const baseFileName = `${evidence?.code || "MINH_CHUNG"}_v${versionNo}`;

  return (
    <div className="space-y-4">
      {/* Thanh thao tác dựng tài liệu */}
      <div className="rounded-xl border border-[var(--qems-border)] bg-[var(--qems-bg-subtle)] px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs font-bold text-[var(--qems-text-primary)]">
            Hoàn thiện hồ sơ minh chứng ({baseFileName}.docx / .pdf)
          </p>
          <p className="text-[11px] text-[var(--qems-text-muted)]">
            Dựng văn bản DOCX chuẩn NĐ 30/2020/NĐ-CP và chuyển PDF trên máy chủ nội bộ.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onBackReview}
            className="px-3 py-1.5 text-xs font-medium text-[var(--qems-text-secondary)] bg-[var(--qems-bg-surface)] border border-[var(--qems-border)] rounded-lg hover:bg-[var(--qems-bg-hover)]"
          >
            Quay lại soát lỗi
          </button>
          <button
            type="button"
            disabled={!canGenerate || Boolean(stage)}
            onClick={handleGenerate}
            className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold text-white bg-[var(--qems-accent)] rounded-lg hover:bg-[var(--qems-accent-hover)] disabled:opacity-50"
          >
            {stage ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <FileCode2 className="w-3.5 h-3.5" />
            )}
            {stage ? "Đang xử lý..." : resultVersion ? "Dựng lại Word + PDF" : "Tạo Word + PDF"}
          </button>
        </div>
      </div>

      {/* Tiến trình 3 bước cho thao tác dài */}
      {stage && (
        <div className="rounded-xl border border-[var(--qems-accent-border)] bg-[var(--qems-accent-soft)] px-4 py-3 flex flex-wrap items-center gap-3 text-xs">
          <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--qems-accent)]">
            {stage === "DOCX" ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <CheckCircle2 className="w-3.5 h-3.5 text-[#16A34A]" />
            )}
            Đang dựng DOCX
          </span>
          <span className="text-[var(--qems-text-faint)]">→</span>
          <span
            className={`inline-flex items-center gap-1.5 font-semibold ${
              stage === "PDF"
                ? "text-[var(--qems-accent)]"
                : stage === "REPORT"
                ? "text-[#16A34A]"
                : "text-[var(--qems-text-muted)]"
            }`}
          >
            {stage === "PDF" ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : stage === "REPORT" ? (
              <CheckCircle2 className="w-3.5 h-3.5 text-[#16A34A]" />
            ) : null}
            Đang chuyển PDF
          </span>
          <span className="text-[var(--qems-text-faint)]">→</span>
          <span
            className={`inline-flex items-center gap-1.5 font-semibold ${
              stage === "REPORT" ? "text-[var(--qems-accent)]" : "text-[var(--qems-text-muted)]"
            }`}
          >
            {stage === "REPORT" && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            Đang soát lỗi
          </span>
        </div>
      )}

      {genError && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700">
          {genError}
        </div>
      )}

      {/* Banner vàng cảnh báo trước khi gửi duyệt */}
      {showSubmitWarning && (
        <div
          role="status"
          className="rounded-xl border border-[#FDE68A] bg-[#FFFBEB] px-4 py-3 flex items-start gap-2.5 text-xs text-[#92400E]"
        >
          <AlertTriangle className="w-4 h-4 text-[#D97706] shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold">
              Cảnh báo trước khi gửi duyệt (Điểm {score}/100 · {errorCount} lỗi mức Lỗi)
            </p>
            <p className="mt-0.5">
              Văn bản vẫn có thể lưu thành phiên bản nháp, tuy nhiên bạn nên khắc phục các lỗi mức{" "}
              <strong>Lỗi</strong> hoặc nâng điểm thể thức lên từ {SCORE_WARN_THRESHOLD} điểm trở lên trước khi gửi phê duyệt.
            </p>
          </div>
        </div>
      )}

      {/* Thẻ kết quả */}
      <div className="rounded-xl border border-[var(--qems-border)] bg-[var(--qems-bg-surface)] p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <CheckCircle2
                className={`w-5 h-5 ${
                  resultVersion ? "text-[#16A34A]" : "text-[var(--qems-text-muted)]"
                }`}
              />
              <h3 className="text-sm font-bold text-[var(--qems-text-primary)]">
                {resultVersion
                  ? `Phiên bản v${resultVersion.versionNo} đã sẵn sàng`
                  : "Thẻ kết quả dự kiến"}
              </h3>
            </div>
            <p className="font-mono text-xs text-[var(--qems-text-secondary)]">
              {baseFileName}.docx · {baseFileName}.pdf
            </p>
          </div>

          <div className="px-3 py-1.5 rounded-lg border border-[var(--qems-border)] bg-[var(--qems-bg-subtle)] text-xs">
            Điểm thể thức:{" "}
            <strong className="font-mono text-[var(--qems-accent)]">
              {score}/100 (Loại {grade})
            </strong>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[var(--qems-border)]">
          <button
            type="button"
            disabled={!resultVersion}
            onClick={() => resultVersion && onDownload?.(resultVersion, "docx")}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[var(--qems-text-primary)] bg-[var(--qems-bg-surface)] border border-[var(--qems-border)] rounded-lg hover:bg-[var(--qems-bg-hover)] disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <Download className="w-3.5 h-3.5" />
            Tải Word
          </button>

          <button
            type="button"
            disabled={!resultVersion}
            onClick={() => resultVersion && onDownload?.(resultVersion, "pdf")}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[var(--qems-text-primary)] bg-[var(--qems-bg-surface)] border border-[var(--qems-border)] rounded-lg hover:bg-[var(--qems-bg-hover)] disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <Download className="w-3.5 h-3.5" />
            Tải PDF
          </button>

          <button
            type="button"
            disabled={!resultVersion}
            onClick={() => resultVersion && onPreview?.(resultVersion)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[var(--qems-text-primary)] bg-[var(--qems-bg-surface)] border border-[var(--qems-border)] rounded-lg hover:bg-[var(--qems-bg-hover)] disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <Eye className="w-3.5 h-3.5" />
            Xem PDF
          </button>

          <button
            type="button"
            onClick={() => onOpenEditor?.(resultVersion)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[var(--qems-text-primary)] bg-[var(--qems-bg-surface)] border border-[var(--qems-border)] rounded-lg hover:bg-[var(--qems-bg-hover)]"
          >
            <Edit3 className="w-3.5 h-3.5" />
            Mở để biên tập
          </button>

          <button
            type="button"
            disabled={!canGenerate || savingVersion}
            onClick={handleSaveAsVersion}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[var(--qems-accent)] bg-[var(--qems-accent-soft)] border border-[var(--qems-accent-border)] rounded-lg hover:opacity-90 disabled:opacity-50"
          >
            {savingVersion ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <BookmarkPlus className="w-3.5 h-3.5" />
            )}
            Lưu thành phiên bản
          </button>

          <button
            type="button"
            disabled={Boolean(submitDisabledReason)}
            title={submitDisabledReason || "Gửi phiên bản lên phê duyệt"}
            onClick={() => resultVersion && onSubmitForApproval?.(resultVersion)}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-[var(--qems-accent)] rounded-lg hover:bg-[var(--qems-accent-hover)] disabled:bg-[var(--qems-border-strong)] disabled:text-[var(--qems-text-muted)] disabled:cursor-not-allowed"
          >
            <Send className="w-3.5 h-3.5" />
            Gửi duyệt
          </button>
        </div>
      </div>
    </div>
  );
}

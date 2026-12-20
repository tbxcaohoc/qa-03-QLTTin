import React, { useCallback, useEffect, useRef, useState } from "react";
import { Check, Loader2 } from "lucide-react";
import {
  buildDefaultDraftForDocType,
  extractDraftFromEvidenceVersion,
  loadSavedNd30Draft,
  runFullReport,
  saveNd30Draft,
} from "../../../api/nd30";
import { useQemsStore } from "../../../store/useQemsStore";
import { useSelectionStore } from "../../../store/useSelectionStore";
import StepChoose from "./StepChoose";
import StepCompose from "./StepCompose";
import StepResult from "./StepResult";
import StepReview from "./StepReview";

const WIZARD_STEPS = [
  { id: "choose", numberLabel: "①", label: "Chọn văn bản" },
  { id: "compose", numberLabel: "②", label: "Soạn nội dung" },
  { id: "review", numberLabel: "③", label: "Soát lỗi" },
  { id: "result", numberLabel: "④", label: "Kết quả" },
];

function formatClockHHMM(iso) {
  try {
    return new Intl.DateTimeFormat("vi-VN", {
      timeZone: "Asia/Ho_Chi_Minh",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(iso));
  } catch {
    return "00:00";
  }
}

/**
 * @param {Object} props
 * @param {Record<string, any>} props.evidence
 * @param {() => void} [props.onCreated]
 * @param {(version: any, format: "docx" | "pdf") => void} [props.onDownload]
 * @param {(version: any) => void} [props.onPreview]
 * @param {(version?: any) => void} [props.onOpenEditor]
 * @param {(version: any) => void} [props.onSubmitForApproval]
 * @param {(picked: { standardId?: string, criterionId?: string, evidenceId: string, versionId: string }) => void} [props.onPickTreeVersion]
 */
export default function SoanThaoWizard({
  evidence,
  onCreated,
  onDownload,
  onPreview,
  onOpenEditor,
  onSubmitForApproval,
  onPickTreeVersion = undefined,
}) {
  const addToast = useQemsStore((s) => s.addToast);
  const pendingEditVersion = useSelectionStore((s) => s.pendingEditVersion);
  const clearPendingEditVersion = useSelectionStore((s) => s.clearPendingEditVersion);

  const [step, setStep] = useState("choose");
  const [draft, setDraft] = useState(() =>
    buildDefaultDraftForDocType("QD", evidence)
  );
  const [report, setReport] = useState(null);
  const [resultVersion, setResultVersion] = useState(null);
  const [lastSavedAt, setLastSavedAt] = useState("");
  const [savingDraft, setSavingDraft] = useState(false);
  const [loadingSourceVersion, setLoadingSourceVersion] = useState(false);

  const hasUserEditedRef = useRef(false);
  const draftRef = useRef(draft);
  draftRef.current = draft;

  // Khôi phục nháp khi chuyển mã minh chứng (trừ khi có yêu cầu mở phiên bản cụ thể từ cây thư mục)
  useEffect(() => {
    const pendingForThis =
      pendingEditVersion && pendingEditVersion.evidenceId === evidence?.id;
    if (pendingForThis) return;

    const saved = loadSavedNd30Draft(evidence?.id);
    if (saved?.draft) {
      setDraft(saved.draft);
      setLastSavedAt(saved.savedAt ? formatClockHHMM(saved.savedAt) : "");
    } else {
      setDraft(buildDefaultDraftForDocType("QD", evidence));
      setLastSavedAt("");
    }
    setReport(null);
    setResultVersion(null);
    setStep("choose");
    hasUserEditedRef.current = false;
  }, [evidence?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const processingEditKeyRef = useRef("");

  // Xử lý yêu cầu mở một văn bản/phiên bản từ cây thư mục để điều chỉnh nội dung theo NĐ 30
  useEffect(() => {
    if (!pendingEditVersion || !evidence?.id) return;
    if (pendingEditVersion.evidenceId !== evidence.id) return;
    const reqKey = `${pendingEditVersion.evidenceId}:${pendingEditVersion.versionId}`;
    if (processingEditKeyRef.current === reqKey) return;

    const version = (evidence.versions || []).find(
      (v) => v.id === pendingEditVersion.versionId
    );
    if (!version) {
      clearPendingEditVersion();
      return;
    }

    processingEditKeyRef.current = reqKey;
    setLoadingSourceVersion(true);

    extractDraftFromEvidenceVersion({ evidence, version })
      .then((res) => {
        hasUserEditedRef.current = true;
        setDraft(res.draft);
        setReport(null);
        setResultVersion(null);
        setStep("compose");
        addToast({
          type: res.warning ? "info" : "success",
          title: `Đã mở v${version.versionNo} để điều chỉnh`,
          message:
            res.warning ||
            `Nội dung từ "${version.fileName}" đã sẵn sàng theo cấu trúc NĐ 30. Khi lưu sẽ tạo phiên bản mới.`,
        });
      })
      .catch((err) => {
        addToast({
          type: "error",
          title: "Không mở được văn bản",
          message: err?.message || "Không thể nạp nội dung phiên bản đã chọn.",
        });
      })
      .finally(() => {
        processingEditKeyRef.current = "";
        setLoadingSourceVersion(false);
        clearPendingEditVersion();
      });
  }, [pendingEditVersion, evidence, clearPendingEditVersion, addToast]);

  const performSaveDraft = useCallback(
    async ({ showToast = false } = {}) => {
      if (!evidence?.id) return;
      setSavingDraft(true);
      try {
        const res = await saveNd30Draft({
          evidenceId: evidence.id,
          draft: draftRef.current,
        });
        setLastSavedAt(formatClockHHMM(res.savedAt));
        if (showToast) {
          addToast({
            type: "success",
            title: "Đã lưu nháp văn bản",
            message: `Lưu nháp thành công lúc ${formatClockHHMM(res.savedAt)}.`,
          });
        }
      } finally {
        setSavingDraft(false);
      }
    },
    [evidence?.id, addToast]
  );

  // Tự lưu nháp sau 3 giây không gõ
  useEffect(() => {
    if (!hasUserEditedRef.current || step === "choose") return undefined;
    const timer = window.setTimeout(() => {
      performSaveDraft({ showToast: false });
    }, 3000);
    return () => window.clearTimeout(timer);
  }, [draft, step, performSaveDraft]);

  // Phím tắt Ctrl+S lưu nháp
  useEffect(() => {
    const handleKeyDown = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        performSaveDraft({ showToast: true });
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [performSaveDraft]);

  const handleDraftChange = useCallback((updater) => {
    hasUserEditedRef.current = true;
    setDraft((prev) => (typeof updater === "function" ? updater(prev) : updater));
  }, []);

  const handleSelectDocType = (docTypeCode) => {
    hasUserEditedRef.current = true;
    setDraft(buildDefaultDraftForDocType(docTypeCode, evidence));
    setReport(null);
    setResultVersion(null);
    setStep("compose");
  };

  const handleImportedDraft = (importedDraft) => {
    hasUserEditedRef.current = true;
    setDraft(importedDraft);
    setReport(null);
    setResultVersion(null);
    setStep("compose");
  };

  const handleGoToReview = async () => {
    setStep("review");
    try {
      const res = await runFullReport({
        evidenceId: evidence?.id || "ev-draft",
        draft: draftRef.current,
      });
      setReport(res);
    } catch {
      // Lỗi hiển thị trong StepReview nếu user bấm lại
    }
  };

  const currentIdx = WIZARD_STEPS.findIndex((s) => s.id === step);

  return (
    <div className="space-y-4">
      {/* Thanh bước cố định phía trên */}
      <nav
        aria-label="Các bước soạn thảo văn bản Nghị định 30"
        className="sticky top-0 z-20 rounded-xl border border-[var(--qems-border)] bg-[var(--qems-bg-surface)]/95 backdrop-blur px-3 py-2 shadow-sm"
      >
        <ol className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {WIZARD_STEPS.map((item, idx) => {
            const isActive = item.id === step;
            const isCompleted = idx < currentIdx;
            return (
              <li key={item.id}>
                <button
                  type="button"
                  onClick={() => setStep(item.id)}
                  aria-current={isActive ? "step" : undefined}
                  className={`w-full px-3 py-2 rounded-lg border text-left text-xs font-semibold flex items-center gap-2 transition-colors ${
                    isActive
                      ? "border-[var(--qems-accent)] bg-[var(--qems-accent-soft)] text-[var(--qems-accent)]"
                      : isCompleted
                      ? "border-[#BBF7D0] bg-[#F0FDF4] text-[#15803D] hover:opacity-90"
                      : "border-[var(--qems-border)] bg-[var(--qems-bg-subtle)] text-[var(--qems-text-muted)] hover:text-[var(--qems-text-primary)]"
                  }`}
                >
                  <span className="shrink-0 font-mono">
                    {isCompleted ? <Check className="w-3.5 h-3.5" /> : item.numberLabel}
                  </span>
                  <span className="truncate">{item.label}</span>
                </button>
              </li>
            );
          })}
        </ol>
      </nav>

      {loadingSourceVersion && (
        <div className="rounded-xl border border-[var(--qems-accent-border)] bg-[var(--qems-accent-soft)] px-4 py-3 flex items-center gap-2 text-xs font-semibold text-[var(--qems-accent)]">
          <Loader2 className="w-4 h-4 animate-spin" />
          <span>Đang trích xuất nội dung văn bản từ cây thư mục theo cấu trúc NĐ 30...</span>
        </div>
      )}

      {/* Nội dung từng bước */}
      {step === "choose" && (
        <StepChoose
          evidence={evidence}
          selectedDocType={draft.docType}
          onSelectDocType={handleSelectDocType}
          onImportedDraft={handleImportedDraft}
          onPickTreeVersion={onPickTreeVersion}
        />
      )}

      {step === "compose" && (
        <StepCompose
          evidence={evidence}
          draft={draft}
          onChangeDraft={handleDraftChange}
          lastSavedAt={lastSavedAt}
          savingDraft={savingDraft}
          onManualSaveDraft={() => performSaveDraft({ showToast: true })}
          onNextReview={handleGoToReview}
          onPickTreeVersion={onPickTreeVersion}
        />
      )}

      {step === "review" && (
        <StepReview
          evidence={evidence}
          draft={draft}
          report={report}
          onReportChange={setReport}
          onDraftChange={handleDraftChange}
          onAutoFixedVersion={(ver) => {
            setResultVersion(ver);
            onCreated?.();
          }}
          onBackCompose={() => setStep("compose")}
          onNextResult={() => setStep("result")}
        />
      )}

      {step === "result" && (
        <StepResult
          evidence={evidence}
          draft={draft}
          report={report}
          resultVersion={resultVersion}
          onResultReady={(ver, rep) => {
            if (ver) setResultVersion(ver);
            if (rep) setReport(rep);
          }}
          onCreated={onCreated}
          onDownload={onDownload}
          onPreview={onPreview}
          onOpenEditor={onOpenEditor}
          onSubmitForApproval={onSubmitForApproval}
          onBackReview={() => setStep("review")}
        />
      )}
    </div>
  );
}

import React, { useEffect, useState } from "react";
import {
  AlertCircle,
  AlignCenter,
  AlignLeft,
  Bold,
  CheckCircle2,
  Clock,
  Edit3,
  Italic,
  Loader2,
  Lock,
  Maximize2,
  Minimize2,
  Save,
  Underline,
  XCircle,
} from "lucide-react";
import { isMockApiEnabled } from "../../api/client";
import {
  abortEditSession,
  fetchEditorConfig,
  openEditSession,
  saveEditorVersion,
  toggleRemoteEditLock,
} from "../../api/evidenceService";
import { useAuthStore } from "../../store/useAuthStore";
import { useQemsStore } from "../../store/useQemsStore";
import { EmptyState } from "../common/ListStates";

function formatElapsed(sec) {
  const m = String(Math.floor(sec / 60)).padStart(2, "0");
  const s = String(sec % 60).padStart(2, "0");
  return `${m}:${s}`;
}

function formatClockTime(iso) {
  if (!iso) return "09:42";
  try {
    return new Intl.DateTimeFormat("vi-VN", {
      timeZone: "Asia/Ho_Chi_Minh",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(iso));
  } catch {
    return "09:42";
  }
}

export default function EvidenceEditor({ evidence, onSaved, onSwitchToTemplate }) {
  const currentRole = useAuthStore((s) => s.currentRole);
  const can = useAuthStore((s) => s.can);
  const addToast = useQemsStore((s) => s.addToast);
  const openConfirm = useQemsStore((s) => s.openConfirm);
  const editorFullscreen = useQemsStore((s) => s.editorFullscreen);
  const toggleEditorFullscreen = useQemsStore((s) => s.toggleEditorFullscreen);

  const canEditRole = can("edit");
  const latestVi =
    evidence.versions?.find((v) => v.languageCode === "vi") ||
    evidence.versions?.[0] ||
    null;

  const [selectedVerId, setSelectedVerId] = useState(latestVi?.id || "");
  const [session, setSession] = useState(null);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [content, setContent] = useState(latestVi?.contentPreview || "");
  const [changeNote, setChangeNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [savedConfirmed, setSavedConfirmed] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [simulateSaveError, setSimulateSaveError] = useState(false);
  const [togglingLock, setTogglingLock] = useState(false);

  const activeVersion =
    evidence.versions?.find((v) => v.id === selectedVerId) || latestVi;

  const isLockedByOther = Boolean(
    evidence.remoteLock && evidence.remoteLock.editorName !== currentRole.userName
  );

  useEffect(() => {
    const nextVer =
      evidence.versions?.find((v) => v.languageCode === "vi") ||
      evidence.versions?.[0] ||
      null;
    setSelectedVerId(nextVer?.id || "");
    setContent(nextVer?.contentPreview || "");
    setSession(null);
    setElapsedSec(0);
    setSavedConfirmed(false);
    setSaveError("");
  }, [evidence.id, evidence.versions?.length]);

  useEffect(() => {
    if (!session) return undefined;
    const timer = window.setInterval(() => {
      setElapsedSec((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [session]);

  if (!activeVersion) {
    return (
      <EmptyState
        title="Chưa có phiên bản DOCX để biên tập"
        description="Hãy tạo văn bản từ mẫu hoặc tải lên tệp .docx trước khi mở trình soạn thảo."
        actionLabel="Chuyển sang Tạo từ mẫu"
        onAction={onSwitchToTemplate}
      />
    );
  }

  const handleOpenSession = async () => {
    if (!canEditRole || isLockedByOther) return;
    setSaveError("");
    setSavedConfirmed(false);
    try {
      if (activeVersion.languageCode !== "vi") {
        throw new Error("Chỉ mở trình biên tập OnlyOffice cho phiên bản Tiếng Việt (vi).");
      }
      if (!isMockApiEnabled()) {
        await fetchEditorConfig(activeVersion.id);
      }
      const opened = await openEditSession({
        evidenceId: evidence.id,
        versionId: activeVersion.id,
        actorName: currentRole.userName,
      });
      setSession(opened);
      setElapsedSec(0);
      addToast({
        type: "info",
        title: `Đang chỉnh sửa v${activeVersion.versionNo}`,
        message: "Khóa phiên biên tập đã được cấp cho bạn.",
      });
    } catch (err) {
      addToast({
        type: "error",
        title: "Không thể mở phiên biên tập",
        message: err?.message || "Phiên bản đang bị khóa.",
      });
    }
  };

  const handleSaveNewVersion = async () => {
    if (!session) return;
    setSaving(true);
    setSaveError("");
    setSavedConfirmed(false);
    try {
      const { version } = await saveEditorVersion({
        evidenceId: evidence.id,
        baseVersionId: session.versionId,
        contentText: content,
        changeNote,
        actorName: currentRole.userName,
        simulateError: simulateSaveError,
      });
      setSession(null);
      setChangeNote("");
      setSavedConfirmed(true);
      addToast({
        type: "success",
        title: "Đã lưu vào kho",
        message: `Phiên bản mới v${version.versionNo} đã được xác nhận lưu trữ (không ghi đè bản cũ).`,
      });
      onSaved?.();
    } catch (err) {
      const msg = err?.message || "Lỗi lưu phiên bản vào kho.";
      setSaveError(msg);
      addToast({
        type: "error",
        title: "Lưu thất bại",
        message: msg,
      });
    } finally {
      setSaving(false);
    }
  };

  const handleCloseWithoutSaving = () => {
    if (!session) return;
    openConfirm({
      title: "Đóng phiên biên tập không lưu?",
      description:
        "Toàn bộ thay đổi chưa lưu sẽ bị hủy bỏ, không tạo phiên bản mới và phiên sẽ chuyển sang trạng thái ABORTED.",
      confirmLabel: "Đóng không lưu",
      tone: "danger",
      onConfirm: async () => {
        await abortEditSession({
          evidenceCode: evidence.code,
          versionId: session.versionId,
          actorName: currentRole.userName,
        });
        setSession(null);
        setContent(activeVersion.contentPreview || "");
        addToast({
          type: "info",
          title: "Đã đóng phiên không lưu",
          message: "Khóa phiên biên tập đã được giải phóng.",
        });
        onSaved?.();
      },
    });
  };

  const handleToggleRemoteLock = async () => {
    setTogglingLock(true);
    try {
      await toggleRemoteEditLock({
        evidenceId: evidence.id,
        editorName: "Trần Quốc Bảo",
      });
      setSession(null);
      onSaved?.();
    } finally {
      setTogglingLock(false);
    }
  };

  const isReadOnly = !session || !canEditRole || isLockedByOther;

  return (
    <div
      className={`flex flex-col flex-1 space-y-3 ${
        editorFullscreen ? "min-h-[calc(100vh-11rem)]" : "min-h-[520px]"
      }`}
    >
      {/* Banner đỏ nhạt khi người khác đang mở */}
      {isLockedByOther && (
        <div className="rounded-lg border border-red-500/35 bg-red-500/10 px-4 py-2.5 flex items-center justify-between gap-3 text-xs text-red-700 dark:text-red-300">
          <div className="flex items-center gap-2">
            <Lock className="w-4 h-4 text-[var(--qems-danger)] shrink-0" />
            <span>
              <strong>
                Đang được {evidence.remoteLock.editorName} chỉnh sửa từ{" "}
                {formatClockTime(evidence.remoteLock.startedAt)}
              </strong>{" "}
              — Trình soạn thảo đang ở chế độ chỉ xem.
            </span>
          </div>
          <button
            type="button"
            disabled={togglingLock}
            onClick={handleToggleRemoteLock}
            className="shrink-0 px-2.5 py-1 rounded-md bg-[var(--qems-bg-surface)] border border-red-500/35 text-[var(--qems-danger)] font-medium hover:bg-red-500/15"
          >
            Bỏ giả lập khóa
          </button>
        </div>
      )}

      {/* Thanh trạng thái phiên */}
      <div className="rounded-xl border border-[var(--qems-border)] bg-[var(--qems-bg-subtle)] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 flex-wrap text-xs">
          <select
            value={activeVersion.id}
            disabled={Boolean(session)}
            onChange={(e) => {
              const id = e.target.value;
              setSelectedVerId(id);
              const found = evidence.versions.find((v) => v.id === id);
              setContent(found?.contentPreview || "");
              setSavedConfirmed(false);
            }}
            className="h-8 px-2.5 font-mono text-xs bg-[var(--qems-bg-surface)] text-[var(--qems-text-primary)] border border-[var(--qems-border)] rounded-lg disabled:opacity-60"
          >
            {evidence.versions.map((v) => (
              <option key={v.id} value={v.id}>
                v{v.versionNo} · {v.languageCode.toUpperCase()}
              </option>
            ))}
          </select>

          {session ? (
            <>
              <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-700 dark:text-emerald-300 bg-emerald-500/15 border border-emerald-500/30 px-2.5 py-1 rounded-md">
                <Edit3 className="w-3.5 h-3.5" />
                Đang chỉnh sửa v{activeVersion.versionNo} — bạn đang mở
              </span>
              <span className="inline-flex items-center gap-1 font-mono text-[var(--qems-text-secondary)] bg-[var(--qems-bg-surface)] border border-[var(--qems-border)] px-2 py-1 rounded-md tabular-nums">
                <Clock className="w-3.5 h-3.5 text-[var(--qems-accent)]" />
                {formatElapsed(elapsedSec)}
              </span>
            </>
          ) : savedConfirmed ? (
            <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-700 dark:text-emerald-300 bg-emerald-500/15 border border-emerald-500/30 px-2.5 py-1 rounded-md">
              <CheckCircle2 className="w-3.5 h-3.5" />
              Đã lưu vào kho
            </span>
          ) : (
            <span className="text-[var(--qems-text-muted)]">
              Chế độ chỉ xem · Chọn <strong>Mở để biên tập</strong> để chiếm khóa phiên.
            </span>
          )}
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {!session ? (
            <>
              <button
                type="button"
                disabled={togglingLock}
                onClick={handleToggleRemoteLock}
                className="px-2.5 py-1.5 text-[11px] font-medium text-[var(--qems-text-muted)] bg-[var(--qems-bg-surface)] border border-[var(--qems-border)] rounded-lg hover:text-[var(--qems-text-primary)]"
              >
                {isLockedByOther ? "Giải phóng khóa mẫu" : "Thử khóa người khác"}
              </button>
              <button
                type="button"
                disabled={!canEditRole || isLockedByOther}
                title={
                  !canEditRole
                    ? `Vai trò "${currentRole.label}" không có quyền chỉnh sửa tài liệu.`
                    : isLockedByOther
                    ? `Đang bị ${evidence.remoteLock?.editorName} khóa biên tập.`
                    : "Mở phiên biên tập OnlyOffice"
                }
                onClick={handleOpenSession}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-[var(--qems-accent)] rounded-lg hover:bg-[var(--qems-accent-hover)] disabled:bg-[var(--qems-border)] disabled:text-[var(--qems-text-muted)] disabled:cursor-not-allowed"
              >
                <Edit3 className="w-3.5 h-3.5" />
                Mở để biên tập
              </button>
            </>
          ) : (
            <>
              <label className="inline-flex items-center gap-1.5 text-[11px] text-[var(--qems-text-muted)] mr-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={simulateSaveError}
                  onChange={(e) => setSimulateSaveError(e.target.checked)}
                  className="rounded border-[var(--qems-border-strong)]"
                />
                Thử lỗi lưu
              </label>
              <button
                type="button"
                disabled={saving}
                onClick={handleCloseWithoutSaving}
                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-[var(--qems-danger)] bg-[var(--qems-bg-surface)] border border-red-500/35 rounded-lg hover:bg-red-500/10 disabled:opacity-50"
              >
                <XCircle className="w-3.5 h-3.5" />
                Đóng không lưu
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={handleSaveNewVersion}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-[var(--qems-accent)] rounded-lg hover:bg-[var(--qems-accent-hover)] disabled:opacity-60"
              >
                {saving ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Save className="w-3.5 h-3.5" />
                )}
                {saving ? "Đang xác nhận kho (1,5s)..." : "Lưu phiên bản mới"}
              </button>
            </>
          )}

          <button
            type="button"
            onClick={toggleEditorFullscreen}
            title={
              editorFullscreen
                ? "Thoát chế độ toàn màn hình (F11 / Esc)"
                : "Mở rộng toàn màn hình trình biên tập (F11)"
            }
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
              editorFullscreen
                ? "bg-[var(--qems-accent-soft)] text-[var(--qems-accent)] border-[var(--qems-accent-border)]"
                : "bg-[var(--qems-bg-surface)] text-[var(--qems-text-secondary)] border-[var(--qems-border)] hover:bg-[var(--qems-bg-hover)] hover:text-[var(--qems-text-primary)]"
            }`}
          >
            {editorFullscreen ? (
              <>
                <Minimize2 className="w-3.5 h-3.5" />
                <span>Thoát toàn màn hình</span>
              </>
            ) : (
              <>
                <Maximize2 className="w-3.5 h-3.5" />
                <span>Toàn màn hình</span>
              </>
            )}
          </button>
        </div>
      </div>

      {saveError && (
        <div className="rounded-lg border border-red-500/35 bg-red-500/10 px-3.5 py-2.5 flex items-start gap-2 text-xs text-red-700 dark:text-red-300">
          <AlertCircle className="w-4 h-4 text-[var(--qems-danger)] shrink-0 mt-0.5" />
          <span>{saveError}</span>
        </div>
      )}

      {/* Khung OnlyOffice DOCX chiếm tối đa chiều cao còn lại */}
      <div className="flex-1 flex flex-col rounded-xl border border-[var(--qems-border)] overflow-hidden bg-[var(--qems-bg-subtle)]">
        {/* Ribbon công cụ giả lập OnlyOffice */}
        <div className="px-3 py-2 bg-[var(--qems-bg-surface)] border-b border-[var(--qems-border)] flex items-center justify-between gap-2 flex-wrap text-xs">
          <div className="flex items-center gap-1">
            <span className="px-2 py-1 rounded bg-[var(--qems-accent-soft)] text-[var(--qems-accent)] font-semibold mr-2">
              OnlyOffice DOCX
            </span>
            <button
              type="button"
              disabled={isReadOnly}
              onClick={() => setContent((c) => `${c}\n[In đậm] `)}
              className="p-1.5 rounded text-[var(--qems-text-secondary)] hover:bg-[var(--qems-bg-hover)] disabled:opacity-40"
              title="In đậm"
            >
              <Bold className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              disabled={isReadOnly}
              onClick={() => setContent((c) => `${c}\n[In nghiêng] `)}
              className="p-1.5 rounded text-[var(--qems-text-secondary)] hover:bg-[var(--qems-bg-hover)] disabled:opacity-40"
              title="In nghiêng"
            >
              <Italic className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              disabled={isReadOnly}
              className="p-1.5 rounded text-[var(--qems-text-secondary)] hover:bg-[var(--qems-bg-hover)] disabled:opacity-40"
              title="Gạch chân"
            >
              <Underline className="w-3.5 h-3.5" />
            </button>
            <span className="h-4 w-px bg-[var(--qems-border)] mx-1" />
            <button
              type="button"
              disabled={isReadOnly}
              className="p-1.5 rounded text-[var(--qems-text-secondary)] hover:bg-[var(--qems-bg-hover)] disabled:opacity-40"
              title="Căn trái"
            >
              <AlignLeft className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              disabled={isReadOnly}
              className="p-1.5 rounded text-[var(--qems-text-secondary)] hover:bg-[var(--qems-bg-hover)] disabled:opacity-40"
              title="Căn giữa"
            >
              <AlignCenter className="w-3.5 h-3.5" />
            </button>
          </div>
          <span className="font-mono text-[11px] text-[var(--qems-text-muted)]">
            document.key: {activeVersion.sha256?.slice(0, 16)}
          </span>
        </div>

        {/* Trang văn bản A4 */}
        <div className="flex-1 p-5 overflow-y-auto qems-scroll flex justify-center">
          <div className="w-full max-w-3xl bg-[var(--qems-bg-surface)] rounded-md shadow-sm border border-[var(--qems-border)] p-6 flex flex-col min-h-[380px]">
            <textarea
              value={content}
              readOnly={isReadOnly}
              onChange={(e) => setContent(e.target.value)}
              className={`w-full flex-1 min-h-[300px] resize-none text-sm leading-7 bg-transparent focus:outline-none ${
                isReadOnly ? "text-[var(--qems-text-muted)] cursor-not-allowed" : "text-[var(--qems-text-primary)]"
              }`}
              placeholder="Nội dung tài liệu DOCX..."
            />

            {session && (
              <div className="pt-3 mt-3 border-t border-[var(--qems-border)]">
                <input
                  type="text"
                  value={changeNote}
                  onChange={(e) => setChangeNote(e.target.value)}
                  placeholder="Ghi chú thay đổi cho phiên bản mới (tuỳ chọn)..."
                  className="w-full h-8 px-3 text-xs bg-[var(--qems-bg-subtle)] text-[var(--qems-text-primary)] border border-[var(--qems-border)] rounded-lg focus:outline-none focus:bg-[var(--qems-bg-surface)] focus:border-[var(--qems-accent)]"
                />
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

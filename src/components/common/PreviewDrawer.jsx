import React, { useEffect, useState } from "react";
import { Download, FileEdit, FileText, Hash, User, X } from "lucide-react";
import { isMockApiEnabled } from "../../api/client";
import {
  hasUploadedBlob,
  isRequestCanceled,
  previewEvidenceVersion,
} from "../../api/evidenceService";
import StatusBadge from "./StatusBadge";

function formatBytes(bytes) {
  if (!bytes) return "0 B";
  if (bytes < 1024) return `${bytes} B`;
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

export function triggerBlobDownload(filename, blobOrText) {
  const blob =
    blobOrText instanceof Blob
      ? blobOrText
      : new Blob([blobOrText], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

export default function PreviewDrawer({
  open,
  evidence,
  version,
  onClose,
  onDownload,
  onEditNd30 = undefined,
}) {
  const [pdfBlobUrl, setPdfBlobUrl] = useState(null);
  const [isUploadedBinary, setIsUploadedBinary] = useState(false);
  const [loadingPreview, setLoadingPreview] = useState(false);

  useEffect(() => {
    if (!open) return undefined;
    const handleEsc = () => onClose?.();
    window.addEventListener("qems:escape", handleEsc);
    return () => window.removeEventListener("qems:escape", handleEsc);
  }, [open, onClose]);

  const shouldLoadBinaryPreview = Boolean(
    open &&
      version?.id &&
      (!isMockApiEnabled() ||
        version.source === "UPLOAD" ||
        version.isUploadedBinary ||
        hasUploadedBlob(version.id))
  );

  useEffect(() => {
    if (!shouldLoadBinaryPreview) {
      setPdfBlobUrl(null);
      setIsUploadedBinary(false);
      setLoadingPreview(false);
      return undefined;
    }
    const controller = new AbortController();
    let createdUrl = null;
    setLoadingPreview(true);
    previewEvidenceVersion(version.id, { signal: controller.signal })
      .then((res) => {
        if (controller.signal.aborted) {
          if (res?.blobUrl) URL.revokeObjectURL(res.blobUrl);
          return;
        }
        createdUrl = res?.blobUrl || null;
        setPdfBlobUrl(createdUrl);
        setIsUploadedBinary(Boolean(res?.isUploadedBinary));
      })
      .catch((err) => {
        if (!isRequestCanceled(err)) {
          setPdfBlobUrl(null);
          setIsUploadedBinary(false);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoadingPreview(false);
      });

    return () => {
      controller.abort();
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [shouldLoadBinaryPreview, version?.id]);

  if (!open || !version || !evidence) return null;

  const isPdfFile =
    version.mimeType === "application/pdf" ||
    String(version.fileName || "").toLowerCase().endsWith(".pdf");
  const isPreservedUpload =
    version.source === "UPLOAD" && (isUploadedBinary || hasUploadedBlob(version.id));

  return (
    <div
      className="fixed inset-0 z-40 flex justify-end bg-black/45"
      role="dialog"
      aria-modal="true"
      aria-label="Xem trước tập tin minh chứng"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl bg-[var(--qems-bg-surface)] h-full shadow-2xl border-l border-[var(--qems-border)] flex flex-col"
      >
        {/* Drawer Header */}
        <div className="px-5 py-4 border-b border-[var(--qems-border)] flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-mono text-sm font-bold text-[var(--qems-accent)]">
                {evidence.code}
              </span>
              <span className="font-mono text-xs px-2 py-0.5 rounded bg-[var(--qems-bg-subtle)] border border-[var(--qems-border)] text-[var(--qems-text-primary)]">
                v{version.versionNo} · {(version.languageCode || "vi").toUpperCase()}
              </span>
              <StatusBadge status={version.status} />
            </div>
            <p className="text-sm font-semibold text-[var(--qems-text-primary)] mt-1 truncate">
              {version.fileName}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng khung xem trước"
            className="p-1.5 rounded-lg text-[var(--qems-text-muted)] hover:text-[var(--qems-text-primary)] hover:bg-[var(--qems-bg-hover)]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Metadata bar */}
        <div className="px-5 py-3 bg-[var(--qems-bg-subtle)] border-b border-[var(--qems-border)] grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
          <div>
            <span className="text-[var(--qems-text-muted)] block">Người tạo</span>
            <span className="font-medium text-[var(--qems-text-primary)] inline-flex items-center gap-1 mt-0.5">
              <User className="w-3 h-3 text-[var(--qems-text-muted)]" />
              {version.createdBy}
            </span>
          </div>
          <div>
            <span className="text-[var(--qems-text-muted)] block">Thời điểm</span>
            <span className="font-medium text-[var(--qems-text-primary)] tabular-nums block mt-0.5">
              {formatDateTime(version.createdAt)}
            </span>
          </div>
          <div>
            <span className="text-[var(--qems-text-muted)] block">Dung lượng</span>
            <span className="font-mono font-medium text-[var(--qems-text-primary)] block mt-0.5">
              {formatBytes(version.sizeBytes)}
            </span>
          </div>
          <div>
            <span className="text-[var(--qems-text-muted)] block">SHA-256</span>
            <span
              className="font-mono text-[11px] text-[var(--qems-text-secondary)] inline-flex items-center gap-1 mt-0.5 truncate max-w-full"
              title={version.sha256}
            >
              <Hash className="w-3 h-3 text-[var(--qems-text-muted)] shrink-0" />
              {version.sha256?.slice(0, 12)}…
            </span>
          </div>
        </div>

        {/* Document Preview Surface */}
        <div className="flex-1 overflow-y-auto qems-scroll p-6 bg-[var(--qems-bg-subtle)]">
          <div className="bg-[var(--qems-bg-surface)] border border-[var(--qems-border)] rounded-lg shadow-sm p-8 min-h-[420px]">
            <div className="flex items-center justify-between pb-4 mb-5 border-b border-[var(--qems-border)]">
              <div className="flex items-center gap-2 text-xs text-[var(--qems-text-muted)]">
                <FileText className="w-4 h-4 text-[var(--qems-accent)]" />
                <span>
                  {isPreservedUpload
                    ? isPdfFile
                      ? "Tệp PDF gốc tải lên từ ngoài"
                      : "Tệp Word (.docx) gốc tải lên từ ngoài"
                    : "Bản xem trước PDF trực tuyến (LibreOffice Cache)"}
                </span>
              </div>
              <span className="font-mono text-xs text-[var(--qems-text-muted)]">
                {evidence.code}_v{version.versionNo}
              </span>
            </div>

            {loadingPreview ? (
              <p className="text-xs text-[var(--qems-text-muted)]">Đang tải bản xem trước...</p>
            ) : pdfBlobUrl ? (
              <iframe
                src={pdfBlobUrl}
                title={`Xem trước ${evidence.code} v${version.versionNo}`}
                className="w-full h-[520px] rounded border border-[var(--qems-border)]"
              />
            ) : isPreservedUpload && !isPdfFile ? (
              <div className="py-10 text-center space-y-3">
                <div className="w-12 h-12 rounded-xl bg-[#EFF6FF] text-[#2563EB] flex items-center justify-center mx-auto">
                  <FileText className="w-6 h-6" />
                </div>
                <p className="text-sm font-semibold text-[var(--qems-text-primary)] break-all">
                  {version.fileName}
                </p>
                <p className="text-xs text-[var(--qems-text-muted)] max-w-md mx-auto leading-relaxed">
                  Tệp Word (.docx) gốc được bảo toàn nguyên vẹn ({formatBytes(version.sizeBytes)}). Trình duyệt không hiển thị trực tiếp định dạng DOCX — vui lòng tải tệp gốc về máy để mở bằng Microsoft Word.
                </p>
                {version.sha256 && (
                  <p className="text-[11px] font-mono text-[var(--qems-text-muted)] break-all max-w-md mx-auto">
                    SHA-256: {version.sha256}
                  </p>
                )}
                <button
                  type="button"
                  onClick={() => onDownload?.(version, "docx")}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[var(--qems-accent)] rounded-lg hover:bg-[var(--qems-accent-hover)] transition-colors"
                >
                  <Download className="w-3.5 h-3.5" />
                  Tải tệp gốc ({version.fileName})
                </button>
              </div>
            ) : (
              <div className="whitespace-pre-wrap text-sm leading-7 text-[var(--qems-text-primary)]">
                {version.contentPreview ||
                  `Tài liệu minh chứng ${evidence.code} — ${evidence.title}`}
              </div>
            )}

            {version.changeNote && (
              <div className="mt-8 pt-4 border-t border-dashed border-[var(--qems-border)] text-xs text-[var(--qems-text-muted)]">
                <span className="font-semibold text-[var(--qems-text-secondary)]">Ghi chú phiên bản: </span>
                {version.changeNote}
              </div>
            )}
          </div>
        </div>

        {/* Drawer Footer */}
        <div className="px-5 py-3.5 bg-[var(--qems-bg-surface)] border-t border-[var(--qems-border)] flex items-center justify-between gap-3">
          <span className="text-xs text-[var(--qems-text-muted)]">
            Nhấn <kbd className="font-mono px-1.5 py-0.5 rounded bg-[var(--qems-bg-subtle)] border border-[var(--qems-border)]">Esc</kbd> để đóng
          </span>
          <div className="flex items-center gap-2">
            {onEditNd30 && (
              <button
                type="button"
                onClick={() => {
                  onClose?.();
                  onEditNd30(version);
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[var(--qems-accent)] bg-[var(--qems-accent-soft)] border border-[var(--qems-accent-border)] rounded-lg hover:opacity-90 transition-colors"
              >
                <FileEdit className="w-3.5 h-3.5" />
                Điều chỉnh theo NĐ 30
              </button>
            )}
            {isPreservedUpload ? (
              <button
                type="button"
                onClick={() => onDownload?.(version, isPdfFile ? "pdf" : "docx")}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[var(--qems-accent)] rounded-lg hover:bg-[var(--qems-accent-hover)] transition-colors"
              >
                <Download className="w-3.5 h-3.5" />
                Tải tệp gốc
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => onDownload?.(version, "docx")}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[var(--qems-text-primary)] bg-[var(--qems-bg-surface)] border border-[var(--qems-border)] rounded-lg hover:bg-[var(--qems-bg-hover)] transition-colors"
                >
                  <Download className="w-3.5 h-3.5" />
                  Tải DOCX
                </button>
                <button
                  type="button"
                  onClick={() => onDownload?.(version, "pdf")}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[var(--qems-accent)] rounded-lg hover:bg-[var(--qems-accent-hover)] transition-colors"
                >
                  <Download className="w-3.5 h-3.5" />
                  Tải PDF
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

import React, { useRef, useState } from "react";
import {
  AlertCircle,
  BarChart3,
  BookOpenCheck,
  CalendarRange,
  ClipboardList,
  FileBadge2,
  FileEdit,
  FileSpreadsheet,
  FileText,
  FileUp,
  FolderTree,
  Loader2,
  Mail,
  Megaphone,
  ShieldCheck,
  Upload,
} from "lucide-react";
import {
  MAX_IMPORT_BYTES,
  ND30_DOC_TYPES,
  importDocumentForRebuild,
} from "../../../api/nd30";
import TreeDocPickerModal from "./TreeDocPickerModal";

const DOC_TYPE_ICONS = {
  QD: FileBadge2,
  CV: Mail,
  TB: Megaphone,
  KH: CalendarRange,
  BC: BarChart3,
  BB: ClipboardList,
  TTR: FileSpreadsheet,
  HD: BookOpenCheck,
};

const SOURCE_LABELS = {
  TEMPLATE: "Từ mẫu",
  EDITOR: "Biên tập",
  UPLOAD: "Tải lên",
  RESTORE: "Khôi phục",
  AUTOFIX: "Tự sửa",
};

function formatCompactSize(bytes) {
  if (!bytes || bytes <= 0) return "0 KB";
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export default function StepChoose({
  evidence,
  selectedDocType,
  onSelectDocType,
  onImportedDraft,
  onPickTreeVersion = undefined,
}) {
  const fileInputRef = useRef(null);
  const [dragging, setDragging] = useState(false);
  const [importing, setImporting] = useState(false);
  const [importError, setImportError] = useState("");
  const [importDocType, setImportDocType] = useState(selectedDocType || "QD");
  const [treePickerOpen, setTreePickerOpen] = useState(false);

  const handleImportFile = async (file) => {
    if (!file) return;
    setImportError("");
    const lower = String(file.name || "").toLowerCase();
    if (lower.endsWith(".docm")) {
      setImportError("Không cho phép nhập tập tin chứa macro (.docm).");
      return;
    }
    if (!lower.endsWith(".docx") && !lower.endsWith(".pdf") && !lower.endsWith(".txt")) {
      setImportError("Định dạng không hợp lệ. Chỉ chấp nhận .docx, .pdf có chữ hoặc .txt.");
      return;
    }
    if (file.size > MAX_IMPORT_BYTES) {
      setImportError("Dung lượng tập tin vượt quá giới hạn tối đa 50 MB.");
      return;
    }

    setImporting(true);
    try {
      const result = await importDocumentForRebuild({
        file,
        evidenceId: evidence?.id,
        docType: importDocType,
      });
      onImportedDraft?.(result.draft, file.name);
    } catch (err) {
      setImportError(err?.message || "Không thể trích xuất văn bản từ tệp đã chọn.");
    } finally {
      setImporting(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const currentVersions = evidence?.versions || [];

  return (
    <div className="space-y-5">
      {/* Thông báo xử lý nội bộ */}
      <div className="rounded-xl border border-[var(--qems-accent-border)] bg-[var(--qems-accent-soft)] px-4 py-2.5 flex items-center gap-2.5 text-xs text-[var(--qems-text-primary)]">
        <ShieldCheck className="w-4 h-4 text-[var(--qems-accent)] shrink-0" />
        <span>Văn bản xử lý trên máy chủ nội bộ của nhà trường</span>
      </div>

      {/* Lối vào (a): Soạn mới theo loại văn bản */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--qems-text-primary)]">
              (a) Soạn mới theo loại văn bản (Nghị định 30/2020/NĐ-CP)
            </h3>
            <p className="text-xs text-[var(--qems-text-muted)] mt-0.5">
              Chọn đúng loại văn bản để hiển thị bộ trường thể thức và bố cục tương ứng.
            </p>
          </div>
          <span className="text-[11px] font-mono text-[var(--qems-text-muted)]">
            8 loại văn bản hành chính
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {ND30_DOC_TYPES.map((item) => {
            const Icon = DOC_TYPE_ICONS[item.code] || FileBadge2;
            const active = selectedDocType === item.code;
            return (
              <button
                key={item.code}
                type="button"
                onClick={() => onSelectDocType?.(item.code)}
                data-testid={`doc-type-card-${item.code}`}
                className={`text-left p-3.5 rounded-xl border transition-all flex flex-col justify-between gap-2.5 ${
                  active
                    ? "border-[var(--qems-accent)] bg-[var(--qems-accent-soft)] ring-1 ring-[var(--qems-accent)]/25"
                    : "border-[var(--qems-border)] bg-[var(--qems-bg-surface)] hover:border-[var(--qems-border-strong)] hover:bg-[var(--qems-bg-hover)]"
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="w-8 h-8 rounded-lg bg-[var(--qems-accent-soft)] text-[var(--qems-accent)] flex items-center justify-center shrink-0">
                    <Icon className="w-4 h-4" />
                  </span>
                  <span className="px-2 py-0.5 rounded font-mono text-[11px] font-bold bg-[var(--qems-bg-subtle)] border border-[var(--qems-border)] text-[var(--qems-text-primary)]">
                    {item.abbreviation}
                  </span>
                </div>

                <div>
                  <p className="text-xs font-bold text-[var(--qems-text-primary)]">
                    {item.name}
                  </p>
                  <p className="text-[11px] text-[var(--qems-text-muted)] mt-1 line-clamp-2 leading-relaxed">
                    {item.description}
                  </p>
                </div>

                <p className="text-[11px] font-mono text-[var(--qems-accent)] pt-1 border-t border-[var(--qems-border)]">
                  {item.exampleSoKyHieu}
                </p>
              </button>
            );
          })}
        </div>
      </section>

      {/* Lối vào (b): Chọn văn bản có sẵn từ cây thư mục để điều chỉnh nội dung */}
      {onPickTreeVersion && (
        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--qems-text-primary)]">
                (b) Chọn văn bản từ cây thư mục để điều chỉnh, cập nhật thể thức
              </h3>
              <p className="text-xs text-[var(--qems-text-muted)] mt-0.5">
                Mở lại văn bản đã lưu trong cây để cập nhật nội dung và soát lỗi chuẩn Nghị định 30 (luôn lưu thành phiên bản mới).
              </p>
            </div>

            <button
              type="button"
              onClick={() => setTreePickerOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[var(--qems-accent)] bg-[var(--qems-accent-soft)] border border-[var(--qems-accent-border)] rounded-lg hover:opacity-90 shrink-0"
            >
              <FolderTree className="w-3.5 h-3.5" />
              Duyệt cây thư mục
            </button>
          </div>

          <div className="rounded-xl border border-[var(--qems-border)] bg-[var(--qems-bg-surface)] overflow-hidden">
            {currentVersions.length === 0 ? (
              <div className="px-4 py-4 flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--qems-text-muted)]">
                <span>
                  Thư mục <strong className="font-mono text-[var(--qems-text-primary)]">{evidence?.code}</strong> chưa có tệp nào. Bạn có thể chọn văn bản từ mã minh chứng khác trên cây thư mục.
                </span>
                <button
                  type="button"
                  onClick={() => setTreePickerOpen(true)}
                  className="font-semibold text-[var(--qems-accent)] hover:underline"
                >
                  Chọn từ thư mục khác
                </button>
              </div>
            ) : (
              <div className="divide-y divide-[var(--qems-border)]">
                {currentVersions.slice(0, 4).map((ver) => {
                  const isPdf =
                    ver.mimeType === "application/pdf" ||
                    String(ver.fileName || "").toLowerCase().endsWith(".pdf");
                  const isUpload = ver.source === "UPLOAD";
                  return (
                    <div
                      key={ver.id}
                      className="px-4 py-2.5 flex items-center justify-between gap-3 hover:bg-[var(--qems-bg-hover)]/60 transition-colors"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <FileText
                          className={`w-4 h-4 shrink-0 ${
                            isPdf ? "text-[#DC2626]" : "text-[#2563EB]"
                          }`}
                        />
                        <div className="min-w-0">
                          <p className="font-mono text-xs font-medium text-[var(--qems-text-primary)] truncate">
                            {ver.fileName}
                          </p>
                          <p className="text-[11px] text-[var(--qems-text-muted)] flex items-center gap-1.5 flex-wrap">
                            <span className="font-mono">v{ver.versionNo}</span>
                            <span>·</span>
                            <span>{formatCompactSize(ver.sizeBytes)}</span>
                            <span>·</span>
                            <span
                              className={`inline-flex items-center gap-0.5 ${
                                isUpload ? "font-medium text-[#047857]" : ""
                              }`}
                            >
                              {isUpload && <Upload className="w-2.5 h-2.5" />}
                              {SOURCE_LABELS[ver.source] || ver.source}
                            </span>
                            {typeof ver.formatScore === "number" && (
                              <>
                                <span>·</span>
                                <span className="font-mono text-[var(--qems-accent)]">
                                  {ver.formatScore}/100
                                </span>
                              </>
                            )}
                          </p>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() =>
                          onPickTreeVersion({
                            standardId: evidence?.standardId,
                            criterionId: evidence?.criterionId,
                            evidenceId: evidence?.id,
                            versionId: ver.id,
                          })
                        }
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[var(--qems-accent)] rounded-lg hover:bg-[var(--qems-accent-hover)] shrink-0"
                      >
                        <FileEdit className="w-3.5 h-3.5" />
                        Điều chỉnh nội dung
                      </button>
                    </div>
                  );
                })}
                {currentVersions.length > 4 && (
                  <button
                    type="button"
                    onClick={() => setTreePickerOpen(true)}
                    className="w-full px-4 py-2 text-xs font-medium text-[var(--qems-accent)] hover:bg-[var(--qems-accent-soft)]/50 text-center"
                  >
                    Xem tất cả {currentVersions.length} phiên bản hoặc chọn thư mục khác
                  </button>
                )}
              </div>
            )}
          </div>
        </section>
      )}

      {/* Lối vào (c): Nhập văn bản có sẵn từ máy */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--qems-text-primary)]">
              ({onPickTreeVersion ? "c" : "b"}) Nhập văn bản có sẵn từ máy (chế độ dựng lại)
            </h3>
            <p className="text-xs text-[var(--qems-text-muted)] mt-0.5">
              Tải lên .docx, .pdf có chữ hoặc .txt (tối đa 50 MB) để tách khối và chuẩn hóa thể thức NĐ 30.
            </p>
          </div>

          <div className="flex items-center gap-2 text-xs">
            <label
              htmlFor="nd30-import-doctype"
              className="text-[var(--qems-text-muted)]"
            >
              Loại đích:
            </label>
            <select
              id="nd30-import-doctype"
              value={importDocType}
              onChange={(e) => setImportDocType(e.target.value)}
              className="h-8 px-2.5 text-xs bg-[var(--qems-bg-surface)] text-[var(--qems-text-primary)] border border-[var(--qems-border)] rounded-lg"
            >
              {ND30_DOC_TYPES.map((dt) => (
                <option key={dt.code} value={dt.code}>
                  {dt.name} ({dt.abbreviation})
                </option>
              ))}
            </select>
          </div>
        </div>

        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            const dropped = e.dataTransfer?.files?.[0];
            if (dropped) handleImportFile(dropped);
          }}
          className={`rounded-xl border-2 border-dashed p-6 text-center transition-colors ${
            dragging
              ? "border-[var(--qems-accent)] bg-[var(--qems-accent-soft)]"
              : "border-[var(--qems-border-strong)] bg-[var(--qems-bg-subtle)]"
          }`}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept=".docx,.pdf,.txt"
            onChange={(e) => handleImportFile(e.target.files?.[0])}
            className="hidden"
            aria-label="Chọn tệp văn bản có sẵn để dựng lại"
          />

          <div className="flex flex-col items-center gap-2">
            {importing ? (
              <Loader2 className="w-7 h-7 animate-spin text-[var(--qems-accent)]" />
            ) : (
              <FileUp className="w-7 h-7 text-[var(--qems-accent)]" />
            )}
            <p className="text-xs font-semibold text-[var(--qems-text-primary)]">
              {importing
                ? "Đang phân tích cấu trúc văn bản trên máy chủ nội bộ..."
                : "Kéo-thả tệp .docx, .pdf (có chữ) hoặc .txt vào đây"}
            </p>
            <p className="text-[11px] text-[var(--qems-text-muted)]">
              Giới hạn tối đa 50 MB · Chuyển sang Bước ② ở chế độ dựng lại
            </p>
            <button
              type="button"
              disabled={importing}
              onClick={() => fileInputRef.current?.click()}
              className="mt-1 inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-[var(--qems-accent)] bg-[var(--qems-bg-surface)] border border-[var(--qems-accent-border)] rounded-lg hover:bg-[var(--qems-accent-soft)] disabled:opacity-50"
            >
              Chọn tệp từ máy
            </button>
          </div>
        </div>

        {importError && (
          <div
            role="alert"
            className="rounded-lg border border-red-200 bg-red-50 dark:bg-red-950/30 dark:border-red-900 px-3.5 py-2.5 flex items-center gap-2 text-xs text-red-700 dark:text-red-300"
          >
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{importError}</span>
          </div>
        )}
      </section>

      <TreeDocPickerModal
        open={treePickerOpen}
        currentEvidenceId={evidence?.id}
        onClose={() => setTreePickerOpen(false)}
        onPick={(picked) => onPickTreeVersion?.(picked)}
      />
    </div>
  );
}

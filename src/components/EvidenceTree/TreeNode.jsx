import React from "react";
import { ChevronDown, ChevronRight, FileText, Upload } from "lucide-react";
import StatusDot, { STATUS_CONFIG } from "./StatusDot";

function formatCompactSize(bytes) {
  if (!bytes || bytes <= 0) return "0 KB";
  if (bytes < 1024 * 1024) return `${Math.max(0.1, bytes / 1024).toFixed(bytes < 10240 ? 1 : 0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function HighlightMatch({ text, query }) {
  if (!query || !query.trim()) return text;
  const escaped = query.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const regex = new RegExp(`(${escaped})`, "gi");
  const parts = String(text).split(regex);
  return parts.map((part, idx) =>
    part.toLowerCase() === query.trim().toLowerCase() ? (
      <mark key={idx} className="bg-[#FEF08A] text-[#1F2937] rounded px-0.5">
        {part}
      </mark>
    ) : (
      <React.Fragment key={idx}>{part}</React.Fragment>
    )
  );
}

export default function TreeNode({
  node,
  query,
  isSelected,
  isFocused,
  onClick,
  onToggleExpand,
  onHoverStart,
  onHoverEnd,
  style,
}) {
  const focusRing = isFocused ? "ring-1 ring-inset ring-[var(--qems-accent)]/50" : "";

  if (node.type === "standard") {
    return (
      <div style={style} className="px-1.5 flex items-center" role="treeitem" aria-expanded={node.isOpen}>
        <button
          type="button"
          tabIndex={-1}
          onClick={() => onClick(node)}
          title={`${node.code}: ${node.name}`}
          className={`w-full h-9 flex items-center gap-1.5 px-2 rounded-lg text-left hover:bg-[var(--qems-bg-hover)] transition-colors ${focusRing}`}
        >
          {node.isOpen ? (
            <ChevronDown className="w-3.5 h-3.5 text-[var(--qems-text-muted)] shrink-0" />
          ) : (
            <ChevronRight className="w-3.5 h-3.5 text-[var(--qems-text-muted)] shrink-0" />
          )}
          <span className="text-xs font-semibold text-[var(--qems-text-primary)] truncate flex-1">
            <HighlightMatch text={`${node.code}: ${node.name}`} query={query} />
          </span>
          <span className="text-[11px] font-mono tabular-nums text-[var(--qems-text-muted)] bg-[var(--qems-bg-subtle)] border border-[var(--qems-border)] rounded px-1.5 py-0.5 shrink-0">
            {node.evidenceCount}
          </span>
        </button>
      </div>
    );
  }

  if (node.type === "criterion") {
    return (
      <div style={style} className="pl-4 pr-1.5 flex items-center" role="treeitem" aria-expanded={node.isOpen}>
        <button
          type="button"
          tabIndex={-1}
          onClick={() => onClick(node)}
          title={`Tiêu chí ${node.code}: ${node.name}`}
          className={`w-full h-8 flex items-center gap-1.5 px-2 rounded-md text-left hover:bg-[var(--qems-bg-hover)] border-l border-[var(--qems-border)] transition-colors ${focusRing}`}
        >
          {node.isOpen ? (
            <ChevronDown className="w-3 h-3 text-[var(--qems-text-faint)] shrink-0" />
          ) : (
            <ChevronRight className="w-3 h-3 text-[var(--qems-text-faint)] shrink-0" />
          )}
          <span className="text-xs font-medium text-[var(--qems-text-secondary)] truncate flex-1">
            <HighlightMatch text={`Tiêu chí ${node.code}`} query={query} />
          </span>
          <span className="text-[11px] font-mono tabular-nums text-[var(--qems-text-muted)] shrink-0">
            {node.evidenceCount}
          </span>
        </button>
      </div>
    );
  }

  if (node.type === "file") {
    const isPdf =
      node.mimeType === "application/pdf" ||
      String(node.fileName || "").toLowerCase().endsWith(".pdf");
    const isUpload = node.source === "UPLOAD";
    const fileTitle = `${node.fileName}\nv${node.versionNo} · ${(node.languageCode || "vi").toUpperCase()} · ${formatCompactSize(node.sizeBytes)}${isUpload ? " · Tải lên từ ngoài" : ""}`;

    return (
      <div
        style={style}
        className="pl-11 pr-1.5 flex items-center"
        role="treeitem"
        aria-selected={isSelected}
      >
        <button
          type="button"
          tabIndex={-1}
          onClick={() => onClick(node)}
          onMouseEnter={(e) => onHoverStart?.(node, e.currentTarget.getBoundingClientRect())}
          onMouseLeave={() => onHoverEnd?.()}
          title={fileTitle}
          className={`w-full h-9 flex items-center gap-2 px-2 rounded-r-md text-left border-l transition-colors ${
            isSelected
              ? "bg-[var(--qems-accent-soft)] border-l-[var(--qems-accent)] text-[var(--qems-accent)]"
              : "border-l-[var(--qems-border)] hover:bg-[var(--qems-bg-hover)] text-[var(--qems-text-secondary)]"
          } ${focusRing}`}
        >
          <FileText
            className={`w-3.5 h-3.5 shrink-0 ${
              isPdf ? "text-[#DC2626]" : "text-[#2563EB]"
            }`}
          />
          <span className="min-w-0 flex-1">
            <span
              className={`block text-[11px] font-medium leading-tight truncate ${
                isSelected ? "text-[var(--qems-accent)]" : "text-[var(--qems-text-primary)]"
              }`}
            >
              <HighlightMatch text={node.fileName} query={query} />
            </span>
            <span className="flex items-center gap-1.5 text-[10px] text-[var(--qems-text-muted)] leading-tight mt-0.5 truncate">
              <span className="font-mono tabular-nums">v{node.versionNo}</span>
              <span>·</span>
              <span>{(node.languageCode || "vi").toUpperCase()}</span>
              <span>·</span>
              <span className="tabular-nums">{formatCompactSize(node.sizeBytes)}</span>
              {isUpload && (
                <span className="inline-flex items-center gap-0.5 text-[10px] font-medium text-[#047857] dark:text-[#34D399]">
                  <Upload className="w-2.5 h-2.5" />
                  Tải lên
                </span>
              )}
            </span>
          </span>
        </button>
      </div>
    );
  }

  const statusMeta = STATUS_CONFIG[node.status] || STATUS_CONFIG.EMPTY;
  const fileCount = typeof node.fileCount === "number" ? node.fileCount : 0;
  const uploadedCount = typeof node.uploadedCount === "number" ? node.uploadedCount : 0;
  const hasFiles = fileCount > 0;
  const nativeTitle = [
    `${node.code} — ${node.title}`,
    `Phụ trách: ${node.assignee_name}`,
    `Trạng thái: ${statusMeta.label}`,
    hasFiles
      ? `Tệp lưu trữ: ${fileCount}${uploadedCount > 0 ? ` (${uploadedCount} tải lên)` : ""}`
      : null,
  ]
    .filter(Boolean)
    .join("\n");

  return (
    <div
      style={style}
      className="pl-7 pr-1.5 flex items-center"
      role="treeitem"
      aria-selected={isSelected}
      aria-expanded={hasFiles ? node.isOpen : undefined}
    >
      <div
        onMouseEnter={(e) => onHoverStart?.(node, e.currentTarget.getBoundingClientRect())}
        onMouseLeave={() => onHoverEnd?.()}
        title={nativeTitle}
        className={`w-full h-10 flex items-center gap-1 pr-1.5 rounded-r-lg border-l-2 transition-colors ${
          isSelected
            ? "bg-[var(--qems-accent-soft)] border-l-[var(--qems-accent)] text-[var(--qems-accent)]"
            : "border-l-transparent hover:bg-[var(--qems-bg-hover)] text-[var(--qems-text-primary)]"
        } ${focusRing}`}
      >
        {hasFiles ? (
          <button
            type="button"
            tabIndex={-1}
            aria-label={
              node.isOpen ? `Thu gọn tệp của ${node.code}` : `Mở rộng tệp của ${node.code}`
            }
            onClick={(e) => {
              e.stopPropagation();
              onToggleExpand?.(node.id);
            }}
            className="p-0.5 ml-0.5 rounded text-[var(--qems-text-faint)] hover:text-[var(--qems-text-primary)] hover:bg-black/5 shrink-0"
          >
            {node.isOpen ? (
              <ChevronDown className="w-3 h-3" />
            ) : (
              <ChevronRight className="w-3 h-3" />
            )}
          </button>
        ) : (
          <span className="w-2 shrink-0" aria-hidden="true" />
        )}

        <button
          type="button"
          tabIndex={-1}
          onClick={() => onClick(node)}
          className="flex-1 min-w-0 h-full flex items-center gap-2 text-left py-1"
        >
          <StatusDot status={node.status} />
          <span className="min-w-0 flex-1">
            <span
              className={`block font-mono text-xs font-semibold leading-tight truncate ${
                isSelected ? "text-[var(--qems-accent)]" : "text-[var(--qems-text-primary)]"
              }`}
            >
              <HighlightMatch text={node.code} query={query} />
            </span>
            <span className="block text-[11px] text-[var(--qems-text-muted)] truncate leading-tight mt-0.5">
              <HighlightMatch text={node.title} query={query} />
            </span>
          </span>
          {hasFiles && (
            <span
              title={
                uploadedCount > 0
                  ? `${fileCount} tệp (${uploadedCount} tải lên từ ngoài)`
                  : `${fileCount} tệp phiên bản`
              }
              className={`text-[10px] font-mono tabular-nums px-1.5 py-0.5 rounded shrink-0 border ${
                node.hasUploaded || uploadedCount > 0
                  ? "bg-[#ECFDF5] text-[#047857] border-[#A7F3D0] dark:bg-[#064E3B]/40 dark:text-[#6EE7B7] dark:border-[#047857]"
                  : "bg-[var(--qems-bg-subtle)] text-[var(--qems-text-muted)] border-[var(--qems-border)]"
              }`}
            >
              {fileCount}
            </span>
          )}
        </button>
      </div>
    </div>
  );
}

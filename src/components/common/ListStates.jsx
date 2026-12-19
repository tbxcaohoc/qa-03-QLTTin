import React from "react";
import { AlertCircle, FolderOpen, RefreshCw } from "lucide-react";

export function SkeletonRows({ rows = 5, compact = false }) {
  return (
    <div className="space-y-2.5 p-3" aria-busy="true" aria-label="Đang tải dữ liệu">
      {Array.from({ length: rows }).map((_, idx) => (
        <div
          key={idx}
          className={`animate-pulse rounded-lg bg-[var(--qems-border)]/70 ${
            compact ? "h-8" : "h-11"
          }`}
        />
      ))}
    </div>
  );
}

export function EmptyState({
  title = "Chưa có dữ liệu",
  description = "Không tìm thấy mục nào phù hợp với điều kiện hiện tại.",
  actionLabel,
  onAction,
}) {
  return (
    <div className="flex flex-col items-center justify-center text-center py-10 px-6">
      <div className="w-12 h-12 rounded-xl bg-[var(--qems-accent-soft)] text-[var(--qems-accent)] flex items-center justify-center mb-3">
        <FolderOpen className="w-6 h-6" />
      </div>
      <p className="text-sm font-semibold text-[var(--qems-text-primary)]">{title}</p>
      <p className="text-xs text-[var(--qems-text-muted)] mt-1 max-w-xs">{description}</p>
      {actionLabel && typeof onAction === "function" && (
        <button
          type="button"
          onClick={onAction}
          className="mt-4 px-4 py-2 text-xs font-medium text-white bg-[var(--qems-accent)] rounded-lg hover:bg-[var(--qems-accent-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--qems-accent)] transition-colors"
        >
          {actionLabel}
        </button>
      )}
    </div>
  );
}

export function ErrorState({
  message = "Đã xảy ra lỗi khi tải dữ liệu.",
  onRetry,
}) {
  return (
    <div className="flex flex-col items-center justify-center text-center py-10 px-6">
      <div className="w-12 h-12 rounded-xl bg-[#FEE2E2] dark:bg-red-950/50 text-[var(--qems-danger)] flex items-center justify-center mb-3">
        <AlertCircle className="w-6 h-6" />
      </div>
      <p className="text-sm font-semibold text-[var(--qems-text-primary)]">Không thể tải dữ liệu</p>
      <p className="text-xs text-[var(--qems-text-muted)] mt-1 max-w-xs">{message}</p>
      {typeof onRetry === "function" && (
        <button
          type="button"
          onClick={onRetry}
          className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-[var(--qems-text-primary)] bg-[var(--qems-bg-surface)] border border-[var(--qems-border)] rounded-lg hover:bg-[var(--qems-bg-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--qems-accent)] transition-colors"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          Thử lại
        </button>
      )}
    </div>
  );
}

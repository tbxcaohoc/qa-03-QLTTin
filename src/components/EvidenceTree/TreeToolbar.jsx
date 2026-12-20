import React from "react";
import { Link } from "react-router-dom";
import { ChevronLeft, FolderArchive, X } from "lucide-react";

export default function TreeToolbar({
  totalCount = 0,
  onExpandAll,
  onCollapseAll,
  onToggleCollapse,
  isDrawer = false,
}) {
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <h2 className="text-sm font-semibold text-[var(--qems-text-primary)] truncate">
            Cây minh chứng
          </h2>
          <span className="text-[11px] font-mono tabular-nums text-[var(--qems-text-muted)] bg-[var(--qems-bg-subtle)] border border-[var(--qems-border)] rounded px-1.5 py-0.5 shrink-0">
            {totalCount}
          </span>
        </div>
        <div className="flex items-center gap-0.5 shrink-0">
          <Link
            to="/kho-vat-ly"
            title="Mở Kho vật lý & sao lưu tệp minh chứng"
            aria-label="Mở Kho vật lý"
            className="p-1 rounded-md text-[var(--qems-text-muted)] hover:text-[var(--qems-accent)] hover:bg-[var(--qems-accent-soft)] transition-colors"
          >
            <FolderArchive className="w-4 h-4" />
          </Link>
          <button
            type="button"
            onClick={onToggleCollapse}
            title={isDrawer ? "Đóng Cây minh chứng" : "Thu gọn Cây minh chứng"}
            aria-label={isDrawer ? "Đóng Cây minh chứng" : "Thu gọn Cây minh chứng"}
            className="p-1 rounded-md text-[var(--qems-text-muted)] hover:text-[var(--qems-text-primary)] hover:bg-[var(--qems-bg-hover)] transition-colors"
          >
            {isDrawer ? <X className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
          </button>
        </div>
      </div>

      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={onExpandAll}
          className="flex-1 text-xs font-medium text-[var(--qems-text-primary)] bg-[var(--qems-bg-subtle)] hover:bg-[var(--qems-accent-soft)] hover:text-[var(--qems-accent)] border border-[var(--qems-border)] rounded-md px-2 py-1 transition-colors"
        >
          ▾ Mở rộng hết
        </button>
        <button
          type="button"
          onClick={onCollapseAll}
          className="flex-1 text-xs font-medium text-[var(--qems-text-primary)] bg-[var(--qems-bg-subtle)] hover:bg-[var(--qems-accent-soft)] hover:text-[var(--qems-accent)] border border-[var(--qems-border)] rounded-md px-2 py-1 transition-colors"
        >
          ▸ Thu gọn hết
        </button>
      </div>
    </div>
  );
}

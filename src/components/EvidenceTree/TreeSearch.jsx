import React, { useEffect } from "react";
import { Search, X } from "lucide-react";

export const QUICK_FILTER_CHIPS = [
  { key: "ALL", label: "Tất cả" },
  { key: "DRAFT", label: "Đang soạn" },
  { key: "SUBMITTED", label: "Chờ duyệt" },
  { key: "APPROVED", label: "Đã duyệt" },
  { key: "REJECTED", label: "Bị trả lại" },
  { key: "EMPTY", label: "Chưa có hồ sơ" },
];

export default function TreeSearch({
  searchInputRef,
  value,
  onChange,
  onDebouncedChange,
  statusFilter,
  onStatusFilterChange,
}) {
  useEffect(() => {
    const timer = window.setTimeout(() => {
      onDebouncedChange?.(value);
    }, 250);
    return () => window.clearTimeout(timer);
  }, [value, onDebouncedChange]);

  return (
    <div className="space-y-2">
      <div className="relative">
        <Search className="w-3.5 h-3.5 text-[var(--qems-text-faint)] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          ref={searchInputRef}
          type="text"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder="Tìm nhanh mã / tên..."
          aria-label="Tìm nhanh mã hoặc tên minh chứng"
          className="w-full h-8 pl-8 pr-7 text-xs text-[var(--qems-text-primary)] bg-[var(--qems-bg-subtle)] border border-[var(--qems-border)] rounded-lg placeholder:text-[var(--qems-text-faint)] focus:outline-none focus:bg-[var(--qems-bg-surface)] focus:border-[var(--qems-accent)] focus:ring-2 focus:ring-[var(--qems-accent)]/15 transition-colors"
        />
        {value ? (
          <button
            type="button"
            onClick={() => onChange("")}
            aria-label="Xóa từ khóa tìm kiếm"
            className="absolute right-2 top-1/2 -translate-y-1/2 text-[var(--qems-text-muted)] hover:text-[var(--qems-text-primary)]"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        ) : (
          <kbd className="absolute right-2 top-1/2 -translate-y-1/2 text-[10px] font-mono text-[var(--qems-text-faint)] bg-[var(--qems-bg-surface)] border border-[var(--qems-border)] rounded px-1">
            /
          </kbd>
        )}
      </div>

      {/* Lọc nhanh theo trạng thái */}
      <div className="flex flex-wrap gap-1" role="group" aria-label="Lọc nhanh trạng thái minh chứng">
        {QUICK_FILTER_CHIPS.map((chip) => {
          const active = statusFilter === chip.key;
          return (
            <button
              key={chip.key}
              type="button"
              onClick={() => onStatusFilterChange(chip.key)}
              className={`px-2 py-0.5 rounded-md text-[11px] font-medium border transition-colors ${
                active
                  ? "bg-[var(--qems-accent-soft)] text-[var(--qems-accent)] border-[var(--qems-accent-border)]"
                  : "bg-[var(--qems-bg-surface)] text-[var(--qems-text-muted)] border-[var(--qems-border)] hover:bg-[var(--qems-bg-hover)] hover:text-[var(--qems-text-primary)]"
              }`}
            >
              {chip.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

import React from "react";

export const STATUS_CONFIG = {
  EMPTY: {
    code: "EMPTY",
    label: "Chưa có hồ sơ",
    dotClass: "bg-[#9CA3AF]",
    textClass: "text-[#4B5563]",
  },
  DRAFT: {
    code: "DRAFT",
    label: "Đang soạn",
    dotClass: "bg-[#2563EB]",
    textClass: "text-[#1D4ED8]",
  },
  SUBMITTED: {
    code: "SUBMITTED",
    label: "Chờ duyệt",
    dotClass: "bg-[#D97706]",
    textClass: "text-[#B45309]",
  },
  APPROVED: {
    code: "APPROVED",
    label: "Đã duyệt",
    dotClass: "bg-[#16A34A]",
    textClass: "text-[#15803D]",
  },
  REJECTED: {
    code: "REJECTED",
    label: "Bị trả lại",
    dotClass: "bg-[#DC2626]",
    textClass: "text-[#B91C1C]",
  },
  SUPERSEDED: {
    code: "SUPERSEDED",
    label: "Đã thay thế",
    dotClass: "bg-[#6B7280]",
    textClass: "text-[#4B5563]",
  },
};

export default function StatusDot({ status = "EMPTY", showLabel = false, className = "" }) {
  const cfg = STATUS_CONFIG[status] || STATUS_CONFIG.EMPTY;
  return (
    <span className={`inline-flex items-center gap-1.5 ${className}`}>
      <span
        className={`w-2 h-2 rounded-full shrink-0 ${cfg.dotClass}`}
        aria-label={cfg.label}
        title={cfg.label}
      />
      {showLabel && (
        <span className={`text-xs font-medium ${cfg.textClass}`}>{cfg.label}</span>
      )}
    </span>
  );
}

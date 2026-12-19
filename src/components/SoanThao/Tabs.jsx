import React from "react";
import { Edit3, FilePlus2, History, Upload } from "lucide-react";

export const SOAN_THAO_TABS = [
  { id: "template", label: "Soạn thảo", icon: FilePlus2 },
  { id: "editor", label: "Biên tập", icon: Edit3 },
  { id: "upload", label: "Tải lên từ ngoài", icon: Upload },
  { id: "history", label: "Lịch sử phiên bản", icon: History },
];

export default function Tabs({ activeTab, onChange, versionCount = 0 }) {
  return (
    <div
      className="border-b border-[var(--qems-border)] flex items-center gap-1 overflow-x-auto"
      role="tablist"
      aria-label="Các chức năng soạn thảo minh chứng"
    >
      {SOAN_THAO_TABS.map((tab) => {
        const Icon = tab.icon;
        const isActive = activeTab === tab.id;
        return (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={isActive}
            onClick={() => onChange(tab.id)}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-semibold border-b-2 whitespace-nowrap transition-colors ${
              isActive
                ? "border-[var(--qems-accent)] text-[var(--qems-accent)]"
                : "border-transparent text-[var(--qems-text-muted)] hover:text-[var(--qems-text-primary)]"
            }`}
          >
            <Icon className="w-3.5 h-3.5" />
            <span>{tab.label}</span>
            {tab.id === "history" && (
              <span className="font-mono text-[11px] px-1.5 py-0.2 rounded bg-[var(--qems-bg-subtle)] border border-[var(--qems-border)] text-[var(--qems-text-muted)]">
                {versionCount}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

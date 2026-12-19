import React from "react";
import { useSearchParams } from "react-router-dom";
import { ClipboardCheck, History } from "lucide-react";
import ApprovalLogTable from "../components/PheDuyet/ApprovalLogTable";
import AuditLogTable from "../components/PheDuyet/AuditLogTable";

export default function PheDuyetLogPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const activeTab = searchParams.get("tab") === "logs" ? "logs" : "queue";

  const setTab = (tab) => {
    const next = new URLSearchParams(searchParams);
    next.set("tab", tab);
    setSearchParams(next, { replace: true });
  };

  return (
    <div className="space-y-4">
      <div
        className="border-b border-[var(--qems-border)] flex items-center gap-1"
        role="tablist"
        aria-label="Phê duyệt và Nhật ký"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "queue"}
          onClick={() => setTab("queue")}
          className={`inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold border-b-2 transition-colors ${
            activeTab === "queue"
              ? "border-[var(--qems-accent)] text-[var(--qems-accent)]"
              : "border-transparent text-[var(--qems-text-muted)] hover:text-[var(--qems-text-primary)]"
          }`}
        >
          <ClipboardCheck className="w-3.5 h-3.5" />
          Hàng chờ duyệt
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "logs"}
          onClick={() => setTab("logs")}
          className={`inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold border-b-2 transition-colors ${
            activeTab === "logs"
              ? "border-[var(--qems-accent)] text-[var(--qems-accent)]"
              : "border-transparent text-[var(--qems-text-muted)] hover:text-[var(--qems-text-primary)]"
          }`}
        >
          <History className="w-3.5 h-3.5" />
          Nhật ký
        </button>
      </div>

      {activeTab === "queue" ? <ApprovalLogTable /> : <AuditLogTable />}
    </div>
  );
}

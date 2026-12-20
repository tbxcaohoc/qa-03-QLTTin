import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Code2,
  Download,
  Search,
  X,
} from "lucide-react";
import { fetchAuditLogs, isRequestCanceled } from "../../api/evidenceService";
import { useQemsStore } from "../../store/useQemsStore";
import { EmptyState, ErrorState, SkeletonRows } from "../common/ListStates";

const PAGE_SIZE = 20;

const ACTION_OPTIONS = [
  { value: "ALL", label: "Tất cả thao tác" },
  { value: "GENERATE_FROM_TEMPLATE", label: "GENERATE_FROM_TEMPLATE — Tạo từ mẫu" },
  { value: "UPLOAD_EVIDENCE", label: "UPLOAD_EVIDENCE — Tải lên ngoài" },
  { value: "EDIT_SAVE", label: "EDIT_SAVE — Lưu biên tập" },
  { value: "SUBMIT", label: "SUBMIT — Gửi duyệt" },
  { value: "APPROVE", label: "APPROVE — Phê duyệt" },
  { value: "REJECT", label: "REJECT — Trả lại" },
  { value: "REPLACE", label: "REPLACE — Thay thế hồ sơ" },
  { value: "DOWNLOAD", label: "DOWNLOAD — Tải xuống" },
];

const ACTION_BADGE_CLASS = {
  GENERATE_FROM_TEMPLATE: "bg-[#EAF1FF] text-[#1D4ED8] border-[#BFDBFE]",
  UPLOAD_EVIDENCE: "bg-[#EEF2FF] text-[#4338CA] border-[#C7D2FE]",
  EDIT_SAVE: "bg-[#E0F2FE] text-[#0369A1] border-[#BAE6FD]",
  SUBMIT: "bg-[#FEF3C7] text-[#B45309] border-[#FDE68A]",
  APPROVE: "bg-[#DCFCE7] text-[#15803D] border-[#BBF7D0]",
  REJECT: "bg-[#FEE2E2] text-[#B91C1C] border-[#FECACA]",
  REPLACE: "bg-[#F3E8FF] text-[#7E22CE] border-[#E9D5FF]",
  DOWNLOAD: "bg-[#F3F4F6] text-[#374151] border-[#D1D5DB]",
};

function formatDateTime(iso) {
  if (!iso) return "—";
  try {
    return new Intl.DateTimeFormat("vi-VN", {
      timeZone: "Asia/Ho_Chi_Minh",
      dateStyle: "short",
      timeStyle: "medium",
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

function escapeCsv(val) {
  const str = String(val ?? "");
  return `"${str.replace(/"/g, '""')}"`;
}

export default function AuditLogTable() {
  const dataVersion = useQemsStore((s) => s.dataVersion);
  const addToast = useQemsStore((s) => s.addToast);

  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [actionFilter, setActionFilter] = useState("ALL");
  const [page, setPage] = useState(1);
  const [selectedLog, setSelectedLog] = useState(null);

  const activeControllerRef = useRef(null);

  const loadLogs = useCallback(async (externalSignal) => {
    let localController = null;
    if (!externalSignal) {
      activeControllerRef.current?.abort();
      localController = new AbortController();
      activeControllerRef.current = localController;
    }
    const signal = externalSignal || localController?.signal;

    setLoading(true);
    setError("");
    try {
      const data = await fetchAuditLogs({}, { signal });
      if (signal?.aborted) return;
      setLogs(data);
    } catch (err) {
      if (isRequestCanceled(err)) return;
      setError(err?.message || "Không thể tải nhật ký kiểm toán.");
    } finally {
      if (!signal?.aborted) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    activeControllerRef.current = controller;
    loadLogs(controller.signal);
    return () => {
      controller.abort();
    };
  }, [loadLogs, dataVersion]);

  useEffect(() => {
    if (!selectedLog) return undefined;
    const onEsc = () => setSelectedLog(null);
    window.addEventListener("qems:escape", onEsc);
    return () => window.removeEventListener("qems:escape", onEsc);
  }, [selectedLog]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return logs.filter((log) => {
      if (actionFilter !== "ALL" && log.action !== actionFilter) return false;
      if (!q) return true;
      return (
        (log.evidenceCode || "").toLowerCase().includes(q) ||
        (log.actorName || "").toLowerCase().includes(q) ||
        (log.action || "").toLowerCase().includes(q) ||
        (log.actionLabel || "").toLowerCase().includes(q)
      );
    });
  }, [logs, search, actionFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageLogs = useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE;
    return filtered.slice(start, start + PAGE_SIZE);
  }, [filtered, safePage]);

  useEffect(() => {
    setPage(1);
  }, [search, actionFilter]);

  const handleExportCsv = () => {
    const headers = [
      "Thời điểm",
      "Người thực hiện",
      "Thao tác",
      "Mô tả thao tác",
      "Mã MC",
      "Phiên bản",
      "old_values",
      "new_values",
    ];
    const lines = [
      headers.map(escapeCsv).join(","),
      ...filtered.map((item) => {
        const verNo =
          item.versionNo || item.newValues?.version_no || item.newValues?.new_version_no || "";
        return [
          formatDateTime(item.createdAt),
          item.actorName,
          item.action,
          item.actionLabel,
          item.evidenceCode,
          verNo ? `v${verNo}` : "",
          JSON.stringify(item.oldValues || {}),
          JSON.stringify(item.newValues || {}),
        ]
          .map(escapeCsv)
          .join(",");
      }),
    ];
    // Thêm BOM UTF-8 để Excel mở tiếng Việt có dấu chuẩn
    const blob = new Blob(["\uFEFF" + lines.join("\n")], {
      type: "text/csv;charset=utf-8;",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `QEMS_NhatKyKiemToan_${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);

    addToast({
      type: "success",
      title: "Đã xuất tệp CSV",
      message: `Xuất thành công ${filtered.length} dòng nhật ký kiểm toán.`,
    });
  };

  return (
    <div className="space-y-3.5">
      {/* Thanh lọc & Xuất CSV */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2 flex-1 min-w-0">
          <div className="relative w-full sm:w-64">
            <Search className="w-3.5 h-3.5 text-[var(--qems-text-faint)] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Tìm Mã MC, người thực hiện..."
              className="w-full h-9 pl-8 pr-3 text-xs text-[var(--qems-text-primary)] bg-[var(--qems-bg-subtle)] border border-[var(--qems-border)] rounded-lg focus:outline-none focus:bg-[var(--qems-bg-surface)] focus:border-[var(--qems-accent)]"
            />
          </div>

          <select
            aria-label="Lọc theo mã thao tác"
            value={actionFilter}
            onChange={(e) => setActionFilter(e.target.value)}
            className="h-9 px-3 text-xs text-[var(--qems-text-primary)] bg-[var(--qems-bg-surface)] border border-[var(--qems-border)] rounded-lg focus:outline-none focus:border-[var(--qems-accent)]"
          >
            {ACTION_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        <button
          type="button"
          disabled={filtered.length === 0}
          onClick={handleExportCsv}
          className="h-9 inline-flex items-center gap-1.5 px-3.5 text-xs font-semibold text-[var(--qems-text-primary)] bg-[var(--qems-bg-surface)] border border-[var(--qems-border)] rounded-lg hover:bg-[var(--qems-accent-soft)] hover:text-[var(--qems-accent)] hover:border-[var(--qems-accent-border)] disabled:opacity-45 transition-colors"
        >
          <Download className="w-3.5 h-3.5" />
          Xuất CSV ({filtered.length})
        </button>
      </div>

      {/* Bảng Nhật ký */}
      {loading ? (
        <SkeletonRows rows={6} />
      ) : error ? (
        <ErrorState message={error} onRetry={() => loadLogs()} />
      ) : filtered.length === 0 ? (
        <EmptyState
          title="Không có dòng nhật ký phù hợp"
          description="Thử chọn lại loại thao tác hoặc xóa từ khóa tìm kiếm."
          actionLabel="Đặt lại bộ lọc"
          onAction={() => {
            setSearch("");
            setActionFilter("ALL");
          }}
        />
      ) : (
        <>
          <div className="overflow-x-auto border border-[var(--qems-border)] rounded-xl">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-[var(--qems-bg-subtle)] border-b border-[var(--qems-border)] text-xs font-semibold text-[var(--qems-text-muted)]">
                  <th className="py-2.5 px-3 whitespace-nowrap">Thời điểm</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">Người thực hiện</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">Thao tác</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">Đối tượng (Mã MC · Phiên bản)</th>
                  <th className="py-2.5 px-3 text-right whitespace-nowrap">Thay đổi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--qems-border)] text-xs">
                {pageLogs.map((log) => {
                  const badgeStyle =
                    ACTION_BADGE_CLASS[log.action] ||
                    "bg-[#F3F4F6] text-[#374151] border-[#E5E7EB]";
                  const verNo =
                    log.versionNo ||
                    log.newValues?.version_no ||
                    log.newValues?.new_version_no ||
                    null;

                  return (
                    <tr key={log.id} className="hover:bg-[var(--qems-bg-hover)]/70 transition-colors">
                      <td className="py-2.5 px-3 text-[var(--qems-text-muted)] tabular-nums whitespace-nowrap">
                        {formatDateTime(log.createdAt)}
                      </td>
                      <td className="py-2.5 px-3 font-medium text-[var(--qems-text-primary)] whitespace-nowrap">
                        {log.actorName}
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-md font-mono text-[11px] font-semibold border ${badgeStyle}`}
                        >
                          {log.action}
                        </span>
                        <span className="ml-2 text-[var(--qems-text-muted)]">{log.actionLabel}</span>
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <span className="font-mono font-bold text-[var(--qems-accent)]">
                          {log.evidenceCode}
                        </span>
                        {verNo && (
                          <span className="ml-1.5 font-mono text-[11px] px-1.5 py-0.5 rounded bg-[var(--qems-bg-subtle)] border border-[var(--qems-border)] text-[var(--qems-text-secondary)]">
                            v{verNo}
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => setSelectedLog(log)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium text-[var(--qems-text-primary)] bg-[var(--qems-bg-surface)] border border-[var(--qems-border)] hover:bg-[var(--qems-accent-soft)] hover:text-[var(--qems-accent)]"
                        >
                          <Code2 className="w-3.5 h-3.5" />
                          Xem thay đổi
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {totalPages > 1 && (
            <div className="flex items-center justify-between text-xs text-[var(--qems-text-muted)]">
              <span className="tabular-nums">
                Trang <strong className="text-[var(--qems-text-primary)]">{safePage}</strong> / {totalPages} (
                {filtered.length} bản ghi)
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={safePage <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="h-8 px-2.5 inline-flex items-center gap-1 rounded-lg border border-[var(--qems-border)] bg-[var(--qems-bg-surface)] text-[var(--qems-text-primary)] disabled:opacity-45"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                  Trước
                </button>
                <button
                  type="button"
                  disabled={safePage >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="h-8 px-2.5 inline-flex items-center gap-1 rounded-lg border border-[var(--qems-border)] bg-[var(--qems-bg-surface)] text-[var(--qems-text-primary)] disabled:opacity-45"
                >
                  Sau
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}
        </>
      )}

      {/* Modal so sánh JSON old_values / new_values gọn */}
      {selectedLog && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="So sánh old_values và new_values"
          onClick={() => setSelectedLog(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl bg-[var(--qems-bg-surface)] rounded-[12px] border border-[var(--qems-border)] shadow-xl overflow-hidden"
          >
            <div className="px-5 py-3.5 border-b border-[var(--qems-border)] flex items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-xs font-bold text-[var(--qems-accent)]">
                    {selectedLog.action}
                  </span>
                  <span className="text-xs text-[var(--qems-text-muted)]">·</span>
                  <span className="font-mono text-xs font-semibold text-[var(--qems-text-primary)]">
                    {selectedLog.evidenceCode}
                  </span>
                </div>
                <p className="text-xs text-[var(--qems-text-muted)] mt-0.5">
                  {selectedLog.actorName} · {formatDateTime(selectedLog.createdAt)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedLog(null)}
                aria-label="Đóng khung JSON"
                className="p-1.5 rounded-lg text-[var(--qems-text-muted)] hover:text-[var(--qems-text-primary)] hover:bg-[var(--qems-bg-hover)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 grid grid-cols-1 md:grid-cols-2 gap-3 bg-[var(--qems-bg-subtle)]">
              <div className="rounded-xl border border-[#FECACA] dark:border-red-900 bg-[var(--qems-bg-surface)] overflow-hidden">
                <div className="px-3 py-2 bg-[#FEF2F2] dark:bg-red-950/50 border-b border-[#FECACA] dark:border-red-900 text-xs font-mono font-semibold text-[#B91C1C] dark:text-red-300">
                  old_values
                </div>
                <pre className="p-3 text-xs font-mono text-[var(--qems-text-secondary)] overflow-x-auto leading-relaxed">
                  {JSON.stringify(selectedLog.oldValues || {}, null, 2)}
                </pre>
              </div>

              <div className="rounded-xl border border-[#BBF7D0] dark:border-emerald-900 bg-[var(--qems-bg-surface)] overflow-hidden">
                <div className="px-3 py-2 bg-[#F0FDF4] dark:bg-emerald-950/50 border-b border-[#BBF7D0] dark:border-emerald-900 text-xs font-mono font-semibold text-[#15803D] dark:text-emerald-300">
                  new_values
                </div>
                <pre className="p-3 text-xs font-mono text-[var(--qems-text-secondary)] overflow-x-auto leading-relaxed">
                  {JSON.stringify(selectedLog.newValues || {}, null, 2)}
                </pre>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

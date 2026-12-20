import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Eye,
  RotateCcw,
  Search,
  X,
  XCircle,
} from "lucide-react";
import {
  approveEvidence,
  batchApproveEvidences,
  fetchEvidences,
  isRequestCanceled,
  rejectEvidence,
} from "../../api/evidenceService";
import { useAuthStore } from "../../store/useAuthStore";
import { useContextStore } from "../../store/useContextStore";
import { useQemsStore } from "../../store/useQemsStore";
import { EmptyState, ErrorState, SkeletonRows } from "../common/ListStates";
import StatusBadge from "../common/StatusBadge";
import ApprovalPreviewDrawer from "./ApprovalPreviewDrawer";

const PAGE_SIZE = 20;

const STATUS_OPTIONS = [
  { value: "ALL", label: "Tất cả trạng thái" },
  { value: "SUBMITTED", label: "Chờ duyệt" },
  { value: "DRAFT", label: "Đang soạn" },
  { value: "APPROVED", label: "Đã duyệt" },
  { value: "REJECTED", label: "Bị trả lại" },
  { value: "EMPTY", label: "Chưa có hồ sơ" },
];

function formatDateShort(iso) {
  if (!iso) return "—";
  try {
    return new Intl.DateTimeFormat("vi-VN", {
      timeZone: "Asia/Ho_Chi_Minh",
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export default function ApprovalLogTable() {
  const standardSetId = useContextStore((s) => s.standardSetId);
  const programId = useContextStore((s) => s.programId);
  const currentRole = useAuthStore((s) => s.currentRole);
  const can = useAuthStore((s) => s.can);
  const dataVersion = useQemsStore((s) => s.dataVersion);
  const bumpDataVersion = useQemsStore((s) => s.bumpDataVersion);
  const addToast = useQemsStore((s) => s.addToast);
  const openConfirm = useQemsStore((s) => s.openConfirm);

  const canApprove = can("approve");
  const canReject = can("reject");

  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // Bộ lọc
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [assigneeFilter, setAssigneeFilter] = useState("ALL");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");

  // Sắp xếp & phân trang
  const [sortBy, setSortBy] = useState("code");
  const [sortDir, setSortDir] = useState("asc");
  const [page, setPage] = useState(1);

  // Chọn nhiều dòng & ngăn kéo xem trước
  const [selectedIds, setSelectedIds] = useState([]);
  const [drawerEvidence, setDrawerEvidence] = useState(null);
  const [batchBusy, setBatchBusy] = useState(false);

  const activeControllerRef = useRef(null);

  const loadRows = useCallback(
    async (externalSignal) => {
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
        const data = await fetchEvidences({ standardSetId, programId }, { signal });
        if (signal?.aborted) return;
        setRows(data);
        // Đồng bộ ngăn kéo nếu đang mở
        setDrawerEvidence((prev) =>
          prev ? data.find((item) => item.id === prev.id) || null : null
        );
      } catch (err) {
        if (isRequestCanceled(err)) return;
        setError(err?.message || "Không thể tải danh sách hàng chờ phê duyệt.");
      } finally {
        if (!signal?.aborted) {
          setLoading(false);
        }
      }
    },
    [standardSetId, programId]
  );

  useEffect(() => {
    const controller = new AbortController();
    activeControllerRef.current = controller;
    loadRows(controller.signal);
    return () => {
      controller.abort();
    };
  }, [loadRows, dataVersion]);

  const assigneeOptions = useMemo(() => {
    const set = new Set(rows.map((r) => r.assigneeName).filter(Boolean));
    return Array.from(set).sort((a, b) => a.localeCompare(b, "vi"));
  }, [rows]);

  const filteredAndSorted = useMemo(() => {
    const q = search.trim().toLowerCase();
    const fromTs = dateFrom ? new Date(`${dateFrom}T00:00:00`).getTime() : null;
    const toTs = dateTo ? new Date(`${dateTo}T23:59:59`).getTime() : null;

    const filtered = rows.filter((ev) => {
      if (statusFilter !== "ALL" && ev.status !== statusFilter) return false;
      if (assigneeFilter !== "ALL" && ev.assigneeName !== assigneeFilter) return false;
      if (q) {
        const hit =
          ev.code.toLowerCase().includes(q) ||
          ev.title.toLowerCase().includes(q) ||
          ev.assigneeName.toLowerCase().includes(q);
        if (!hit) return false;
      }
      if (fromTs || toTs) {
        const ts = new Date(ev.submittedAt || ev.updatedAt || 0).getTime();
        if (fromTs && ts < fromTs) return false;
        if (toTs && ts > toTs) return false;
      }
      return true;
    });

    const sorted = [...filtered].sort((a, b) => {
      let va;
      let vb;
      if (sortBy === "versionNo") {
        va = a.versions?.[0]?.versionNo || 0;
        vb = b.versions?.[0]?.versionNo || 0;
        return sortDir === "asc" ? va - vb : vb - va;
      }
      if (sortBy === "submittedAt") {
        va = new Date(a.submittedAt || a.updatedAt || 0).getTime();
        vb = new Date(b.submittedAt || b.updatedAt || 0).getTime();
        return sortDir === "asc" ? va - vb : vb - va;
      }
      va = String(a[sortBy] || "");
      vb = String(b[sortBy] || "");
      const cmp = va.localeCompare(vb, "vi");
      return sortDir === "asc" ? cmp : -cmp;
    });

    return sorted;
  }, [rows, search, statusFilter, assigneeFilter, dateFrom, dateTo, sortBy, sortDir]);

  const totalPages = Math.max(1, Math.ceil(filteredAndSorted.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageRows = useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE;
    return filteredAndSorted.slice(start, start + PAGE_SIZE);
  }, [filteredAndSorted, safePage]);

  useEffect(() => {
    setPage(1);
  }, [search, statusFilter, assigneeFilter, dateFrom, dateTo, standardSetId]);

  const handleSort = (col) => {
    if (sortBy === col) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortBy(col);
      setSortDir("asc");
    }
  };

  const renderSortIcon = (col) => {
    if (sortBy !== col) return <ArrowUpDown className="w-3 h-3 text-[#9CA3AF]" />;
    return sortDir === "asc" ? (
      <ArrowUp className="w-3 h-3 text-[#2563EB]" />
    ) : (
      <ArrowDown className="w-3 h-3 text-[#2563EB]" />
    );
  };

  const toggleSelectRow = (evId) => {
    setSelectedIds((prev) =>
      prev.includes(evId) ? prev.filter((id) => id !== evId) : [...prev, evId]
    );
  };

  const pageSubmittedIds = pageRows
    .filter((r) => r.status === "SUBMITTED")
    .map((r) => r.id);
  const allPageSelected =
    pageSubmittedIds.length > 0 &&
    pageSubmittedIds.every((id) => selectedIds.includes(id));

  const toggleSelectAllPage = () => {
    if (allPageSelected) {
      setSelectedIds((prev) => prev.filter((id) => !pageSubmittedIds.includes(id)));
    } else {
      setSelectedIds((prev) => Array.from(new Set([...prev, ...pageSubmittedIds])));
    }
  };

  const handleApproveOne = async (ev) => {
    const latest = ev.versions?.[0];
    if (!latest) return;
    try {
      await approveEvidence({
        evidenceId: ev.id,
        approvalEventId: ev.approvalEventId,
        versionId: latest.id,
        actorName: currentRole.userName,
      });
      setSelectedIds((prev) => prev.filter((id) => id !== ev.id));
      bumpDataVersion();
      addToast({
        type: "success",
        title: "Phê duyệt thành công",
        message: `Hồ sơ ${ev.code} (v${latest.versionNo}) đã trở thành phiên bản hiện hành.`,
      });
    } catch (err) {
      addToast({
        type: "error",
        title: "Phê duyệt thất bại",
        message: err?.message || "Vui lòng thử lại.",
      });
    }
  };

  const handleRejectOne = (ev) => {
    const latest = ev.versions?.[0];
    if (!latest) return;
    openConfirm({
      title: `Trả lại hồ sơ ${ev.code}?`,
      description:
        "Vui lòng nhập rõ lý do trả lại để người phụ trách bổ sung, chỉnh sửa và gửi duyệt lại.",
      confirmLabel: "Xác nhận trả lại",
      tone: "danger",
      requireReason: true,
      reasonLabel: "Lý do trả lại",
      reasonPlaceholder: "Ví dụ: Thiếu chữ ký xác nhận của Hội đồng Khoa ở trang cuối...",
      reasonError: "Bắt buộc nhập lý do trước khi trả lại hồ sơ.",
      onConfirm: async (reason) => {
        await rejectEvidence({
          evidenceId: ev.id,
          approvalEventId: ev.approvalEventId,
          versionId: latest.id,
          reason,
          actorName: currentRole.userName,
        });
        setSelectedIds((prev) => prev.filter((id) => id !== ev.id));
        bumpDataVersion();
        addToast({
          type: "info",
          title: "Đã trả lại hồ sơ",
          message: `Hồ sơ ${ev.code} đã chuyển về trạng thái Bị trả lại.`,
        });
      },
    });
  };

  const handleBatchApprove = () => {
    const targets = rows.filter(
      (r) => selectedIds.includes(r.id) && r.status === "SUBMITTED" && r.versions?.[0]
    );
    if (targets.length === 0) return;

    openConfirm({
      title: `Duyệt hàng loạt ${targets.length} hồ sơ minh chứng?`,
      description: `Tất cả ${targets.length} hồ sơ đang chọn ở trạng thái Chờ duyệt sẽ được phê duyệt làm phiên bản hiện hành và ghi vào nhật ký kiểm toán.`,
      confirmLabel: `Duyệt ${targets.length} hồ sơ`,
      tone: "primary",
      onConfirm: async () => {
        setBatchBusy(true);
        try {
          const { count } = await batchApproveEvidences({
            items: targets.map((t) => ({
              evidenceId: t.id,
              approvalEventId: t.approvalEventId,
              versionId: t.versions[0].id,
            })),
            actorName: currentRole.userName,
          });
          setSelectedIds([]);
          bumpDataVersion();
          addToast({
            type: "success",
            title: `Đã phê duyệt hàng loạt (${count})`,
            message: `${count} minh chứng đã cập nhật sang trạng thái Đã duyệt.`,
          });
        } finally {
          setBatchBusy(false);
        }
      },
    });
  };

  const hasActiveFilter =
    Boolean(search.trim()) ||
    statusFilter !== "ALL" ||
    assigneeFilter !== "ALL" ||
    Boolean(dateFrom) ||
    Boolean(dateTo);

  const resetFilters = () => {
    setSearch("");
    setStatusFilter("ALL");
    setAssigneeFilter("ALL");
    setDateFrom("");
    setDateTo("");
  };

  const selectedSubmittedCount = rows.filter(
    (r) => selectedIds.includes(r.id) && r.status === "SUBMITTED"
  ).length;

  return (
    <div className="space-y-3.5 relative">
      {/* Thanh lọc: tìm kiếm, trạng thái, người phụ trách, khoảng ngày */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2.5 items-center">
        <div className="lg:col-span-3 relative">
          <Search className="w-3.5 h-3.5 text-[var(--qems-text-faint)] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Tìm Mã MC, tên minh chứng..."
            className="w-full h-9 pl-8 pr-3 text-xs text-[var(--qems-text-primary)] bg-[var(--qems-bg-subtle)] border border-[var(--qems-border)] rounded-lg focus:outline-none focus:bg-[var(--qems-bg-surface)] focus:border-[var(--qems-accent)]"
          />
        </div>

        <div className="lg:col-span-2">
          <select
            aria-label="Lọc theo trạng thái"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="w-full h-9 px-2.5 text-xs text-[var(--qems-text-primary)] bg-[var(--qems-bg-surface)] border border-[var(--qems-border)] rounded-lg focus:outline-none focus:border-[var(--qems-accent)]"
          >
            {STATUS_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        <div className="lg:col-span-3">
          <select
            aria-label="Lọc theo người phụ trách"
            value={assigneeFilter}
            onChange={(e) => setAssigneeFilter(e.target.value)}
            className="w-full h-9 px-2.5 text-xs text-[var(--qems-text-primary)] bg-[var(--qems-bg-surface)] border border-[var(--qems-border)] rounded-lg focus:outline-none focus:border-[var(--qems-accent)]"
          >
            <option value="ALL">Tất cả người phụ trách</option>
            {assigneeOptions.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>
        </div>

        <div className="lg:col-span-4 flex items-center gap-1.5">
          <input
            type="date"
            aria-label="Từ ngày"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            className="flex-1 min-w-0 h-9 px-2 text-xs text-[var(--qems-text-primary)] bg-[var(--qems-bg-surface)] border border-[var(--qems-border)] rounded-lg focus:outline-none focus:border-[var(--qems-accent)]"
          />
          <span className="text-xs text-[var(--qems-text-faint)]">–</span>
          <input
            type="date"
            aria-label="Đến ngày"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
            className="flex-1 min-w-0 h-9 px-2 text-xs text-[var(--qems-text-primary)] bg-[var(--qems-bg-surface)] border border-[var(--qems-border)] rounded-lg focus:outline-none focus:border-[var(--qems-accent)]"
          />
          {hasActiveFilter && (
            <button
              type="button"
              onClick={resetFilters}
              title="Xóa bộ lọc"
              className="h-9 px-2.5 text-xs text-[var(--qems-text-muted)] bg-[var(--qems-bg-subtle)] border border-[var(--qems-border)] rounded-lg hover:text-[var(--qems-text-primary)]"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Bảng dữ liệu */}
      {loading ? (
        <SkeletonRows rows={8} />
      ) : error ? (
        <ErrorState message={error} onRetry={() => loadRows()} />
      ) : filteredAndSorted.length === 0 ? (
        <EmptyState
          title="Không có hồ sơ nào trong hàng chờ"
          description="Thử mở rộng khoảng ngày hoặc đặt lại bộ lọc trạng thái / người phụ trách."
          actionLabel={hasActiveFilter ? "Xóa toàn bộ bộ lọc" : undefined}
          onAction={hasActiveFilter ? resetFilters : undefined}
        />
      ) : (
        <>
          <div className="overflow-x-auto border border-[var(--qems-border)] rounded-xl">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-[var(--qems-bg-subtle)] border-b border-[var(--qems-border)] text-xs font-semibold text-[var(--qems-text-muted)]">
                  <th className="py-2.5 px-3 w-10 text-center">
                    <input
                      type="checkbox"
                      checked={allPageSelected}
                      disabled={pageSubmittedIds.length === 0}
                      onChange={toggleSelectAllPage}
                      aria-label="Chọn tất cả hồ sơ Chờ duyệt trong trang"
                      className="rounded border-[var(--qems-border-strong)] text-[var(--qems-accent)] cursor-pointer disabled:opacity-40"
                    />
                  </th>
                  <th className="py-2.5 px-3 whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => handleSort("code")}
                      className="inline-flex items-center gap-1 hover:text-[var(--qems-text-primary)]"
                    >
                      Mã MC {renderSortIcon("code")}
                    </button>
                  </th>
                  <th className="py-2.5 px-3">
                    <button
                      type="button"
                      onClick={() => handleSort("title")}
                      className="inline-flex items-center gap-1 hover:text-[var(--qems-text-primary)]"
                    >
                      Tên minh chứng {renderSortIcon("title")}
                    </button>
                  </th>
                  <th className="py-2.5 px-3 whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => handleSort("assigneeName")}
                      className="inline-flex items-center gap-1 hover:text-[var(--qems-text-primary)]"
                    >
                      Phụ trách {renderSortIcon("assigneeName")}
                    </button>
                  </th>
                  <th className="py-2.5 px-3 whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => handleSort("versionNo")}
                      className="inline-flex items-center gap-1 hover:text-[var(--qems-text-primary)]"
                    >
                      Phiên bản {renderSortIcon("versionNo")}
                    </button>
                  </th>
                  <th className="py-2.5 px-3 whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => handleSort("status")}
                      className="inline-flex items-center gap-1 hover:text-[var(--qems-text-primary)]"
                    >
                      Trạng thái {renderSortIcon("status")}
                    </button>
                  </th>
                  <th className="py-2.5 px-3 whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => handleSort("submittedAt")}
                      className="inline-flex items-center gap-1 hover:text-[var(--qems-text-primary)]"
                    >
                      Ngày gửi {renderSortIcon("submittedAt")}
                    </button>
                  </th>
                  <th className="py-2.5 px-3 text-right whitespace-nowrap">Hành động</th>
                </tr>
              </thead>

              <tbody className="divide-y divide-[var(--qems-border)] text-xs">
                {pageRows.map((ev) => {
                  const latest = ev.versions?.[0];
                  const isSubmitted = ev.status === "SUBMITTED";
                  const checked = selectedIds.includes(ev.id);

                  const approveReason = !canApprove
                    ? `Vai trò "${currentRole.label}" không có quyền phê duyệt hồ sơ.`
                    : !isSubmitted
                    ? "Chỉ duyệt được hồ sơ đang ở trạng thái Chờ duyệt."
                    : "";

                  const rejectReasonTip = !canReject
                    ? `Vai trò "${currentRole.label}" không có quyền trả lại hồ sơ.`
                    : !isSubmitted
                    ? "Chỉ trả lại được hồ sơ đang ở trạng thái Chờ duyệt."
                    : "";

                  return (
                    <tr
                      key={ev.id}
                      onClick={() => setDrawerEvidence(ev)}
                      className={`cursor-pointer transition-colors ${
                        checked ? "bg-[var(--qems-accent-soft)]/50" : "hover:bg-[var(--qems-bg-hover)]/80"
                      }`}
                    >
                      <td
                        className="py-2.5 px-3 text-center"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          disabled={!isSubmitted}
                          title={
                            isSubmitted
                              ? "Chọn để duyệt hàng loạt"
                              : "Chỉ chọn được hồ sơ đang Chờ duyệt"
                          }
                          onChange={() => toggleSelectRow(ev.id)}
                          aria-label={`Chọn ${ev.code}`}
                          className="rounded border-[var(--qems-border-strong)] text-[var(--qems-accent)] cursor-pointer disabled:opacity-35"
                        />
                      </td>
                      <td className="py-2.5 px-3 font-mono font-bold text-[var(--qems-accent)] whitespace-nowrap">
                        {ev.code}
                      </td>
                      <td className="py-2.5 px-3 max-w-sm">
                        <p className="font-medium text-[var(--qems-text-primary)] line-clamp-1">{ev.title}</p>
                        {ev.status === "REJECTED" && ev.rejectReason && (
                          <p className="text-[11px] text-[var(--qems-danger)] truncate mt-0.5">
                            Lý do: {ev.rejectReason}
                          </p>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-[var(--qems-text-secondary)] whitespace-nowrap">
                        {ev.assigneeName}
                      </td>
                      <td className="py-2.5 px-3 font-mono text-[var(--qems-text-secondary)] whitespace-nowrap">
                        {latest ? `v${latest.versionNo}` : "—"}
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <StatusBadge status={ev.status} />
                      </td>
                      <td className="py-2.5 px-3 text-[var(--qems-text-muted)] tabular-nums whitespace-nowrap">
                        {formatDateShort(ev.submittedAt || ev.updatedAt)}
                      </td>
                      <td
                        className="py-2.5 px-3 whitespace-nowrap"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="flex items-center justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => setDrawerEvidence(ev)}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[var(--qems-text-primary)] bg-[var(--qems-bg-surface)] border border-[var(--qems-border)] hover:bg-[var(--qems-accent-soft)] hover:text-[var(--qems-accent)]"
                          >
                            <Eye className="w-3 h-3" />
                            Xem
                          </button>

                          <button
                            type="button"
                            disabled={Boolean(approveReason)}
                            title={approveReason || "Phê duyệt hồ sơ này"}
                            onClick={() => handleApproveOne(ev)}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-md font-semibold text-white bg-[#16A34A] hover:bg-[#15803D] disabled:bg-[var(--qems-border)] disabled:text-[var(--qems-text-faint)] disabled:cursor-not-allowed"
                          >
                            <CheckCircle2 className="w-3 h-3" />
                            Duyệt
                          </button>

                          <button
                            type="button"
                            disabled={Boolean(rejectReasonTip)}
                            title={rejectReasonTip || "Trả lại hồ sơ (bắt buộc nhập lý do)"}
                            onClick={() => handleRejectOne(ev)}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-md font-medium text-[#DC2626] bg-[var(--qems-bg-surface)] border border-[#FECACA] dark:border-red-900 hover:bg-[#FEF2F2] dark:hover:bg-red-950/40 disabled:border-[var(--qems-border)] disabled:text-[var(--qems-text-faint)] disabled:bg-[var(--qems-bg-subtle)] disabled:cursor-not-allowed"
                          >
                            <XCircle className="w-3 h-3" />
                            Trả lại
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Phân trang 20 dòng/trang */}
          <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-[var(--qems-text-muted)] pt-1">
            <span className="tabular-nums">
              Hiển thị{" "}
              <strong className="text-[var(--qems-text-primary)]">
                {(safePage - 1) * PAGE_SIZE + 1}–
                {Math.min(safePage * PAGE_SIZE, filteredAndSorted.length)}
              </strong>{" "}
              trên tổng <strong className="text-[var(--qems-text-primary)]">{filteredAndSorted.length}</strong>{" "}
              hồ sơ (20 dòng/trang)
            </span>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="h-8 px-2.5 inline-flex items-center gap-1 rounded-lg border border-[var(--qems-border)] bg-[var(--qems-bg-surface)] text-[var(--qems-text-primary)] hover:bg-[var(--qems-bg-hover)] disabled:opacity-45"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                Trước
              </button>
              <span className="px-2.5 font-mono tabular-nums text-[var(--qems-text-primary)] font-semibold">
                {safePage} / {totalPages}
              </span>
              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="h-8 px-2.5 inline-flex items-center gap-1 rounded-lg border border-[var(--qems-border)] bg-[var(--qems-bg-surface)] text-[var(--qems-text-primary)] hover:bg-[var(--qems-bg-hover)] disabled:opacity-45"
              >
                Sau
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </>
      )}

      {/* Thanh hành động nổi khi chọn nhiều dòng */}
      {selectedSubmittedCount > 0 && (
        <div className="sticky bottom-3 z-20 mx-auto w-fit bg-[#1F2937] text-white rounded-xl shadow-xl px-4 py-2.5 flex items-center gap-3 text-xs">
          <span className="tabular-nums">
            Đã chọn <strong>{selectedSubmittedCount}</strong> hồ sơ Chờ duyệt
          </span>
          <button
            type="button"
            disabled={!canApprove || batchBusy}
            title={
              !canApprove
                ? `Vai trò "${currentRole.label}" không có quyền duyệt hàng loạt.`
                : "Phê duyệt toàn bộ hồ sơ đã chọn"
            }
            onClick={handleBatchApprove}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#16A34A] hover:bg-[#15803D] text-white font-semibold disabled:bg-[#6B7280] disabled:cursor-not-allowed"
          >
            <CheckCircle2 className="w-3.5 h-3.5" />
            Duyệt hàng loạt ({selectedSubmittedCount})
          </button>
          <button
            type="button"
            onClick={() => setSelectedIds([])}
            aria-label="Bỏ chọn tất cả"
            className="p-1 text-[#9CA3AF] hover:text-white"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Ngăn kéo xem trước PDF & lịch sử duyệt */}
      <ApprovalPreviewDrawer
        open={Boolean(drawerEvidence)}
        evidence={drawerEvidence}
        onClose={() => setDrawerEvidence(null)}
        onApprove={handleApproveOne}
        onReject={handleRejectOne}
      />
    </div>
  );
}

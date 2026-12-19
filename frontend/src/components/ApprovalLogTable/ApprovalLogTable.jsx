import React, { useCallback, useEffect, useState } from "react";

const STATUS_BADGE_MAP = {
  DRAFT: {
    label: "Đang soạn",
    className: "text-sky-700 bg-sky-50 border-sky-200",
  },
  SUBMITTED: {
    label: "Chờ duyệt",
    className: "text-blue-800 bg-blue-50 border-blue-200",
  },
  APPROVED: {
    label: "Đã duyệt",
    className: "text-emerald-800 bg-emerald-50 border-emerald-200",
  },
  REJECTED: {
    label: "Từ chối",
    className: "text-red-800 bg-red-50 border-red-200",
  },
  SUPERSEDED: {
    label: "Đã thay thế",
    className: "text-slate-600 bg-slate-100 border-slate-200",
  },
};

/**
 * Tầng V — Bảng "Phê duyệt & Log" QEMS:
 * - Cột: Mã MC, Tên minh chứng, Phụ trách, Trạng thái (badge "Đang soạn" màu xanh nhạt) + Thao tác.
 * - Nhận bộ lọc từ thanh lọc trên cùng: cấp đào tạo, ngành, chương trình, bộ chuẩn, từ khóa.
 */
export default function ApprovalLogTable({
  educationLevel = "",
  majorId = "",
  programId = "",
  standardSetVersionId = "",
  searchQuery = "",
  statusFilter = "",
  apiBaseUrl = "",
  authToken = "",
  refreshKey = 0,
  onSelectEvidence,
  onStatusChanged,
}) {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [busyId, setBusyId] = useState(null);
  const [rejectTarget, setRejectTarget] = useState(null);
  const [rejectReason, setRejectReason] = useState("");
  const [localRefresh, setLocalRefresh] = useState(0);

  const buildHeaders = useCallback(
    (json = false) => {
      const headers = { Accept: "application/json" };
      if (json) headers["Content-Type"] = "application/json";
      if (authToken) headers.Authorization = `Bearer ${authToken}`;
      return headers;
    },
    [authToken]
  );

  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams();
    if (programId) params.set("program_id", programId);
    if (majorId) params.set("major_id", majorId);
    if (standardSetVersionId) params.set("standard_set_version_id", standardSetVersionId);
    if (searchQuery && searchQuery.trim()) params.set("q", searchQuery.trim());
    if (statusFilter) params.set("status", statusFilter);
    if (educationLevel) params.set("education_level", educationLevel);

    setLoading(true);
    setError(null);
    fetch(`${apiBaseUrl}/api/evidences/?${params.toString()}`, {
      method: "GET",
      credentials: "include",
      headers: buildHeaders(),
      signal: controller.signal,
    })
      .then(async (resp) => {
        const data = await resp.json().catch(() => ({}));
        if (!resp.ok) {
          throw new Error(data.detail || `Không tải được bảng phê duyệt (HTTP ${resp.status}).`);
        }
        setRows(Array.isArray(data.results) ? data.results : []);
      })
      .catch((err) => {
        if (err?.name === "AbortError") return;
        setError(err.message || "Lỗi tải danh sách phê duyệt minh chứng.");
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, [
    apiBaseUrl,
    buildHeaders,
    educationLevel,
    localRefresh,
    majorId,
    programId,
    refreshKey,
    searchQuery,
    standardSetVersionId,
    statusFilter,
  ]);

  const triggerAction = async (rowId, url, body = {}) => {
    setBusyId(rowId);
    setError(null);
    setNotice(null);
    try {
      const resp = await fetch(`${apiBaseUrl}${url}`, {
        method: "POST",
        credentials: "include",
        headers: buildHeaders(true),
        body: JSON.stringify(body),
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        throw new Error(data.detail || `Thao tác thất bại (HTTP ${resp.status}).`);
      }
      setNotice(`Đã cập nhật trạng thái thành công (${data.status || "OK"}).`);
      setLocalRefresh((n) => n + 1);
      if (typeof onStatusChanged === "function") onStatusChanged(data);
    } catch (err) {
      setError(err.message || "Không thể thực hiện thao tác phê duyệt.");
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmReject = async (e) => {
    e.preventDefault();
    if (!rejectTarget?.pending_approval_event_id) return;
    if (!rejectReason.trim()) {
      setError("Vui lòng nhập lý do từ chối.");
      return;
    }
    await triggerAction(
      rejectTarget.id,
      `/api/approval-events/${rejectTarget.pending_approval_event_id}/reject/`,
      { reason: rejectReason.trim() }
    );
    setRejectTarget(null);
    setRejectReason("");
  };

  return (
    <div className="border border-slate-200 rounded bg-white overflow-hidden">
      <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2">
        <div className="text-xs font-semibold uppercase tracking-wider text-slate-600">
          Phê duyệt &amp; Log ({rows.length} minh chứng)
        </div>
        {educationLevel && (
          <span className="text-xs text-slate-500">Cấp đào tạo: {educationLevel}</span>
        )}
      </div>

      {error && (
        <div className="m-3 p-2.5 text-xs text-red-700 bg-red-50 border border-red-200 rounded">
          {error}
        </div>
      )}
      {notice && (
        <div className="m-3 p-2.5 text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded">
          {notice}
        </div>
      )}

      {rejectTarget && (
        <form
          onSubmit={handleConfirmReject}
          className="m-3 p-3 bg-red-50/60 border border-red-200 rounded flex flex-wrap items-center gap-2"
        >
          <span className="text-xs font-medium text-red-900">
            Từ chối {rejectTarget.code}:
          </span>
          <input
            type="text"
            value={rejectReason}
            onChange={(e) => setRejectReason(e.target.value)}
            placeholder="Nhập lý do từ chối bắt buộc..."
            className="flex-1 min-w-[220px] px-2.5 py-1 text-xs border border-red-300 rounded bg-white"
          />
          <button
            type="submit"
            disabled={busyId === rejectTarget.id}
            className="px-3 py-1 text-xs font-medium text-white bg-red-600 rounded hover:bg-red-700 disabled:opacity-50"
          >
            Xác nhận từ chối
          </button>
          <button
            type="button"
            onClick={() => {
              setRejectTarget(null);
              setRejectReason("");
            }}
            className="px-2.5 py-1 text-xs text-slate-700 bg-white border border-slate-300 rounded"
          >
            Hủy
          </button>
        </form>
      )}

      {loading ? (
        <div className="p-6 text-sm text-slate-500">Đang tải danh sách minh chứng...</div>
      ) : !rows.length ? (
        <div className="p-6 text-sm text-slate-500 text-center">
          Không có minh chứng phù hợp bộ lọc hiện tại.
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="bg-slate-50/70 border-b border-slate-200 text-xs font-semibold text-slate-600 uppercase tracking-wider">
                <th className="py-2.5 px-4">Mã MC</th>
                <th className="py-2.5 px-4">Tên minh chứng</th>
                <th className="py-2.5 px-4">Phụ trách</th>
                <th className="py-2.5 px-4">Trạng thái</th>
                <th className="py-2.5 px-4 text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {rows.map((row) => {
                const badge = STATUS_BADGE_MAP[row.status] || {
                  label: row.status_label || row.status,
                  className: "text-sky-700 bg-sky-50 border-sky-200",
                };
                const isBusy = busyId === row.id;
                return (
                  <tr
                    key={row.id}
                    onClick={() => typeof onSelectEvidence === "function" && onSelectEvidence(row)}
                    className="hover:bg-slate-50/80 cursor-pointer"
                  >
                    <td className="py-2.5 px-4 font-mono text-xs font-semibold text-slate-900 whitespace-nowrap">
                      {row.code}
                    </td>
                    <td className="py-2.5 px-4 text-slate-800">{row.title}</td>
                    <td className="py-2.5 px-4 text-slate-700 whitespace-nowrap">
                      {row.assignee_name || "Chưa phân công"}
                    </td>
                    <td className="py-2.5 px-4 whitespace-nowrap">
                      <span
                        className={`inline-block px-2.5 py-0.5 text-xs font-medium border rounded ${badge.className}`}
                      >
                        {row.status_label || badge.label}
                      </span>
                    </td>
                    <td
                      className="py-2.5 px-4 text-right whitespace-nowrap"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="inline-flex items-center gap-1.5">
                        {row.status === "DRAFT" && row.latest_version_id && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() =>
                              triggerAction(
                                row.id,
                                `/api/evidence-versions/${row.latest_version_id}/submit/`
                              )
                            }
                            className="px-2.5 py-1 text-xs font-medium text-sky-800 bg-sky-50 border border-sky-200 rounded hover:bg-sky-100 disabled:opacity-50"
                          >
                            Gửi duyệt
                          </button>
                        )}
                        {row.status === "SUBMITTED" && row.pending_approval_event_id && (
                          <>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() =>
                                triggerAction(
                                  row.id,
                                  `/api/approval-events/${row.pending_approval_event_id}/approve/`
                                )
                              }
                              className="px-2.5 py-1 text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded hover:bg-emerald-100 disabled:opacity-50"
                            >
                              Phê duyệt
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => {
                                setRejectTarget(row);
                                setRejectReason("");
                              }}
                              className="px-2.5 py-1 text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded hover:bg-red-100 disabled:opacity-50"
                            >
                              Từ chối
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

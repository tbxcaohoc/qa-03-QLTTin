import React, { useCallback, useEffect, useState } from "react";

const STATUS_STYLE = {
  DRAFT: "text-sky-700 bg-sky-50 border-sky-200",
  SUBMITTED: "text-blue-800 bg-blue-50 border-blue-200",
  APPROVED: "text-emerald-800 bg-emerald-50 border-emerald-200",
  REJECTED: "text-red-800 bg-red-50 border-red-200",
  SUPERSEDED: "text-slate-600 bg-slate-100 border-slate-200",
};

/**
 * Tầng V — Cây minh chứng QEMS (TC -> Tiêu chí -> Mã MC)
 * Khớp cột trái giao diện QEMS: nút "Mở rộng hết"/"Thu gọn hết" và ô "Tìm nhanh mã / tên...".
 */
export default function EvidenceTree({
  standardSetVersionId = "",
  programId = "",
  selectedEvidenceId = null,
  apiBaseUrl = "",
  authToken = "",
  refreshKey = 0,
  onSelectEvidence,
}) {
  const [standards, setStandards] = useState([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [quickResults, setQuickResults] = useState(null);
  const [expandedStandards, setExpandedStandards] = useState({});
  const [expandedCriteria, setExpandedCriteria] = useState({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const buildHeaders = useCallback(() => {
    const headers = { Accept: "application/json" };
    if (authToken) {
      headers.Authorization = `Bearer ${authToken}`;
    }
    return headers;
  }, [authToken]);

  const setAllExpanded = useCallback((nodes, open) => {
    const stdState = {};
    const critState = {};
    nodes.forEach((std) => {
      stdState[std.id] = open;
      (std.criteria || []).forEach((crit) => {
        critState[crit.id] = open;
      });
    });
    setExpandedStandards(stdState);
    setExpandedCriteria(critState);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams();
    if (standardSetVersionId) params.set("standard_set_version_id", standardSetVersionId);
    if (programId) params.set("program_id", programId);

    setLoading(true);
    setError(null);
    fetch(`${apiBaseUrl}/api/evidences/tree/?${params.toString()}`, {
      method: "GET",
      credentials: "include",
      headers: buildHeaders(),
      signal: controller.signal,
    })
      .then(async (resp) => {
        const data = await resp.json().catch(() => ({}));
        if (!resp.ok) {
          throw new Error(data.detail || `Không tải được cây minh chứng (HTTP ${resp.status}).`);
        }
        const nodes = Array.isArray(data.standards) ? data.standards : [];
        setStandards(nodes);
        setAllExpanded(nodes, true);
      })
      .catch((err) => {
        if (err?.name === "AbortError") return;
        setError(err.message || "Lỗi tải cây minh chứng.");
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, [apiBaseUrl, buildHeaders, programId, refreshKey, setAllExpanded, standardSetVersionId]);

  useEffect(() => {
    const term = searchQuery.trim();
    if (!term) {
      setQuickResults(null);
      return undefined;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => {
      const params = new URLSearchParams({ q: term });
      if (standardSetVersionId) params.set("standard_set_version_id", standardSetVersionId);
      if (programId) params.set("program_id", programId);

      fetch(`${apiBaseUrl}/api/evidences/?${params.toString()}`, {
        method: "GET",
        credentials: "include",
        headers: buildHeaders(),
        signal: controller.signal,
      })
        .then(async (resp) => {
          const data = await resp.json().catch(() => ({}));
          if (!resp.ok) {
            throw new Error(data.detail || `Tìm nhanh thất bại (HTTP ${resp.status}).`);
          }
          setQuickResults(Array.isArray(data.results) ? data.results : []);
        })
        .catch((err) => {
          if (err?.name === "AbortError") return;
          setError(err.message || "Lỗi tìm nhanh minh chứng.");
        });
    }, 200);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [apiBaseUrl, buildHeaders, programId, searchQuery, standardSetVersionId]);

  const toggleStandard = (id) => {
    setExpandedStandards((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const toggleCriterion = (id) => {
    setExpandedCriteria((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const renderEvidenceRow = (ev) => {
    const isSelected = selectedEvidenceId && selectedEvidenceId === ev.id;
    const badgeClass =
      STATUS_STYLE[ev.status] || "text-sky-700 bg-sky-50 border-sky-200";
    return (
      <button
        key={ev.id}
        type="button"
        onClick={() => typeof onSelectEvidence === "function" && onSelectEvidence(ev)}
        className={`w-full text-left px-3 py-2 border-b border-slate-100 last:border-b-0 flex items-start justify-between gap-2 transition-colors ${
          isSelected ? "bg-sky-50/80 border-l-2 border-l-sky-600" : "hover:bg-slate-50"
        }`}
      >
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="font-mono text-xs font-semibold text-slate-900">
              {ev.code}
            </span>
            <span className="text-xs text-slate-700 truncate">{ev.title}</span>
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500">
            Phụ trách: {ev.assignee_name || "Chưa phân công"}
          </div>
        </div>
        <span
          className={`shrink-0 px-2 py-0.5 text-[11px] font-medium border rounded ${badgeClass}`}
        >
          {ev.status_label || ev.status}
        </span>
      </button>
    );
  };

  return (
    <div className="border border-slate-200 rounded bg-white flex flex-col overflow-hidden">
      <div className="p-3 border-b border-slate-200 bg-slate-50 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-semibold uppercase tracking-wider text-slate-600">
            Cây minh chứng
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setAllExpanded(standards, true)}
              className="px-2 py-0.5 text-[11px] font-medium text-slate-700 bg-white border border-slate-300 rounded hover:bg-slate-100"
            >
              Mở rộng hết
            </button>
            <button
              type="button"
              onClick={() => setAllExpanded(standards, false)}
              className="px-2 py-0.5 text-[11px] font-medium text-slate-700 bg-white border border-slate-300 rounded hover:bg-slate-100"
            >
              Thu gọn hết
            </button>
          </div>
        </div>
        <input
          type="search"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Tìm nhanh mã / tên..."
          aria-label="Tìm nhanh mã hoặc tên minh chứng"
          className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded bg-white text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-sky-500"
        />
      </div>

      {error && (
        <div className="m-3 p-2.5 text-xs text-red-700 bg-red-50 border border-red-200 rounded">
          {error}
        </div>
      )}

      {quickResults !== null ? (
        <div className="divide-y divide-slate-100">
          <div className="px-3 py-1.5 text-[11px] font-medium text-slate-500 bg-slate-50/70">
            Kết quả tìm nhanh ({quickResults.length})
          </div>
          {quickResults.length ? (
            quickResults.map(renderEvidenceRow)
          ) : (
            <div className="p-4 text-xs text-slate-500 text-center">
              Không tìm thấy minh chứng khớp từ khóa.
            </div>
          )}
        </div>
      ) : loading ? (
        <div className="p-4 text-xs text-slate-500">Đang tải cây minh chứng...</div>
      ) : !standards.length ? (
        <div className="p-4 text-xs text-slate-500 text-center">
          Chưa có dữ liệu tiêu chuẩn cho bộ lọc hiện tại.
        </div>
      ) : (
        <div className="divide-y divide-slate-200">
          {standards.map((std) => {
            const stdOpen = Boolean(expandedStandards[std.id]);
            return (
              <div key={std.id}>
                <button
                  type="button"
                  onClick={() => toggleStandard(std.id)}
                  className="w-full px-3 py-2 text-left bg-slate-50/80 hover:bg-slate-100 flex items-center justify-between gap-2"
                >
                  <span className="text-xs font-semibold text-slate-900">
                    {stdOpen ? "▾" : "▸"} {std.code}: {std.name}
                  </span>
                  <span className="text-[11px] font-mono text-slate-500">
                    {(std.criteria || []).length} TCi
                  </span>
                </button>
                {stdOpen && (
                  <div className="pl-3 border-t border-slate-100">
                    {(std.criteria || []).map((crit) => {
                      const critOpen = Boolean(expandedCriteria[crit.id]);
                      const evList = crit.evidences || [];
                      return (
                        <div key={crit.id} className="border-b border-slate-100 last:border-b-0">
                          <button
                            type="button"
                            onClick={() => toggleCriterion(crit.id)}
                            className="w-full px-2.5 py-1.5 text-left hover:bg-slate-50 flex items-center justify-between gap-2"
                          >
                            <span className="text-xs font-medium text-slate-800">
                              {critOpen ? "▾" : "▸"} Tiêu chí {crit.code} — {crit.name}
                            </span>
                            <span className="text-[11px] font-mono text-slate-500">
                              {evList.length} MC
                            </span>
                          </button>
                          {critOpen && (
                            <div className="pl-3 border-t border-slate-100 bg-white">
                              {evList.length ? (
                                evList.map(renderEvidenceRow)
                              ) : (
                                <div className="px-3 py-2 text-[11px] text-slate-400">
                                  Chưa có minh chứng gắn tiêu chí này.
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

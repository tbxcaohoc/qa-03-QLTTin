import React, { useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Search,
  X,
} from "lucide-react";
import { fetchEvidenceTree } from "../../api/evidenceService";
import { STATUS_META } from "../../mock/evidenceData";
import { useContextStore } from "../../store/useContextStore";
import { useQemsStore } from "../../store/useQemsStore";
import { EmptyState, ErrorState, SkeletonRows } from "../common/ListStates";

function HighlightText({ text, query }) {
  if (!query || !query.trim()) return text;
  const escaped = query.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const regex = new RegExp(`(${escaped})`, "gi");
  const parts = String(text).split(regex);
  return parts.map((part, idx) =>
    part.toLowerCase() === query.trim().toLowerCase() ? (
      <mark key={idx} className="bg-[#FEF08A] text-[#1F2937] rounded px-0.5">
        {part}
      </mark>
    ) : (
      <React.Fragment key={idx}>{part}</React.Fragment>
    )
  );
}

export default function LeftTreeSidebar({
  searchInputRef,
  collapsed,
  onToggle,
}) {
  const location = useLocation();
  const navigate = useNavigate();

  const standardSetId = useContextStore((s) => s.standardSetId);
  const programId = useContextStore((s) => s.programId);
  const dataVersion = useQemsStore((s) => s.dataVersion);
  const storeLeftCollapsed = useQemsStore((s) => s.leftCollapsed);
  const storeToggleLeft = useQemsStore((s) => s.toggleLeft);
  const leftCollapsed = typeof collapsed === "boolean" ? collapsed : storeLeftCollapsed;
  const toggleLeft = typeof onToggle === "function" ? onToggle : storeToggleLeft;
  const selectedEvidenceId = useQemsStore((s) => s.selectedEvidenceId);
  const selectEvidence = useQemsStore((s) => s.selectEvidence);
  const treeSearchQuery = useQemsStore((s) => s.treeSearchQuery);
  const setTreeSearchQuery = useQemsStore((s) => s.setTreeSearchQuery);

  const [treeData, setTreeData] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [expandedStd, setExpandedStd] = useState({});
  const [expandedCrit, setExpandedCrit] = useState({});

  const loadTree = async (simulateError = false) => {
    setLoading(true);
    setError("");
    try {
      const data = await fetchEvidenceTree({ standardSetId, programId, simulateError });
      setTreeData(data);

      // Mặc định mở TC đầu tiên và tiêu chí đầu tiên
      setExpandedStd((prev) => {
        if (Object.keys(prev).length > 0 && data.some((s) => prev[s.id])) return prev;
        const init = {};
        data.forEach((s, idx) => {
          init[s.id] = idx < 2;
        });
        return init;
      });
      setExpandedCrit((prev) => {
        if (Object.keys(prev).length > 0) return prev;
        const init = {};
        data.forEach((s, idx) => {
          s.criteria.forEach((c) => {
            init[c.id] = idx < 2;
          });
        });
        return init;
      });

      // Tự động chọn minh chứng đầu tiên nếu bộ chuẩn mới chưa chọn
      const allEvidenceIds = data.flatMap((s) =>
        s.criteria.flatMap((c) => c.evidences.map((e) => e.id))
      );
      if (allEvidenceIds.length > 0 && !allEvidenceIds.includes(selectedEvidenceId)) {
        selectEvidence(allEvidenceIds[0]);
      }
    } catch (err) {
      setError(err?.message || "Không thể tải cây minh chứng.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadTree(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [standardSetId, programId, dataVersion]);

  const handleExpandAll = () => {
    const stdMap = {};
    const critMap = {};
    treeData.forEach((s) => {
      stdMap[s.id] = true;
      s.criteria.forEach((c) => {
        critMap[c.id] = true;
      });
    });
    setExpandedStd(stdMap);
    setExpandedCrit(critMap);
  };

  const handleCollapseAll = () => {
    setExpandedStd({});
    setExpandedCrit({});
  };

  const filteredTree = useMemo(() => {
    const q = treeSearchQuery.trim().toLowerCase();
    if (!q) return treeData;
    return treeData
      .map((std) => {
        const stdMatch =
          std.code.toLowerCase().includes(q) || std.name.toLowerCase().includes(q);
        const matchedCriteria = std.criteria
          .map((crit) => {
            const critMatch =
              crit.code.toLowerCase().includes(q) || crit.name.toLowerCase().includes(q);
            const matchedEvidences = crit.evidences.filter(
              (ev) =>
                ev.code.toLowerCase().includes(q) ||
                ev.title.toLowerCase().includes(q) ||
                ev.assigneeName.toLowerCase().includes(q)
            );
            if (stdMatch || critMatch || matchedEvidences.length > 0) {
              return {
                ...crit,
                evidences:
                  matchedEvidences.length > 0 ? matchedEvidences : crit.evidences,
              };
            }
            return null;
          })
          .filter(Boolean);

        if (matchedCriteria.length > 0) {
          return { ...std, criteria: matchedCriteria };
        }
        return null;
      })
      .filter(Boolean);
  }, [treeData, treeSearchQuery]);

  const handleSelectEvidence = (evId) => {
    selectEvidence(evId);
    if (
      location.pathname !== "/soan-thao-dich" &&
      location.pathname !== "/phe-duyet-log"
    ) {
      navigate("/soan-thao-dich");
    }
  };

  if (leftCollapsed) {
    return (
      <aside className="w-11 shrink-0 bg-white border-r border-[#E5E9F0] flex flex-col items-center py-3">
        <button
          type="button"
          onClick={toggleLeft}
          title="Mở rộng Cây minh chứng"
          aria-label="Mở rộng Cây minh chứng"
          className="p-1.5 rounded-lg text-[#6B7280] hover:text-[#2563EB] hover:bg-[#EAF1FF] transition-colors"
        >
          <ChevronRight className="w-4 h-4" />
        </button>
        <span
          className="mt-4 text-[11px] font-semibold tracking-wider text-[#6B7280] uppercase select-none"
          style={{ writingMode: "vertical-rl" }}
        >
          Cây minh chứng
        </span>
      </aside>
    );
  }

  return (
    <aside className="w-[260px] shrink-0 bg-white border-r border-[#E5E9F0] flex flex-col min-h-0">
      {/* Sticky header */}
      <div className="sticky top-0 z-10 bg-white border-b border-[#E5E9F0] px-3 pt-3 pb-2.5 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-[#1F2937] truncate">
            Cây minh chứng
          </h2>
          <button
            type="button"
            onClick={toggleLeft}
            title="Thu gọn Cây minh chứng"
            aria-label="Thu gọn Cây minh chứng"
            className="p-1 rounded-md text-[#6B7280] hover:text-[#1F2937] hover:bg-[#F5F7FA] transition-colors"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
        </div>

        {/* Mở rộng hết / Thu gọn hết */}
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={handleExpandAll}
            className="flex-1 text-xs font-medium text-[#1F2937] bg-[#F5F7FA] hover:bg-[#EAF1FF] hover:text-[#2563EB] border border-[#E5E9F0] rounded-md px-2 py-1 transition-colors"
          >
            ▾ Mở rộng hết
          </button>
          <button
            type="button"
            onClick={handleCollapseAll}
            className="flex-1 text-xs font-medium text-[#1F2937] bg-[#F5F7FA] hover:bg-[#EAF1FF] hover:text-[#2563EB] border border-[#E5E9F0] rounded-md px-2 py-1 transition-colors"
          >
            ▸ Thu gọn hết
          </button>
        </div>

        {/* Ô tìm nhanh */}
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-[#9CA3AF] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            ref={searchInputRef}
            type="text"
            value={treeSearchQuery}
            onChange={(e) => setTreeSearchQuery(e.target.value)}
            placeholder="Tìm nhanh mã / tên..."
            aria-label="Tìm nhanh mã hoặc tên minh chứng"
            className="w-full h-8 pl-8 pr-7 text-xs text-[#1F2937] bg-[#F5F7FA] border border-[#E5E9F0] rounded-lg placeholder:text-[#9CA3AF] focus:outline-none focus:bg-white focus:border-[#2563EB] focus:ring-2 focus:ring-[#2563EB]/15 transition-colors"
          />
          {treeSearchQuery ? (
            <button
              type="button"
              onClick={() => setTreeSearchQuery("")}
              aria-label="Xóa từ khóa tìm kiếm"
              className="absolute right-2 top-1/2 -translate-y-1/2 text-[#6B7280] hover:text-[#1F2937]"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          ) : (
            <kbd className="absolute right-2 top-1/2 -translate-y-1/2 text-[10px] font-mono text-[#9CA3AF] bg-white border border-[#E5E9F0] rounded px-1">
              /
            </kbd>
          )}
        </div>
      </div>

      {/* Scrollable 3-level tree */}
      <div className="flex-1 overflow-y-auto qems-scroll py-2 px-2">
        {loading ? (
          <SkeletonRows rows={7} compact />
        ) : error ? (
          <ErrorState message={error} onRetry={() => loadTree(false)} />
        ) : filteredTree.length === 0 ? (
          <EmptyState
            title="Không tìm thấy minh chứng"
            description={
              treeSearchQuery
                ? `Không có mã hoặc tên nào khớp với "${treeSearchQuery}".`
                : "Bộ chuẩn hiện tại chưa có tiêu chuẩn nào."
            }
            actionLabel={treeSearchQuery ? "Xóa bộ lọc" : undefined}
            onAction={treeSearchQuery ? () => setTreeSearchQuery("") : undefined}
          />
        ) : (
          <ul className="space-y-1">
            {filteredTree.map((std) => {
              const isSearching = Boolean(treeSearchQuery.trim());
              const isStdOpen = isSearching || Boolean(expandedStd[std.id]);
              const stdCount = std.criteria.reduce(
                (acc, crit) => acc + crit.evidences.length,
                0
              );

              return (
                <li key={std.id}>
                  <button
                    type="button"
                    onClick={() =>
                      setExpandedStd((prev) => ({ ...prev, [std.id]: !prev[std.id] }))
                    }
                    title={`${std.code}: ${std.name}`}
                    className="w-full flex items-center gap-1.5 px-2 py-1.5 rounded-lg text-left hover:bg-[#F5F7FA] transition-colors group"
                  >
                    {isStdOpen ? (
                      <ChevronDown className="w-3.5 h-3.5 text-[#6B7280] shrink-0" />
                    ) : (
                      <ChevronRight className="w-3.5 h-3.5 text-[#6B7280] shrink-0" />
                    )}
                    <span className="text-xs font-semibold text-[#1F2937] truncate flex-1">
                      <HighlightText
                        text={`${std.code}: ${std.name}`}
                        query={treeSearchQuery}
                      />
                    </span>
                    <span className="text-[11px] font-mono tabular-nums text-[#6B7280] bg-[#F5F7FA] border border-[#E5E9F0] rounded px-1.5 py-0.2 shrink-0">
                      {stdCount}
                    </span>
                  </button>

                  {isStdOpen && (
                    <ul className="mt-0.5 ml-3 pl-2 border-l border-[#E5E9F0] space-y-0.5">
                      {std.criteria.map((crit) => {
                        const isCritOpen =
                          isSearching || Boolean(expandedCrit[crit.id]);
                        return (
                          <li key={crit.id}>
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedCrit((prev) => ({
                                  ...prev,
                                  [crit.id]: !prev[crit.id],
                                }))
                              }
                              title={`Tiêu chí ${crit.code}: ${crit.name}`}
                              className="w-full flex items-center gap-1.5 px-2 py-1 rounded-md text-left hover:bg-[#F5F7FA] transition-colors"
                            >
                              {isCritOpen ? (
                                <ChevronDown className="w-3 h-3 text-[#9CA3AF] shrink-0" />
                              ) : (
                                <ChevronRight className="w-3 h-3 text-[#9CA3AF] shrink-0" />
                              )}
                              <span className="text-xs font-medium text-[#374151] truncate flex-1">
                                <HighlightText
                                  text={`Tiêu chí ${crit.code}`}
                                  query={treeSearchQuery}
                                />
                              </span>
                              <span className="text-[11px] font-mono tabular-nums text-[#6B7280] shrink-0">
                                {crit.evidences.length}
                              </span>
                            </button>

                            {isCritOpen && (
                              <ul className="mt-0.5 ml-2 space-y-0.5">
                                {crit.evidences.map((ev) => {
                                  const isSelected = selectedEvidenceId === ev.id;
                                  const meta =
                                    STATUS_META[ev.status] || STATUS_META.EMPTY;
                                  return (
                                    <li key={ev.id}>
                                      <button
                                        type="button"
                                        onClick={() => handleSelectEvidence(ev.id)}
                                        title={`${ev.code} — ${ev.title} (${meta.label})`}
                                        className={`w-full flex items-start gap-2 px-2.5 py-1.5 rounded-r-lg text-left border-l-2 transition-colors ${
                                          isSelected
                                            ? "bg-[#EAF1FF] border-l-[#2563EB] text-[#2563EB]"
                                            : "border-l-transparent hover:bg-[#F5F7FA] text-[#1F2937]"
                                        }`}
                                      >
                                        <span
                                          className={`w-2 h-2 rounded-full mt-1.5 shrink-0 ${meta.dotClass}`}
                                          aria-label={meta.label}
                                        />
                                        <span className="min-w-0 flex-1">
                                          <span
                                            className={`block font-mono text-xs font-semibold leading-tight ${
                                              isSelected
                                                ? "text-[#2563EB]"
                                                : "text-[#1F2937]"
                                            }`}
                                          >
                                            <HighlightText
                                              text={ev.code}
                                              query={treeSearchQuery}
                                            />
                                          </span>
                                          <span className="block text-[11px] text-[#6B7280] truncate mt-0.5">
                                            <HighlightText
                                              text={ev.title}
                                              query={treeSearchQuery}
                                            />
                                          </span>
                                        </span>
                                      </button>
                                    </li>
                                  );
                                })}
                              </ul>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {/* Chú giải trạng thái gọn cuối cây */}
      <div className="border-t border-[#E5E9F0] px-3 py-2 bg-[#F5F7FA]/60">
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[10px] text-[#6B7280]">
          <span className="inline-flex items-center gap-1">
            <span className="w-1.5 h-1.5 rounded-full bg-[#9CA3AF]" /> Chưa có
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="w-1.5 h-1.5 rounded-full bg-[#2563EB]" /> Đang soạn
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="w-1.5 h-1.5 rounded-full bg-[#D97706]" /> Chờ duyệt
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="w-1.5 h-1.5 rounded-full bg-[#16A34A]" /> Đã duyệt
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="w-1.5 h-1.5 rounded-full bg-[#DC2626]" /> Trả lại
          </span>
        </div>
      </div>
    </aside>
  );
}

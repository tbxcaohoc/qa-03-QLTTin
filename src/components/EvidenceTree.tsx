import React, { useState } from 'react';
import { AlertTriangle, ChevronDown, ChevronRight, Search } from 'lucide-react';
import {
  EvidenceNodeDTO,
  EvidenceVersionStatus,
  STATUS_LABELS_VI,
  StandardNodeDTO,
} from '../shared/types';

interface EvidenceTreeProps {
  standards: StandardNodeDTO[];
  selectedEvidenceId: string | null;
  searchQuery: string;
  statusFilter: string;
  onSearchChange: (value: string) => void;
  onStatusFilterChange: (value: string) => void;
  onSelectEvidence: (evidence: EvidenceNodeDTO) => void;
  loading?: boolean;
}

const STATUS_COLORS: Record<EvidenceVersionStatus, string> = {
  [EvidenceVersionStatus.EMPTY]: 'text-slate-400',
  [EvidenceVersionStatus.DRAFT]: 'text-slate-700',
  [EvidenceVersionStatus.SUBMITTED]: 'text-amber-700',
  [EvidenceVersionStatus.APPROVED]: 'text-emerald-700',
  [EvidenceVersionStatus.SUPERSEDED]: 'text-slate-400',
  [EvidenceVersionStatus.REJECTED]: 'text-red-700',
};

export function EvidenceTree({
  standards,
  selectedEvidenceId,
  searchQuery,
  statusFilter,
  onSearchChange,
  onStatusFilterChange,
  onSelectEvidence,
  loading = false,
}: EvidenceTreeProps) {
  const [collapsedIds, setCollapsedIds] = useState<Record<string, boolean>>({});

  const toggleNode = (id: string) => {
    setCollapsedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const totalEvidences = standards.reduce(
    (sum, s) => sum + s.criteria.reduce((cSum, c) => cSum + c.evidences.length, 0),
    0
  );

  return (
    <section className="bg-white border border-slate-200 rounded-lg">
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 border-b border-slate-200">
        <div>
          <h3 className="text-base font-semibold text-slate-900">Cây minh chứng (TC → Tiêu chí → Mã MC)</h3>
          <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
            Hiển thị {totalEvidences} mã minh chứng thuộc bộ tiêu chuẩn đang chọn
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Tìm mã MC hoặc tên..."
              className="h-9 pl-8 pr-3 w-56 text-xs bg-white border border-slate-300 rounded-md text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
            />
          </div>

          <select
            value={statusFilter}
            onChange={(e) => onStatusFilterChange(e.target.value)}
            aria-label="Lọc theo trạng thái"
            className="h-9 px-3 text-xs bg-white border border-slate-300 rounded-md text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
          >
            <option value="">Tất cả trạng thái</option>
            {Object.values(EvidenceVersionStatus).map((st) => (
              <option key={st} value={st}>
                {STATUS_LABELS_VI[st]} ({st})
              </option>
            ))}
          </select>
        </div>
      </div>

      {loading ? (
        <div className="p-6 space-y-3">
          <div className="h-9 bg-slate-100 rounded animate-pulse" />
          <div className="h-9 bg-slate-100 rounded animate-pulse" />
          <div className="h-9 bg-slate-100 rounded animate-pulse" />
        </div>
      ) : totalEvidences === 0 ? (
        <div className="p-8 text-center text-sm text-slate-500">
          Không tìm thấy minh chứng phù hợp với bộ lọc hiện tại.
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-medium text-slate-500">
                <th className="py-2.5 px-4 w-44 whitespace-nowrap">Mã MC</th>
                <th className="py-2.5 px-4">Tên minh chứng</th>
                <th className="py-2.5 px-4 w-44 whitespace-nowrap">Phụ trách</th>
                <th className="py-2.5 px-4 w-36 whitespace-nowrap">Trạng thái</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {standards.map((std) => {
                const stdCollapsed = !!collapsedIds[std.id];
                const stdCount = std.criteria.reduce((s, c) => s + c.evidences.length, 0);
                if (stdCount === 0) return null;

                return (
                  <React.Fragment key={std.id}>
                    <tr className="bg-slate-50/90">
                      <td colSpan={4} className="py-2.5 px-4">
                        <button
                          type="button"
                          onClick={() => toggleNode(std.id)}
                          className="flex items-center gap-2 text-left w-full text-xs font-semibold text-slate-900 cursor-pointer"
                        >
                          {stdCollapsed ? (
                            <ChevronRight className="w-4 h-4 text-slate-500 shrink-0" />
                          ) : (
                            <ChevronDown className="w-4 h-4 text-slate-500 shrink-0" />
                          )}
                          <span className="font-mono text-blue-800">{std.code}</span>
                          <span>{std.name}</span>
                          <span className="text-slate-400 font-normal ml-auto tabular-nums">
                            {stdCount} MC
                          </span>
                        </button>
                      </td>
                    </tr>

                    {!stdCollapsed &&
                      std.criteria.map((crit) => {
                        if (crit.evidences.length === 0) return null;
                        const critCollapsed = !!collapsedIds[crit.id];
                        return (
                          <React.Fragment key={crit.id}>
                            <tr className="bg-white">
                              <td colSpan={4} className="py-2 pl-9 pr-4">
                                <button
                                  type="button"
                                  onClick={() => toggleNode(crit.id)}
                                  className="flex items-center gap-1.5 text-left w-full text-xs font-medium text-slate-700 cursor-pointer"
                                >
                                  {critCollapsed ? (
                                    <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                                  ) : (
                                    <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                                  )}
                                  <span className="font-mono text-slate-800">{crit.code}</span>
                                  <span className="text-slate-600">{crit.name}</span>
                                </button>
                              </td>
                            </tr>

                            {!critCollapsed &&
                              crit.evidences.map((ev) => {
                                const isSelected = ev.id === selectedEvidenceId;
                                const statusColor = ev.status
                                  ? STATUS_COLORS[ev.status]
                                  : 'text-slate-400';

                                return (
                                  <tr
                                    key={ev.id}
                                    onClick={() => onSelectEvidence(ev)}
                                    className={`cursor-pointer transition-colors ${
                                      isSelected ? 'bg-blue-50/70' : 'hover:bg-slate-50'
                                    }`}
                                  >
                                    <td className="py-3 pl-14 pr-4 align-top whitespace-nowrap font-mono text-xs font-semibold text-slate-900 tabular-nums">
                                      {ev.code}
                                      {ev.currentVersionNo && (
                                        <span className="block font-normal text-[11px] text-slate-400 mt-0.5">
                                          v{ev.currentVersionNo} · {ev.boxCode}
                                        </span>
                                      )}
                                    </td>

                                    <td className="py-3 px-4 align-top">
                                      <div className="text-sm text-slate-900 leading-snug">{ev.title}</div>
                                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 mt-1">
                                        {ev.originalFilename && (
                                          <span className="font-mono text-[11px] text-slate-500">
                                            {ev.originalFilename}
                                          </span>
                                        )}
                                        {ev.duplicateCount > 0 && (
                                          <span className="inline-flex items-center gap-1 text-amber-700 font-medium">
                                            <AlertTriangle className="w-3 h-3" />
                                            {ev.duplicateCount} nghi vấn trùng lặp
                                          </span>
                                        )}
                                      </div>
                                    </td>

                                    <td className="py-3 px-4 align-top whitespace-nowrap text-xs text-slate-700">
                                      <div>{ev.ownerName}</div>
                                      <div className="text-[11px] text-slate-400 mt-0.5">{ev.orgUnitName}</div>
                                    </td>

                                    <td className="py-3 px-4 align-top whitespace-nowrap text-xs">
                                      <span className={`font-medium ${statusColor}`}>{ev.statusLabel}</span>
                                      {ev.status && (
                                        <span className="block font-mono text-[11px] text-slate-400 mt-0.5">
                                          {ev.status}
                                        </span>
                                      )}
                                    </td>
                                  </tr>
                                );
                              })}
                          </React.Fragment>
                        );
                      })}
                  </React.Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

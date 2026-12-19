import React, { useEffect, useMemo, useState } from "react";
import {
  ChevronDown,
  ChevronRight,
  FileEdit,
  FileText,
  FolderOpen,
  FolderTree,
  Loader2,
  Search,
  Upload,
  X,
} from "lucide-react";
import { fetchEvidenceTree } from "../../../api/evidenceService";
import { useContextStore } from "../../../store/useContextStore";

const SOURCE_LABELS = {
  TEMPLATE: "Từ mẫu NĐ 30",
  EDITOR: "Biên tập",
  UPLOAD: "Tải lên từ ngoài",
  RESTORE: "Khôi phục",
  AUTOFIX: "Tự sửa NĐ 30",
};

function formatCompactSize(bytes) {
  if (!bytes || bytes <= 0) return "0 KB";
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export default function TreeDocPickerModal({
  open,
  currentEvidenceId,
  onClose,
  onPick,
}) {
  const standardSetId = useContextStore((s) => s.standardSetId);
  const programId = useContextStore((s) => s.programId);

  const [treeData, setTreeData] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [onlyWithFiles, setOnlyWithFiles] = useState(true);
  const [openStds, setOpenStds] = useState({});
  const [openCrits, setOpenCrits] = useState({});
  const [openEvs, setOpenEvs] = useState({});

  useEffect(() => {
    if (!open) return undefined;
    const handleKey = (e) => {
      if (e.key === "Escape") onClose?.();
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [open, onClose]);

  useEffect(() => {
    if (!open) return undefined;
    const controller = new AbortController();
    setLoading(true);
    setError("");
    fetchEvidenceTree({ standardSetId, programId }, { signal: controller.signal })
      .then((standards) => {
        if (controller.signal.aborted) return;
        const list = standards || [];
        setTreeData(list);

        const nextStds = {};
        const nextCrits = {};
        const nextEvs = {};
        list.forEach((std) => {
          let stdHasTarget = false;
          std.criteria.forEach((crit) => {
            let critHasTarget = false;
            crit.evidences.forEach((ev) => {
              const hasFiles = Array.isArray(ev.versions) && ev.versions.length > 0;
              if (ev.id === currentEvidenceId || hasFiles) {
                if (ev.id === currentEvidenceId) {
                  nextEvs[ev.id] = true;
                  critHasTarget = true;
                } else if (Object.keys(nextEvs).length < 4 && hasFiles) {
                  nextEvs[ev.id] = true;
                  critHasTarget = true;
                }
              }
            });
            if (critHasTarget) {
              nextCrits[crit.id] = true;
              stdHasTarget = true;
            }
          });
          if (stdHasTarget) nextStds[std.id] = true;
        });

        if (Object.keys(nextStds).length === 0 && list[0]) {
          nextStds[list[0].id] = true;
          if (list[0].criteria?.[0]) nextCrits[list[0].criteria[0].id] = true;
        }
        setOpenStds(nextStds);
        setOpenCrits(nextCrits);
        setOpenEvs(nextEvs);
      })
      .catch((err) => {
        if (!controller.signal.aborted) {
          setError(err?.message || "Không thể nạp cây thư mục minh chứng.");
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [open, standardSetId, programId, currentEvidenceId]);

  const filteredTree = useMemo(() => {
    const q = query.trim().toLowerCase();
    return treeData
      .map((std) => {
        const stdMatch =
          q && (std.code.toLowerCase().includes(q) || std.name.toLowerCase().includes(q));
        const criteria = std.criteria
          .map((crit) => {
            const critMatch =
              q && (crit.code.toLowerCase().includes(q) || crit.name.toLowerCase().includes(q));
            const evidences = crit.evidences
              .map((ev) => {
                const versions = Array.isArray(ev.versions) ? ev.versions : [];
                if (onlyWithFiles && versions.length === 0) return null;
                if (!q || stdMatch || critMatch) return { ...ev, versions };
                const evMatch =
                  ev.code.toLowerCase().includes(q) ||
                  ev.title.toLowerCase().includes(q);
                const matchingVers = versions.filter((v) =>
                  (v.fileName || "").toLowerCase().includes(q)
                );
                if (!evMatch && matchingVers.length === 0) return null;
                return {
                  ...ev,
                  versions: evMatch ? versions : matchingVers,
                };
              })
              .filter(Boolean);
            if (evidences.length === 0) return null;
            return { ...crit, evidences };
          })
          .filter(Boolean);
        if (criteria.length === 0) return null;
        return { ...std, criteria };
      })
      .filter(Boolean);
  }, [treeData, query, onlyWithFiles]);

  const totalDocs = useMemo(
    () =>
      filteredTree.reduce(
        (sum, std) =>
          sum +
          std.criteria.reduce(
            (cSum, crit) =>
              cSum + crit.evidences.reduce((eSum, ev) => eSum + ev.versions.length, 0),
            0
          ),
        0
      ),
    [filteredTree]
  );

  if (!open) return null;

  const autoExpand = Boolean(query.trim());

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Chọn văn bản từ cây thư mục để điều chỉnh"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl max-h-[85vh] rounded-xl border border-[var(--qems-border)] bg-[var(--qems-bg-surface)] shadow-2xl flex flex-col overflow-hidden"
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-[var(--qems-border)] flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5 min-w-0">
            <span className="w-9 h-9 rounded-lg bg-[var(--qems-accent-soft)] text-[var(--qems-accent)] flex items-center justify-center shrink-0">
              <FolderTree className="w-4.5 h-4.5" />
            </span>
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-[var(--qems-text-primary)]">
                Chọn văn bản từ cây thư mục
              </h3>
              <p className="text-xs text-[var(--qems-text-muted)] mt-0.5">
                Mở bất kỳ tệp/phiên bản nào để chỉnh sửa nội dung cập nhật và chuẩn hóa thể thức NĐ 30 (luôn lưu thành phiên bản mới).
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng hộp chọn văn bản"
            className="p-1.5 rounded-lg text-[var(--qems-text-muted)] hover:text-[var(--qems-text-primary)] hover:bg-[var(--qems-bg-hover)]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Search & filter bar */}
        <div className="px-5 py-3 bg-[var(--qems-bg-subtle)] border-b border-[var(--qems-border)] flex flex-wrap items-center gap-2.5">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="w-3.5 h-3.5 text-[var(--qems-text-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Tìm theo mã MC, tên minh chứng hoặc tên tệp..."
              autoFocus
              className="w-full h-9 pl-8 pr-3 text-xs bg-[var(--qems-bg-surface)] text-[var(--qems-text-primary)] border border-[var(--qems-border)] rounded-lg focus:outline-none focus:border-[var(--qems-accent)]"
            />
          </div>

          <label className="inline-flex items-center gap-1.5 text-xs text-[var(--qems-text-secondary)] cursor-pointer select-none">
            <input
              type="checkbox"
              checked={onlyWithFiles}
              onChange={(e) => setOnlyWithFiles(e.target.checked)}
              className="rounded border-[var(--qems-border-strong)]"
            />
            Chỉ hiện thư mục có tệp ({totalDocs})
          </label>
        </div>

        {/* Tree body */}
        <div className="flex-1 min-h-[260px] overflow-y-auto qems-scroll p-3 space-y-1.5">
          {loading ? (
            <div className="py-12 flex items-center justify-center gap-2 text-xs text-[var(--qems-text-muted)]">
              <Loader2 className="w-4 h-4 animate-spin text-[var(--qems-accent)]" />
              Đang nạp cây thư mục minh chứng...
            </div>
          ) : error ? (
            <p className="py-10 text-center text-xs text-[#DC2626]">{error}</p>
          ) : filteredTree.length === 0 ? (
            <div className="py-10 text-center space-y-2">
              <FolderOpen className="w-8 h-8 text-[var(--qems-text-faint)] mx-auto" />
              <p className="text-xs font-semibold text-[var(--qems-text-primary)]">
                Không tìm thấy văn bản phù hợp
              </p>
              <p className="text-[11px] text-[var(--qems-text-muted)]">
                Thử đổi từ khóa tìm kiếm hoặc bỏ chọn lọc &ldquo;Chỉ hiện thư mục có tệp&rdquo;.
              </p>
            </div>
          ) : (
            filteredTree.map((std) => {
              const stdOpen = autoExpand || Boolean(openStds[std.id]);
              return (
                <div key={std.id} className="space-y-1">
                  <button
                    type="button"
                    onClick={() =>
                      setOpenStds((p) => ({ ...p, [std.id]: !stdOpen }))
                    }
                    className="w-full px-2.5 py-2 rounded-lg flex items-center gap-2 text-left hover:bg-[var(--qems-bg-hover)] text-xs font-bold text-[var(--qems-text-primary)]"
                  >
                    {stdOpen ? (
                      <ChevronDown className="w-3.5 h-3.5 text-[var(--qems-text-muted)] shrink-0" />
                    ) : (
                      <ChevronRight className="w-3.5 h-3.5 text-[var(--qems-text-muted)] shrink-0" />
                    )}
                    <span className="truncate">
                      {std.code}: {std.name}
                    </span>
                  </button>

                  {stdOpen && (
                    <div className="pl-4 space-y-1">
                      {std.criteria.map((crit) => {
                        const critOpen = autoExpand || Boolean(openCrits[crit.id]);
                        return (
                          <div key={crit.id} className="space-y-1">
                            <button
                              type="button"
                              onClick={() =>
                                setOpenCrits((p) => ({ ...p, [crit.id]: !critOpen }))
                              }
                              className="w-full px-2.5 py-1.5 rounded-md flex items-center gap-2 text-left hover:bg-[var(--qems-bg-hover)] border-l border-[var(--qems-border)] text-xs font-semibold text-[var(--qems-text-secondary)]"
                            >
                              {critOpen ? (
                                <ChevronDown className="w-3 h-3 text-[var(--qems-text-faint)] shrink-0" />
                              ) : (
                                <ChevronRight className="w-3 h-3 text-[var(--qems-text-faint)] shrink-0" />
                              )}
                              <span className="truncate">
                                Tiêu chí {crit.code}: {crit.name}
                              </span>
                            </button>

                            {critOpen && (
                              <div className="pl-5 space-y-1">
                                {crit.evidences.map((ev) => {
                                  const evOpen = autoExpand || Boolean(openEvs[ev.id]);
                                  const hasFiles = ev.versions.length > 0;
                                  return (
                                    <div key={ev.id} className="space-y-1">
                                      <button
                                        type="button"
                                        onClick={() => {
                                          if (hasFiles) {
                                            setOpenEvs((p) => ({
                                              ...p,
                                              [ev.id]: !evOpen,
                                            }));
                                          }
                                        }}
                                        className={`w-full px-2.5 py-1.5 rounded-md flex items-center justify-between gap-2 text-left border-l border-[var(--qems-border)] ${
                                          ev.id === currentEvidenceId
                                            ? "bg-[var(--qems-accent-soft)]/60"
                                            : "hover:bg-[var(--qems-bg-hover)]"
                                        }`}
                                      >
                                        <span className="flex items-center gap-2 min-w-0">
                                          {hasFiles ? (
                                            evOpen ? (
                                              <ChevronDown className="w-3 h-3 text-[var(--qems-text-faint)] shrink-0" />
                                            ) : (
                                              <ChevronRight className="w-3 h-3 text-[var(--qems-text-faint)] shrink-0" />
                                            )
                                          ) : (
                                            <span className="w-3 shrink-0" />
                                          )}
                                          <span className="font-mono text-xs font-semibold text-[var(--qems-accent)] shrink-0">
                                            {ev.code}
                                          </span>
                                          <span className="text-xs text-[var(--qems-text-primary)] truncate">
                                            {ev.title}
                                          </span>
                                        </span>
                                        <span className="text-[11px] font-mono text-[var(--qems-text-muted)] shrink-0">
                                          {ev.versions.length} tệp
                                        </span>
                                      </button>

                                      {evOpen && hasFiles && (
                                        <div className="pl-6 space-y-1">
                                          {ev.versions.map((ver) => {
                                            const isPdf =
                                              ver.mimeType === "application/pdf" ||
                                              String(ver.fileName || "")
                                                .toLowerCase()
                                                .endsWith(".pdf");
                                            const isUpload = ver.source === "UPLOAD";
                                            return (
                                              <div
                                                key={ver.id}
                                                className="px-3 py-2 rounded-lg border border-[var(--qems-border)] bg-[var(--qems-bg-surface)] hover:border-[var(--qems-accent)]/60 hover:bg-[var(--qems-accent-soft)]/30 flex items-center justify-between gap-3 transition-colors"
                                              >
                                                <div className="flex items-center gap-2.5 min-w-0">
                                                  <FileText
                                                    className={`w-4 h-4 shrink-0 ${
                                                      isPdf ? "text-[#DC2626]" : "text-[#2563EB]"
                                                    }`}
                                                  />
                                                  <div className="min-w-0">
                                                    <p className="font-mono text-xs font-medium text-[var(--qems-text-primary)] truncate">
                                                      {ver.fileName}
                                                    </p>
                                                    <p className="text-[11px] text-[var(--qems-text-muted)] flex items-center gap-1.5 flex-wrap">
                                                      <span className="font-mono">v{ver.versionNo}</span>
                                                      <span>·</span>
                                                      <span>{formatCompactSize(ver.sizeBytes)}</span>
                                                      <span>·</span>
                                                      <span
                                                        className={`inline-flex items-center gap-0.5 ${
                                                          isUpload
                                                            ? "font-medium text-[#047857]"
                                                            : ""
                                                        }`}
                                                      >
                                                        {isUpload && (
                                                          <Upload className="w-2.5 h-2.5" />
                                                        )}
                                                        {SOURCE_LABELS[ver.source] || ver.source}
                                                      </span>
                                                    </p>
                                                  </div>
                                                </div>

                                                <button
                                                  type="button"
                                                  onClick={() => {
                                                    onPick?.({
                                                      standardId: std.id,
                                                      criterionId: crit.id,
                                                      evidenceId: ev.id,
                                                      versionId: ver.id,
                                                    });
                                                    onClose?.();
                                                  }}
                                                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-semibold text-white bg-[var(--qems-accent)] rounded-lg hover:bg-[var(--qems-accent-hover)] shrink-0"
                                                >
                                                  <FileEdit className="w-3 h-3" />
                                                  Điều chỉnh
                                                </button>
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
                      })}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3 bg-[var(--qems-bg-subtle)] border-t border-[var(--qems-border)] flex items-center justify-between gap-2 text-xs text-[var(--qems-text-muted)]">
          <span>Bản gốc được giữ nguyên; bản cập nhật sẽ lưu thành phiên bản mới.</span>
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-1.5 text-xs font-medium text-[var(--qems-text-secondary)] bg-[var(--qems-bg-surface)] border border-[var(--qems-border)] rounded-lg hover:bg-[var(--qems-bg-hover)]"
          >
            Đóng
          </button>
        </div>
      </div>
    </div>
  );
}

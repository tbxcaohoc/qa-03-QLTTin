import React, { useMemo, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  Download,
  Eye,
  FileCheck2,
  FileEdit,
  GitCompare,
  GitCommitHorizontal,
  RefreshCw,
  RotateCcw,
  Star,
  Table2,
} from "lucide-react";
import {
  compareVersions,
  fetchNd30RulesConfig,
  recheckVersionFormat,
  restoreVersion,
} from "../../api/evidenceService";
import { useAuthStore } from "../../store/useAuthStore";
import { useQemsStore } from "../../store/useQemsStore";
import { EmptyState } from "../common/ListStates";
import StatusBadge from "../common/StatusBadge";
import CompareDrawer from "./CompareDrawer";
import FormatReportDrawer from "./FormatReportDrawer";
import FormatScoreBadge from "./FormatScoreBadge";

const SOURCE_LABELS = {
  TEMPLATE: "Từ mẫu",
  EDITOR: "Biên tập",
  UPLOAD: "Tải lên",
  RESTORE: "Khôi phục",
};

function formatSize(bytes) {
  if (!bytes) return "0 B";
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatDateTime(iso) {
  if (!iso) return "—";
  try {
    return new Intl.DateTimeFormat("vi-VN", {
      timeZone: "Asia/Ho_Chi_Minh",
      dateStyle: "short",
      timeStyle: "short",
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export default function VersionHistory({
  evidence,
  activeRuleSetVersion: activeRuleSetProp = "",
  onPreview,
  onDownload,
  onRestored,
  onSwitchToTemplate,
  onEditNd30 = undefined,
}) {
  const currentRole = useAuthStore((s) => s.currentRole);
  const can = useAuthStore((s) => s.can);
  const addToast = useQemsStore((s) => s.addToast);
  const openConfirm = useQemsStore((s) => s.openConfirm);

  const canRestore = can("restore");

  const [viewMode, setViewMode] = useState("table"); // "table" | "timeline"
  const [sortOrder, setSortOrder] = useState("desc"); // "desc" | "asc"
  const [selectedIds, setSelectedIds] = useState([]);
  const [comparing, setComparing] = useState(false);
  const [comparisonResult, setComparisonResult] = useState(null);
  const [reportVersion, setReportVersion] = useState(null);
  const [recheckingId, setRecheckingId] = useState(null);
  const [fetchedRuleVersion, setFetchedRuleVersion] = useState("ND30-2020.1");

  React.useEffect(() => {
    if (activeRuleSetProp) return undefined;
    let cancelled = false;
    const controller = new AbortController();
    fetchNd30RulesConfig({ signal: controller.signal })
      .then((cfg) => {
        if (!cancelled && cfg?.rule_set_version) {
          setFetchedRuleVersion(cfg.rule_set_version);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [activeRuleSetProp]);

  const activeRuleSetVersion = activeRuleSetProp || fetchedRuleVersion;

  const rawVersions = evidence.versions || [];
  const versions = useMemo(() => {
    return [...rawVersions].sort((a, b) => {
      const diff = (Number(a.versionNo) || 0) - (Number(b.versionNo) || 0);
      if (diff !== 0) {
        return sortOrder === "asc" ? diff : -diff;
      }
      const timeA = new Date(a.createdAt || 0).getTime();
      const timeB = new Date(b.createdAt || 0).getTime();
      return sortOrder === "asc" ? timeA - timeB : timeB - timeA;
    });
  }, [rawVersions, sortOrder]);

  const toggleSelectForCompare = (verId) => {
    setSelectedIds((prev) => {
      if (prev.includes(verId)) return prev.filter((id) => id !== verId);
      if (prev.length >= 2) return [prev[1], verId];
      return [...prev, verId];
    });
  };

  const handleOpenCompare = async () => {
    if (selectedIds.length !== 2) return;
    setComparing(true);
    try {
      const result = await compareVersions({
        evidenceId: evidence.id,
        versionAId: selectedIds[0],
        versionBId: selectedIds[1],
      });
      setComparisonResult(result);
    } catch (err) {
      addToast({
        type: "error",
        title: "Không thể so sánh phiên bản",
        message: err?.message || "Vui lòng chọn 2 phiên bản hợp lệ.",
      });
    } finally {
      setComparing(false);
    }
  };

  const handleRestoreClick = (ver) => {
    openConfirm({
      title: `Khôi phục từ phiên bản v${ver.versionNo}?`,
      description: `Hệ thống sẽ tạo phiên bản mới (Đang soạn) sao chép nội dung từ v${ver.versionNo} mà không ghi đè lịch sử và không đổi bản hiện hành.`,
      confirmLabel: "Xác nhận khôi phục",
      tone: "primary",
      onConfirm: async () => {
        const { version } = await restoreVersion({
          evidenceId: evidence.id,
          sourceVersionId: ver.id,
          actorName: currentRole.userName,
        });
        addToast({
          type: "success",
          title: "Khôi phục thành công",
          message: `Đã tạo phiên bản mới v${version.versionNo} từ v${ver.versionNo}.`,
        });
        onRestored?.();
      },
    });
  };

  const handleRecheckVersion = async (ver) => {
    if (!ver) return;
    setRecheckingId(ver.id);
    try {
      const res = await recheckVersionFormat({
        evidenceId: evidence.id,
        versionId: ver.id,
        actorName: currentRole.userName,
      });
      if (reportVersion?.id === ver.id) {
        setReportVersion((prev) =>
          prev
            ? {
                ...prev,
                ruleSetVersion: res.rule_set_version,
                formatScore: res.total_score,
                formatGrade: res.grade,
                formatCheck: res.report,
              }
            : prev
        );
      }
      addToast({
        type: "success",
        title: "Đã kiểm tra lại thể thức",
        message: `Phiên bản đạt ${res.total_score}/100 (Loại ${res.grade}) theo bộ quy tắc ${res.rule_set_version}.`,
      });
      onRestored?.();
    } catch (err) {
      addToast({
        type: "error",
        title: "Kiểm tra lại thất bại",
        message: err?.message || "Không thể soát lại thể thức cho phiên bản này.",
      });
    } finally {
      setRecheckingId(null);
    }
  };

  if (versions.length === 0) {
    return (
      <EmptyState
        title="Chưa có phiên bản nào"
        description="Hãy tạo văn bản từ mẫu hoặc tải lên từ ngoài để khởi tạo lịch sử phiên bản."
        actionLabel="Tạo từ mẫu ngay"
        onAction={onSwitchToTemplate}
      />
    );
  }

  return (
    <div className="space-y-3">
      {/* Thanh điều khiển: Chuyển Bảng / Timeline + Nút So sánh */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex rounded-lg border border-[var(--qems-border)] bg-[var(--qems-bg-subtle)] p-0.5 text-xs">
          <button
            type="button"
            onClick={() => setViewMode("table")}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md font-medium transition-colors ${
              viewMode === "table"
                ? "bg-[var(--qems-bg-surface)] text-[var(--qems-accent)] shadow-xs"
                : "text-[var(--qems-text-muted)] hover:text-[var(--qems-text-primary)]"
            }`}
          >
            <Table2 className="w-3.5 h-3.5" />
            Dạng bảng
          </button>
          <button
            type="button"
            onClick={() => setViewMode("timeline")}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md font-medium transition-colors ${
              viewMode === "timeline"
                ? "bg-[var(--qems-bg-surface)] text-[var(--qems-accent)] shadow-xs"
                : "text-[var(--qems-text-muted)] hover:text-[var(--qems-text-primary)]"
            }`}
          >
            <GitCommitHorizontal className="w-3.5 h-3.5" />
            Dòng thời gian
          </button>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-xs text-[var(--qems-text-muted)]">
            Đã chọn so sánh:{" "}
            <strong className="font-mono text-[var(--qems-text-primary)]">{selectedIds.length}/2</strong>
          </span>
          <button
            type="button"
            disabled={selectedIds.length !== 2 || comparing}
            title={
              selectedIds.length !== 2
                ? "Chọn đúng 2 phiên bản để mở bảng so sánh song song"
                : "Mở so sánh 2 phiên bản"
            }
            onClick={handleOpenCompare}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-[var(--qems-accent)] rounded-lg hover:bg-[var(--qems-accent-hover)] disabled:bg-[var(--qems-border-strong)] disabled:text-[var(--qems-text-muted)] disabled:cursor-not-allowed transition-colors"
          >
            <GitCompare className="w-3.5 h-3.5" />
            {comparing ? "Đang đối chiếu..." : "So sánh"}
          </button>
        </div>
      </div>

      {/* Dạng bảng */}
      {viewMode === "table" ? (
        <div className="overflow-x-auto border border-[var(--qems-border)] rounded-xl">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-[var(--qems-bg-subtle)] border-b border-[var(--qems-border)] text-xs font-semibold text-[var(--qems-text-muted)]">
                <th className="py-2.5 px-3 w-9 text-center">So sánh</th>
                <th className="py-2.5 px-3">
                  <button
                    type="button"
                    onClick={() => setSortOrder((prev) => (prev === "desc" ? "asc" : "desc"))}
                    className="inline-flex items-center gap-1 hover:text-[var(--qems-text-primary)]"
                    aria-label="Sắp xếp theo số phiên bản"
                  >
                    Phiên bản
                    {sortOrder === "desc" ? (
                      <ArrowDown className="w-3 h-3 text-[var(--qems-accent)]" />
                    ) : (
                      <ArrowUp className="w-3 h-3 text-[var(--qems-accent)]" />
                    )}
                  </button>
                </th>
                <th className="py-2.5 px-3">Ngôn ngữ</th>
                <th className="py-2.5 px-3">Nguồn</th>
                <th className="py-2.5 px-3">Người tạo</th>
                <th className="py-2.5 px-3">Thời điểm</th>
                <th className="py-2.5 px-3">Kích thước</th>
                <th className="py-2.5 px-3">Trạng thái</th>
                <th className="py-2.5 px-3">Thể thức</th>
                <th className="py-2.5 px-3 text-center">Hiện hành</th>
                <th className="py-2.5 px-3 text-right">Hành động</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--qems-border)] text-xs">
              {versions.map((ver) => {
                const isCurrent = evidence.currentVersionId === ver.id;
                const isChecked = selectedIds.includes(ver.id);
                return (
                  <tr
                    key={ver.id}
                    className={`transition-colors ${
                      isChecked ? "bg-[var(--qems-accent-soft)]/50" : "hover:bg-[var(--qems-bg-hover)]/60"
                    }`}
                  >
                    <td className="py-3 px-3 text-center">
                      <input
                        type="checkbox"
                        checked={isChecked}
                        onChange={() => toggleSelectForCompare(ver.id)}
                        aria-label={`Chọn phiên bản v${ver.versionNo} để so sánh`}
                        className="rounded border-[var(--qems-border-strong)] text-[var(--qems-accent)] cursor-pointer"
                      />
                    </td>
                    <td className="py-3 px-3">
                      <span className="font-mono font-bold text-[var(--qems-text-primary)]">
                        v{ver.versionNo}
                      </span>
                      <p className="text-[11px] text-[var(--qems-text-muted)] truncate max-w-[160px]">
                        {ver.fileName}
                      </p>
                    </td>
                    <td className="py-3 px-3 font-mono uppercase text-[var(--qems-text-secondary)]">
                      {ver.languageCode}
                    </td>
                    <td className="py-3 px-3 text-[var(--qems-text-secondary)]">
                      {SOURCE_LABELS[ver.source] || ver.source}
                    </td>
                    <td className="py-3 px-3 font-medium text-[var(--qems-text-primary)] whitespace-nowrap">
                      {ver.createdBy}
                    </td>
                    <td className="py-3 px-3 text-[var(--qems-text-muted)] tabular-nums whitespace-nowrap">
                      {formatDateTime(ver.createdAt)}
                    </td>
                    <td className="py-3 px-3 font-mono text-[var(--qems-text-secondary)] whitespace-nowrap">
                      {formatSize(ver.sizeBytes)}
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap">
                      <StatusBadge status={ver.status} />
                    </td>
                    <td className="py-3 px-3">
                      <div className="flex flex-col items-start gap-1">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <FormatScoreBadge version={ver} compact />
                          <button
                            type="button"
                            onClick={() => setReportVersion(ver)}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium text-[var(--qems-accent)] bg-[var(--qems-accent-soft)] hover:opacity-90 whitespace-nowrap"
                          >
                            <FileCheck2 className="w-3 h-3" />
                            Xem báo cáo
                          </button>
                        </div>
                        {ver.ruleSetVersion &&
                          activeRuleSetVersion &&
                          ver.ruleSetVersion !== activeRuleSetVersion && (
                            <button
                              type="button"
                              disabled={recheckingId === ver.id}
                              onClick={() => handleRecheckVersion(ver)}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold text-[#B45309] bg-[#FFFBEB] border border-[#FDE68A] hover:bg-[#FEF3C7] disabled:opacity-50 whitespace-nowrap"
                            >
                              <RefreshCw
                                className={`w-3 h-3 ${recheckingId === ver.id ? "animate-spin" : ""}`}
                              />
                              {recheckingId === ver.id
                                ? "Đang soát..."
                                : "Kiểm tra lại theo quy tắc mới"}
                            </button>
                          )}
                      </div>
                    </td>
                    <td className="py-3 px-3 text-center">
                      {isCurrent ? (
                        <span
                          title="Phiên bản hiện hành đang sử dụng"
                          className="inline-flex items-center justify-center"
                        >
                          <Star className="w-4 h-4 fill-[#D97706] text-[#D97706]" />
                        </span>
                      ) : (
                        <span className="text-[var(--qems-text-faint)]">—</span>
                      )}
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap">
                      <div className="flex items-center justify-end gap-1">
                        <button
                          type="button"
                          onClick={() => onPreview?.(ver)}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[var(--qems-text-primary)] bg-[var(--qems-bg-surface)] border border-[var(--qems-border)] hover:bg-[var(--qems-accent-soft)] hover:text-[var(--qems-accent)]"
                        >
                          <Eye className="w-3 h-3" />
                          Xem
                        </button>
                        {onEditNd30 && (
                          <button
                            type="button"
                            onClick={() => onEditNd30(ver)}
                            title={`Mở v${ver.versionNo} trong Soạn thảo để điều chỉnh nội dung theo NĐ 30`}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-md font-medium text-[var(--qems-accent)] bg-[var(--qems-accent-soft)] border border-[var(--qems-accent-border)] hover:opacity-90"
                          >
                            <FileEdit className="w-3 h-3" />
                            Sửa NĐ 30
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onDownload?.(ver, "docx")}
                          title="Tải bản Word"
                          className="px-2 py-1 rounded-md text-[var(--qems-text-primary)] bg-[var(--qems-bg-surface)] border border-[var(--qems-border)] hover:bg-[var(--qems-bg-hover)]"
                        >
                          DOCX
                        </button>
                        <button
                          type="button"
                          onClick={() => onDownload?.(ver, "pdf")}
                          title="Tải bản PDF"
                          className="px-2 py-1 rounded-md text-[var(--qems-text-primary)] bg-[var(--qems-bg-surface)] border border-[var(--qems-border)] hover:bg-[var(--qems-bg-hover)]"
                        >
                          PDF
                        </button>
                        <button
                          type="button"
                          disabled={!canRestore}
                          title={
                            !canRestore
                              ? `Vai trò "${currentRole.label}" không có quyền khôi phục phiên bản.`
                              : `Khôi phục từ v${ver.versionNo} thành bản nháp mới`
                          }
                          onClick={() => handleRestoreClick(ver)}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[var(--qems-text-primary)] bg-[var(--qems-bg-surface)] border border-[var(--qems-border)] hover:bg-[var(--qems-bg-hover)] disabled:opacity-45 disabled:cursor-not-allowed"
                        >
                          <RotateCcw className="w-3 h-3" />
                          Khôi phục
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        /* Dạng dòng thời gian dọc */
        <ol className="relative border-l-2 border-[var(--qems-border)] ml-3 pl-5 space-y-4 py-1">
          {versions.map((ver) => {
            const isCurrent = evidence.currentVersionId === ver.id;
            const isChecked = selectedIds.includes(ver.id);
            return (
              <li key={ver.id} className="relative">
                <span
                  className={`absolute -left-[27px] top-3 w-3 h-3 rounded-full border-2 border-[var(--qems-bg-surface)] ${
                    isCurrent ? "bg-[#D97706]" : "bg-[var(--qems-accent)]"
                  }`}
                />
                <div
                  className={`rounded-xl border p-3.5 transition-colors ${
                    isChecked
                      ? "border-[var(--qems-accent)] bg-[var(--qems-accent-soft)]/50"
                      : "border-[var(--qems-border)] bg-[var(--qems-bg-surface)]"
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 flex-wrap">
                      <input
                        type="checkbox"
                        checked={isChecked}
                        onChange={() => toggleSelectForCompare(ver.id)}
                        aria-label={`Chọn v${ver.versionNo} để so sánh`}
                        className="rounded border-[var(--qems-border-strong)]"
                      />
                      <span className="font-mono text-xs font-bold text-[var(--qems-text-primary)]">
                        v{ver.versionNo}
                      </span>
                      <StatusBadge status={ver.status} />
                      <FormatScoreBadge version={ver} compact />
                      <span className="text-[11px] px-1.5 py-0.5 rounded bg-[var(--qems-bg-subtle)] border border-[var(--qems-border)] text-[var(--qems-text-secondary)]">
                        {SOURCE_LABELS[ver.source] || ver.source} ·{" "}
                        {ver.languageCode.toUpperCase()}
                      </span>
                      {isCurrent && (
                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#B45309] dark:text-amber-400">
                          <Star className="w-3.5 h-3.5 fill-[#D97706] text-[#D97706]" />
                          Bản hiện hành
                        </span>
                      )}
                    </div>
                    <span className="text-[11px] text-[var(--qems-text-muted)] tabular-nums">
                      {formatDateTime(ver.createdAt)} · {formatSize(ver.sizeBytes)}
                    </span>
                  </div>

                  <p className="text-xs text-[var(--qems-text-secondary)] mt-2">
                    <strong className="font-medium text-[var(--qems-text-primary)]">{ver.createdBy}</strong> —{" "}
                    {ver.changeNote || ver.fileName}
                  </p>

                  <div className="mt-2.5 flex items-center gap-1.5 flex-wrap">
                    <button
                      type="button"
                      onClick={() => onPreview?.(ver)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-xs rounded-md text-[var(--qems-text-primary)] bg-[var(--qems-bg-surface)] border border-[var(--qems-border)] hover:bg-[var(--qems-accent-soft)] hover:text-[var(--qems-accent)]"
                    >
                      <Eye className="w-3 h-3" />
                      Xem PDF
                    </button>
                    {onEditNd30 && (
                      <button
                        type="button"
                        onClick={() => onEditNd30(ver)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs rounded-md font-medium text-[var(--qems-accent)] bg-[var(--qems-accent-soft)] border border-[var(--qems-accent-border)] hover:opacity-90"
                      >
                        <FileEdit className="w-3 h-3" />
                        Sửa NĐ 30
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setReportVersion(ver)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-xs rounded-md text-[var(--qems-accent)] bg-[var(--qems-accent-soft)] border border-[var(--qems-accent-border)] hover:opacity-90"
                    >
                      <FileCheck2 className="w-3 h-3" />
                      Xem báo cáo
                    </button>
                    {ver.ruleSetVersion &&
                      activeRuleSetVersion &&
                      ver.ruleSetVersion !== activeRuleSetVersion && (
                        <button
                          type="button"
                          disabled={recheckingId === ver.id}
                          onClick={() => handleRecheckVersion(ver)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs rounded-md font-semibold text-[#B45309] bg-[#FFFBEB] border border-[#FDE68A] hover:bg-[#FEF3C7] disabled:opacity-50"
                        >
                          <RefreshCw
                            className={`w-3 h-3 ${recheckingId === ver.id ? "animate-spin" : ""}`}
                          />
                          Kiểm tra lại theo quy tắc mới
                        </button>
                      )}
                    <button
                      type="button"
                      onClick={() => onDownload?.(ver, "docx")}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-xs rounded-md text-[var(--qems-text-primary)] bg-[var(--qems-bg-surface)] border border-[var(--qems-border)] hover:bg-[var(--qems-bg-hover)]"
                    >
                      <Download className="w-3 h-3" />
                      Word
                    </button>
                    <button
                      type="button"
                      disabled={!canRestore}
                      title={
                        !canRestore
                          ? `Vai trò "${currentRole.label}" không có quyền khôi phục.`
                          : "Khôi phục phiên bản này"
                      }
                      onClick={() => handleRestoreClick(ver)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-xs rounded-md text-[var(--qems-text-primary)] bg-[var(--qems-bg-surface)] border border-[var(--qems-border)] hover:bg-[var(--qems-bg-hover)] disabled:opacity-45"
                    >
                      <RotateCcw className="w-3 h-3" />
                      Khôi phục
                    </button>
                  </div>
                </div>
              </li>
            );
          })}
        </ol>
      )}

      <CompareDrawer
        open={Boolean(comparisonResult)}
        evidenceCode={evidence.code}
        comparison={comparisonResult}
        onClose={() => setComparisonResult(null)}
      />

      <FormatReportDrawer
        open={Boolean(reportVersion)}
        evidenceCode={evidence.code}
        version={reportVersion}
        activeRuleSetVersion={activeRuleSetVersion}
        rechecking={Boolean(reportVersion && recheckingId === reportVersion.id)}
        onRecheck={handleRecheckVersion}
        onClose={() => setReportVersion(null)}
      />
    </div>
  );
}

import React, { useCallback, useEffect, useState } from "react";
import DuplicateWarning from "./DuplicateWarning";
import PreviewDrawer from "./PreviewDrawer";

const STATUS_META = {
  DRAFT: { label: "Đang soạn", className: "text-amber-800 bg-amber-50 border-amber-200" },
  SUBMITTED: { label: "Chờ duyệt", className: "text-blue-800 bg-blue-50 border-blue-200" },
  APPROVED: { label: "Đã duyệt", className: "text-emerald-800 bg-emerald-50 border-emerald-200" },
  SUPERSEDED: { label: "Đã thay thế", className: "text-slate-600 bg-slate-100 border-slate-200" },
  REJECTED: { label: "Từ chối", className: "text-red-800 bg-red-50 border-red-200" },
};

function formatDateTime(iso) {
  if (!iso) return "—";
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  return new Intl.DateTimeFormat("vi-VN", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(parsed);
}

function formatSize(bytes) {
  if (!bytes) return "0 B";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

/**
 * Tầng V — Bảng Lịch sử phiên bản mở rộng:
 * - Badge trạng thái (Đang soạn / Chờ duyệt / Đã duyệt / Đã thay thế)
 * - Biểu tượng "Bản hiện hành" cho current_version
 * - Chọn 2 dòng để So sánh (metadata + text diff JSON), nút Khôi phục, Xem (PreviewDrawer), Tải
 * - Hiển thị DuplicateWarning khi phát hiện trùng SHA-256
 */
export default function VersionTable({
  evidenceId,
  versions: controlledVersions,
  apiBaseUrl = "",
  authToken = "",
  refreshKey = 0,
  onPreview,
  onRestored,
  onNavigateEvidence,
}) {
  const [rows, setRows] = useState(controlledVersions || []);
  const [loading, setLoading] = useState(!controlledVersions && Boolean(evidenceId));
  const [error, setError] = useState(null);
  const [actionMessage, setActionMessage] = useState(null);
  const [restoringId, setRestoringId] = useState(null);
  const [selectedIds, setSelectedIds] = useState([]);
  const [compareResult, setCompareResult] = useState(null);
  const [comparing, setComparing] = useState(false);
  const [previewVersion, setPreviewVersion] = useState(null);
  const [localRefresh, setLocalRefresh] = useState(0);

  const buildHeaders = useCallback(() => {
    const headers = { Accept: "application/json" };
    if (authToken) {
      headers.Authorization = `Bearer ${authToken}`;
    }
    return headers;
  }, [authToken]);

  useEffect(() => {
    if (Array.isArray(controlledVersions)) {
      setRows(controlledVersions);
      setLoading(false);
      return undefined;
    }
    if (!evidenceId) {
      setRows([]);
      setLoading(false);
      return undefined;
    }

    const controller = new AbortController();
    setLoading(true);
    setError(null);

    fetch(`${apiBaseUrl}/api/evidences/${evidenceId}/versions/`, {
      method: "GET",
      credentials: "include",
      headers: buildHeaders(),
      signal: controller.signal,
    })
      .then(async (resp) => {
        const data = await resp.json().catch(() => []);
        if (!resp.ok) {
          throw new Error(data?.detail || `Không tải được lịch sử phiên bản (HTTP ${resp.status}).`);
        }
        setRows(Array.isArray(data) ? data : []);
      })
      .catch((err) => {
        if (err?.name === "AbortError") return;
        setError(err.message || "Lỗi tải danh sách phiên bản.");
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      });

    return () => controller.abort();
  }, [apiBaseUrl, buildHeaders, controlledVersions, evidenceId, localRefresh, refreshKey]);

  const toggleSelect = (versionId) => {
    setSelectedIds((prev) => {
      if (prev.includes(versionId)) {
        return prev.filter((id) => id !== versionId);
      }
      if (prev.length >= 2) {
        return [prev[1], versionId];
      }
      return [...prev, versionId];
    });
  };

  const handleRestore = async (ver) => {
    setRestoringId(ver.id);
    setError(null);
    setActionMessage(null);
    try {
      const resp = await fetch(`${apiBaseUrl}/api/evidence-versions/${ver.id}/restore/`, {
        method: "POST",
        credentials: "include",
        headers: buildHeaders(),
      });
      const body = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        throw new Error(body.detail || `Khôi phục thất bại (HTTP ${resp.status}).`);
      }
      setActionMessage(
        `Đã khôi phục v${ver.version_no} thành phiên bản nháp mới v${body.version_no} (không thay đổi bản hiện hành).`
      );
      setLocalRefresh((n) => n + 1);
      if (typeof onRestored === "function") {
        onRestored(body);
      }
    } catch (err) {
      setError(err.message || "Lỗi khi khôi phục phiên bản.");
    } finally {
      setRestoringId(null);
    }
  };

  const handleCompare = async () => {
    if (selectedIds.length !== 2) return;
    setComparing(true);
    setError(null);
    try {
      const [aId, bId] = selectedIds;
      const resp = await fetch(
        `${apiBaseUrl}/api/evidence-versions/compare/?a=${encodeURIComponent(aId)}&b=${encodeURIComponent(bId)}`,
        {
          method: "GET",
          credentials: "include",
          headers: buildHeaders(),
        }
      );
      const body = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        throw new Error(body.detail || `So sánh thất bại (HTTP ${resp.status}).`);
      }
      setCompareResult(body);
    } catch (err) {
      setError(err.message || "Lỗi khi so sánh 2 phiên bản.");
    } finally {
      setComparing(false);
    }
  };

  const handleViewClick = (ver) => {
    if (typeof onPreview === "function") {
      onPreview(ver);
      return;
    }
    setPreviewVersion(ver);
  };

  if (loading) {
    return (
      <div className="p-4 text-sm text-slate-500 border border-slate-200 rounded bg-white">
        Đang tải lịch sử phiên bản...
      </div>
    );
  }

  const allDuplicates = rows.flatMap((r) => r.duplicates || []);

  return (
    <div className="space-y-3">
      <DuplicateWarning
        duplicates={allDuplicates}
        onNavigateEvidence={onNavigateEvidence}
      />

      {error && (
        <div className="p-3 text-sm text-red-700 border border-red-200 rounded bg-red-50">
          {error}
        </div>
      )}

      {actionMessage && (
        <div className="p-3 text-sm text-emerald-800 border border-emerald-200 rounded bg-emerald-50">
          {actionMessage}
        </div>
      )}

      <div className="border border-slate-200 rounded bg-white overflow-hidden">
        <div className="flex items-center justify-between px-4 py-2.5 border-b border-slate-200 bg-slate-50">
          <span className="text-xs font-semibold text-slate-600 uppercase tracking-wider">
            Lịch sử phiên bản ({rows.length})
          </span>
          <button
            type="button"
            disabled={selectedIds.length !== 2 || comparing}
            onClick={handleCompare}
            className="px-3 py-1 text-xs font-medium rounded border border-slate-300 bg-white text-slate-800 hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed"
          >
            {comparing ? "Đang so sánh..." : `So sánh (${selectedIds.length}/2)`}
          </button>
        </div>

        {!rows.length ? (
          <div className="p-6 text-sm text-slate-500 text-center">
            Chưa có phiên bản minh chứng nào được lưu trong kho.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-slate-50/60 border-b border-slate-200 text-xs font-semibold text-slate-600 uppercase tracking-wider">
                  <th className="py-2.5 px-3 w-10">Chọn</th>
                  <th className="py-2.5 px-4">Phiên bản</th>
                  <th className="py-2.5 px-4">Ngôn ngữ</th>
                  <th className="py-2.5 px-4">Thời điểm tạo</th>
                  <th className="py-2.5 px-4">Người tạo</th>
                  <th className="py-2.5 px-4">Trạng thái</th>
                  <th className="py-2.5 px-4 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {rows.map((ver) => {
                  const statusInfo = STATUS_META[ver.status] || {
                    label: ver.status_label || ver.status,
                    className: "text-slate-700 bg-slate-50 border-slate-200",
                  };
                  const downloadUrl =
                    ver.download_url || ver.pdf_download_url || ver.docx_download_url;
                  const checked = selectedIds.includes(ver.id);

                  return (
                    <tr key={ver.id || ver.version_no} className="hover:bg-slate-50/70">
                      <td className="py-2.5 px-3">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleSelect(ver.id)}
                          aria-label={`Chọn phiên bản v${ver.version_no} để so sánh`}
                          className="h-4 w-4 rounded border-slate-300 text-blue-600"
                        />
                      </td>
                      <td className="py-2.5 px-4 whitespace-nowrap">
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-semibold text-slate-900 tabular-nums">
                            v{ver.version_no}
                          </span>
                          {ver.is_current && (
                            <span
                              title="Phiên bản hiện hành"
                              className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[11px] font-semibold text-emerald-900 bg-emerald-100 border border-emerald-300 rounded"
                            >
                              <span aria-hidden="true">★</span>
                              <span>Bản hiện hành</span>
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-2.5 px-4 font-mono text-xs uppercase text-slate-700">
                        {ver.language_code || "vi"}
                      </td>
                      <td className="py-2.5 px-4 text-slate-700 tabular-nums">
                        {formatDateTime(ver.created_at)}
                      </td>
                      <td className="py-2.5 px-4 text-slate-700">
                        {ver.created_by_name || "—"}
                      </td>
                      <td className="py-2.5 px-4 whitespace-nowrap">
                        <span
                          className={`inline-block px-2 py-0.5 text-xs font-medium border rounded ${statusInfo.className}`}
                        >
                          {statusInfo.label}
                        </span>
                      </td>
                      <td className="py-2.5 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleViewClick(ver)}
                            className="px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded hover:bg-slate-50"
                          >
                            Xem
                          </button>
                          {downloadUrl && (
                            <a
                              href={downloadUrl}
                              download
                              className="px-2.5 py-1 text-xs font-medium text-blue-700 bg-blue-50 border border-blue-200 rounded hover:bg-blue-100"
                            >
                              Tải
                            </a>
                          )}
                          <button
                            type="button"
                            disabled={restoringId === ver.id}
                            onClick={() => handleRestore(ver)}
                            className="px-2.5 py-1 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-300 rounded hover:bg-slate-100 disabled:opacity-50"
                          >
                            {restoringId === ver.id ? "Đang khôi phục..." : "Khôi phục"}
                          </button>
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

      {compareResult && (
        <div className="border border-slate-200 rounded bg-white overflow-hidden">
          <div className="flex items-center justify-between px-4 py-2.5 bg-slate-50 border-b border-slate-200">
            <span className="text-xs font-semibold text-slate-700">
              So sánh v{compareResult.version_a.version_no} ↔ v{compareResult.version_b.version_no}
              {compareResult.same_sha256 ? " (SHA-256 giống nhau)" : " (SHA-256 khác nhau)"}
            </span>
            <button
              type="button"
              onClick={() => setCompareResult(null)}
              className="px-2 py-0.5 text-xs border border-slate-300 rounded bg-white text-slate-600 hover:bg-slate-100"
            >
              Đóng
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-slate-200 text-xs">
            {[compareResult.version_a, compareResult.version_b].map((meta) => (
              <div key={meta.id} className="p-3 space-y-1">
                <div className="font-mono font-semibold text-slate-900">
                  {meta.evidence_code} · v{meta.version_no} ({meta.source})
                </div>
                <div className="text-slate-600">
                  Người tạo: {meta.created_by_name} · {formatDateTime(meta.created_at)}
                </div>
                <div className="text-slate-600">
                  Kích thước: {formatSize(meta.size_bytes)} · SHA-256:{" "}
                  <span className="font-mono">{(meta.sha256 || "").slice(0, 16)}…</span>
                </div>
              </div>
            ))}
          </div>
          {compareResult.text_diff?.supported && (
            <pre className="p-3 bg-slate-950 text-slate-100 text-xs font-mono overflow-x-auto max-h-80 border-t border-slate-200">
              {compareResult.text_diff.lines.length
                ? compareResult.text_diff.lines.join("\n")
                : "(Không có khác biệt nội dung văn bản DOCX)"}
              {compareResult.text_diff.truncated ? "\n... (Đã cắt ở giới hạn 2.000 dòng)" : ""}
            </pre>
          )}
        </div>
      )}

      <PreviewDrawer
        version={previewVersion}
        apiBaseUrl={apiBaseUrl}
        authToken={authToken}
        onClose={() => setPreviewVersion(null)}
      />
    </div>
  );
}

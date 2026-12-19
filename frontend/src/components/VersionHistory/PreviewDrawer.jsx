import React, { useEffect, useState } from "react";

/**
 * Tầng V — Ngăn xem trước PDF inline (iframe) qua endpoint /api/evidence-versions/<id>/preview/.
 */
export default function PreviewDrawer({
  version,
  apiBaseUrl = "",
  authToken = "",
  onClose,
}) {
  const [blobUrl, setBlobUrl] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (!version) {
      setBlobUrl(null);
      setError(null);
      return undefined;
    }

    const previewUrl =
      version.preview_url || `${apiBaseUrl}/api/evidence-versions/${version.id}/preview/`;

    if (!authToken) {
      setBlobUrl(previewUrl);
      setLoading(false);
      setError(null);
      return undefined;
    }

    let objectUrl = null;
    const controller = new AbortController();
    setLoading(true);
    setError(null);

    fetch(previewUrl, {
      method: "GET",
      credentials: "include",
      headers: { Authorization: `Bearer ${authToken}` },
      signal: controller.signal,
    })
      .then(async (resp) => {
        if (!resp.ok) {
          const body = await resp.json().catch(() => ({}));
          throw new Error(
            body.detail ||
              (resp.status === 502
                ? "Không thể chuyển đổi DOCX sang PDF xem trước (502). Vui lòng tải bản gốc."
                : `Không thể xem trước PDF (HTTP ${resp.status}).`)
          );
        }
        const blob = await resp.blob();
        objectUrl = URL.createObjectURL(blob);
        setBlobUrl(objectUrl);
      })
      .catch((err) => {
        if (err?.name === "AbortError") return;
        setError(err.message || "Lỗi tải bản xem trước PDF.");
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      });

    return () => {
      controller.abort();
      if (objectUrl) {
        URL.revokeObjectURL(objectUrl);
      }
    };
  }, [apiBaseUrl, authToken, version]);

  if (!version) {
    return null;
  }

  const downloadUrl = version.download_url || version.pdf_download_url || version.docx_download_url;

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/40">
      <div className="w-full max-w-4xl h-full bg-white shadow-xl flex flex-col border-l border-slate-200">
        <div className="flex items-center justify-between gap-4 px-5 py-3 border-b border-slate-200 bg-slate-50">
          <div className="min-w-0">
            <h3 className="text-sm font-semibold text-slate-900 truncate">
              Xem trước PDF — Phiên bản v{version.version_no} ({version.language_code || "vi"})
            </h3>
            <p className="text-xs text-slate-500 truncate">
              {version.original_name || "Tập tin minh chứng"}
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {downloadUrl && (
              <a
                href={downloadUrl}
                download
                className="px-3 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 border border-blue-200 rounded hover:bg-blue-100"
              >
                Tải xuống
              </a>
            )}
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded hover:bg-slate-100"
            >
              Đóng
            </button>
          </div>
        </div>

        <div className="flex-1 bg-slate-100 overflow-hidden">
          {loading ? (
            <div className="h-full flex items-center justify-center text-sm text-slate-600">
              Đang chuẩn bị bản PDF xem trước...
            </div>
          ) : error ? (
            <div className="m-6 p-4 text-sm text-red-800 bg-red-50 border border-red-200 rounded">
              {error}
            </div>
          ) : blobUrl ? (
            <iframe
              src={blobUrl}
              title={`Xem trước phiên bản v${version.version_no}`}
              className="w-full h-full border-0"
            />
          ) : null}
        </div>
      </div>
    </div>
  );
}

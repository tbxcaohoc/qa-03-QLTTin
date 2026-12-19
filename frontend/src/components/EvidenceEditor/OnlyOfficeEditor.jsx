import React, { useCallback, useEffect, useRef, useState } from "react";
import { DocumentEditor } from "@onlyoffice/document-editor-react";

const SYNC_STATUS = {
  LOADING: "LOADING",
  READY: "READY",
  DIRTY: "DIRTY",
  AWAITING_CALLBACK: "AWAITING_CALLBACK",
  SAVED_TO_REPO: "SAVED_TO_REPO",
  CONFLICT: "CONFLICT",
  ERROR: "ERROR",
};

const POLL_INTERVAL_MS = 3000;
const MAX_POLL_ATTEMPTS = 20;

/**
 * Tầng V — Trình biên tập OnlyOffice tích hợp kho minh chứng QEMS.
 * Không tin dòng "All changes saved" của OnlyOffice: chỉ hiển thị "Đã lưu vào kho"
 * sau khi backend xác nhận callback đã tạo phiên bản evidence_version mới.
 */
export default function OnlyOfficeEditor({
  versionId,
  apiBaseUrl = "",
  authToken = "",
  pollIntervalMs = POLL_INTERVAL_MS,
  onSavedToRepo,
  onError,
}) {
  const [editorPayload, setEditorPayload] = useState(null);
  const [syncStatus, setSyncStatus] = useState(SYNC_STATUS.LOADING);
  const [statusMessage, setStatusMessage] = useState("Đang tải cấu hình phiên biên tập OnlyOffice...");
  const [savedVersion, setSavedVersion] = useState(null);
  const [errorDetail, setErrorDetail] = useState(null);

  const pollTimerRef = useRef(null);
  const pollAttemptsRef = useRef(0);
  const hasEditedRef = useRef(false);
  const mountedRef = useRef(true);

  const stopPolling = useCallback(() => {
    if (pollTimerRef.current) {
      clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
    pollAttemptsRef.current = 0;
  }, []);

  const buildHeaders = useCallback(() => {
    const headers = { Accept: "application/json" };
    if (authToken) {
      headers.Authorization = `Bearer ${authToken}`;
    }
    return headers;
  }, [authToken]);

  const checkRepositoryCallbackSaved = useCallback(
    async (evidenceId, baseVersionNo) => {
      if (!evidenceId) return false;
      try {
        const resp = await fetch(`${apiBaseUrl}/evidences/${evidenceId}/versions/`, {
          method: "GET",
          credentials: "include",
          headers: buildHeaders(),
        });
        if (!resp.ok) return false;
        const data = await resp.json();
        const versions = Array.isArray(data) ? data : data?.results || [];
        const newestFromEditor = versions.find(
          (v) => Number(v.version_no) > Number(baseVersionNo) && v.source === "EDITOR"
        );
        if (newestFromEditor && mountedRef.current) {
          stopPolling();
          setSavedVersion(newestFromEditor);
          setSyncStatus(SYNC_STATUS.SAVED_TO_REPO);
          setStatusMessage(
            `Đã lưu vào kho (Phiên bản v${newestFromEditor.version_no} — callback đã xác thực SHA-256).`
          );
          if (typeof onSavedToRepo === "function") {
            onSavedToRepo(newestFromEditor);
          }
          return true;
        }
      } catch {
        // Giữ trạng thái chờ callback khi mạng tạm gián đoạn
      }
      return false;
    },
    [apiBaseUrl, buildHeaders, onSavedToRepo, stopPolling]
  );

  const startPollingForCallback = useCallback(
    (evidenceId, baseVersionNo) => {
      stopPolling();
      pollAttemptsRef.current = 0;

      const tick = async () => {
        pollAttemptsRef.current += 1;
        const confirmed = await checkRepositoryCallbackSaved(evidenceId, baseVersionNo);
        if (confirmed || pollAttemptsRef.current >= MAX_POLL_ATTEMPTS) {
          stopPolling();
        }
      };

      void tick();
      pollTimerRef.current = setInterval(tick, pollIntervalMs);
    },
    [checkRepositoryCallbackSaved, pollIntervalMs, stopPolling]
  );

  useEffect(() => {
    mountedRef.current = true;
    stopPolling();
    hasEditedRef.current = false;
    setSavedVersion(null);
    setErrorDetail(null);
    setEditorPayload(null);

    if (!versionId) {
      setSyncStatus(SYNC_STATUS.ERROR);
      setErrorDetail("Thiếu mã phiên bản minh chứng (versionId).");
      return () => {
        mountedRef.current = false;
      };
    }

    const controller = new AbortController();

    async function loadEditorConfig() {
      setSyncStatus(SYNC_STATUS.LOADING);
      setStatusMessage("Đang khởi tạo phiên biên tập OnlyOffice và ký JWT...");
      try {
        const response = await fetch(
          `${apiBaseUrl}/api/evidence-versions/${versionId}/editor-config/`,
          {
            method: "GET",
            credentials: "include",
            headers: buildHeaders(),
            signal: controller.signal,
          }
        );

        const body = await response.json().catch(() => ({}));
        if (!mountedRef.current) return;

        if (response.status === 409) {
          const msg = body.detail || "Phiên bản này đang được biên tập bởi người dùng khác.";
          setSyncStatus(SYNC_STATUS.CONFLICT);
          setErrorDetail(msg);
          setStatusMessage(msg);
          if (typeof onError === "function") onError({ status: 409, detail: msg });
          return;
        }

        if (!response.ok) {
          const msg = body.detail || `Không thể mở phiên biên tập (HTTP ${response.status}).`;
          setSyncStatus(SYNC_STATUS.ERROR);
          setErrorDetail(msg);
          setStatusMessage(msg);
          if (typeof onError === "function") onError({ status: response.status, detail: msg });
          return;
        }

        setEditorPayload(body);
        setSyncStatus(SYNC_STATUS.LOADING);
        setStatusMessage("Đang tải tài liệu vào trình biên tập OnlyOffice...");
      } catch (err) {
        if (err?.name === "AbortError" || !mountedRef.current) return;
        const msg = "Lỗi kết nối máy chủ QEMS khi lấy cấu hình OnlyOffice.";
        setSyncStatus(SYNC_STATUS.ERROR);
        setErrorDetail(msg);
        setStatusMessage(msg);
        if (typeof onError === "function") onError({ status: 0, detail: msg });
      }
    }

    void loadEditorConfig();

    return () => {
      mountedRef.current = false;
      controller.abort();
      stopPolling();
    };
  }, [apiBaseUrl, buildHeaders, onError, stopPolling, versionId]);

  const handleDocumentReady = useCallback(() => {
    if (!mountedRef.current) return;
    setSyncStatus(SYNC_STATUS.READY);
    setStatusMessage(
      "Trình biên tập đã sẵn sàng. Thay đổi chỉ tính là đã lưu khi máy chủ xác nhận callback vào kho."
    );
  }, []);

  const handleLoadComponentError = useCallback(
    (errorCode, errorDescription) => {
      if (!mountedRef.current) return;
      stopPolling();
      const detail = `Không thể nạp OnlyOffice DocumentEditor (mã ${errorCode}): ${errorDescription || "Lỗi kết nối DocumentServer"}`;
      setSyncStatus(SYNC_STATUS.ERROR);
      setErrorDetail(detail);
      setStatusMessage(detail);
      if (typeof onError === "function") {
        onError({ status: errorCode, detail });
      }
    },
    [onError, stopPolling]
  );

  const handleDocumentStateChange = useCallback(
    (event) => {
      if (!mountedRef.current || !editorPayload) return;
      const isModified = Boolean(event?.data);
      if (isModified) {
        hasEditedRef.current = true;
        setSyncStatus(SYNC_STATUS.DIRTY);
        setStatusMessage("Đang chỉnh sửa nội dung (chưa lưu vào kho QEMS)...");
        return;
      }

      if (hasEditedRef.current) {
        // Không tin "All changes saved" của OnlyOffice; chuyển sang chờ xác nhận callback từ kho
        setSyncStatus(SYNC_STATUS.AWAITING_CALLBACK);
        setStatusMessage(
          "OnlyOffice đã đồng bộ tạm — đang chờ callback backend xác thực SHA-256 và tạo phiên bản mới..."
        );
        startPollingForCallback(editorPayload.evidence_id, editorPayload.version_no ?? 1);
      }
    },
    [editorPayload, startPollingForCallback]
  );

  const handleManualVerify = useCallback(() => {
    if (!editorPayload) return;
    setSyncStatus(SYNC_STATUS.AWAITING_CALLBACK);
    setStatusMessage("Đang kiểm tra xác nhận callback từ kho minh chứng...");
    void checkRepositoryCallbackSaved(editorPayload.evidence_id, editorPayload.version_no ?? 1);
  }, [checkRepositoryCallbackSaved, editorPayload]);

  const statusTone =
    syncStatus === SYNC_STATUS.SAVED_TO_REPO
      ? "bg-emerald-50 text-emerald-800 border-emerald-200"
      : syncStatus === SYNC_STATUS.CONFLICT || syncStatus === SYNC_STATUS.ERROR
      ? "bg-red-50 text-red-800 border-red-200"
      : syncStatus === SYNC_STATUS.AWAITING_CALLBACK || syncStatus === SYNC_STATUS.DIRTY
      ? "bg-amber-50 text-amber-800 border-amber-200"
      : "bg-slate-50 text-slate-700 border-slate-200";

  return (
    <div className="flex flex-col h-full w-full border border-slate-200 rounded bg-white overflow-hidden">
      <div className={`flex items-center justify-between gap-3 px-4 py-2.5 border-b text-sm ${statusTone}`}>
        <div className="flex items-center gap-2 min-w-0">
          <span className="font-semibold shrink-0">
            {syncStatus === SYNC_STATUS.SAVED_TO_REPO
              ? "Đã lưu vào kho"
              : syncStatus === SYNC_STATUS.CONFLICT
              ? "Đang bị khóa biên tập (409)"
              : syncStatus === SYNC_STATUS.ERROR
              ? "Lỗi trình biên tập"
              : syncStatus === SYNC_STATUS.AWAITING_CALLBACK
              ? "Chờ xác nhận callback"
              : syncStatus === SYNC_STATUS.DIRTY
              ? "Đang soạn thảo"
              : "OnlyOffice"}
          </span>
          <span className="truncate">{statusMessage}</span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {savedVersion && (
            <span className="font-mono text-xs px-2 py-0.5 border border-emerald-300 bg-white rounded">
              v{savedVersion.version_no}
            </span>
          )}
          {editorPayload && syncStatus !== SYNC_STATUS.SAVED_TO_REPO && (
            <button
              type="button"
              onClick={handleManualVerify}
              className="px-2.5 py-1 text-xs font-medium bg-white border border-slate-300 rounded hover:bg-slate-50 text-slate-700"
            >
              Kiểm tra lưu kho
            </button>
          )}
        </div>
      </div>

      {errorDetail ? (
        <div className="p-6 text-sm text-red-700 bg-red-50/40 flex-1">
          <p className="font-medium mb-1">Không thể mở trình biên tập OnlyOffice</p>
          <p>{errorDetail}</p>
        </div>
      ) : editorPayload ? (
        <div className="flex-1 min-h-[640px] w-full">
          <DocumentEditor
            id={`qems-onlyoffice-${versionId}`}
            documentServerUrl={editorPayload.document_server_url}
            config={editorPayload.config}
            events_onDocumentReady={handleDocumentReady}
            events_onDocumentStateChange={handleDocumentStateChange}
            onLoadComponentError={handleLoadComponentError}
          />
        </div>
      ) : (
        <div className="p-6 text-sm text-slate-500 flex-1">
          Đang tải cấu hình OnlyOffice...
        </div>
      )}
    </div>
  );
}

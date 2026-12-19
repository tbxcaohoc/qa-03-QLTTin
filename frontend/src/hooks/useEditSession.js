import React, { useCallback, useEffect, useRef, useState } from "react";

const HEARTBEAT_INTERVAL_MS = 60_000;

/**
 * Tầng V — Hook quản lý vòng đời doc_edit_session:
 * - Mở phiên biên tập POST /api/evidence-versions/<id>/edit-sessions/
 * - Gửi heartbeat 60 giây/lần tới POST /api/edit-sessions/<id>/heartbeat/
 * - Gửi abort khi unmount / beforeunload bằng navigator.sendBeacon
 * - Nhận 409 → cung cấp banner "Đang được <tên> chỉnh sửa"
 */
export function useEditSession({
  versionId,
  enabled = true,
  apiBaseUrl = "",
  authToken = "",
  heartbeatIntervalMs = HEARTBEAT_INTERVAL_MS,
}) {
  const [session, setSession] = useState(null);
  const [status, setStatus] = useState("IDLE");
  const [holderName, setHolderName] = useState(null);
  const [conflictBanner, setConflictBanner] = useState(null);
  const [error, setError] = useState(null);

  const sessionIdRef = useRef(null);
  const abortedRef = useRef(false);
  const heartbeatTimerRef = useRef(null);

  const buildHeaders = useCallback(() => {
    const headers = {
      Accept: "application/json",
      "Content-Type": "application/json",
    };
    if (authToken) {
      headers.Authorization = `Bearer ${authToken}`;
    }
    return headers;
  }, [authToken]);

  const stopHeartbeat = useCallback(() => {
    if (heartbeatTimerRef.current) {
      clearInterval(heartbeatTimerRef.current);
      heartbeatTimerRef.current = null;
    }
  }, []);

  const sendAbort = useCallback(
    (reason = "tab_closed", preferBeacon = true) => {
      const currentSessionId = sessionIdRef.current;
      if (!currentSessionId || abortedRef.current) return;

      abortedRef.current = true;
      stopHeartbeat();
      const abortUrl = `${apiBaseUrl}/api/edit-sessions/${currentSessionId}/abort/`;
      const payload = JSON.stringify({ reason });

      if (preferBeacon && typeof navigator !== "undefined" && typeof navigator.sendBeacon === "function") {
        const blob = new Blob([payload], { type: "application/json" });
        const queued = navigator.sendBeacon(abortUrl, blob);
        if (queued) return;
      }

      fetch(abortUrl, {
        method: "POST",
        credentials: "include",
        keepalive: true,
        headers: buildHeaders(),
        body: payload,
      }).catch(() => {});
    },
    [apiBaseUrl, buildHeaders, stopHeartbeat]
  );

  const sendHeartbeat = useCallback(async () => {
    const currentSessionId = sessionIdRef.current;
    if (!currentSessionId || abortedRef.current) return;

    try {
      const resp = await fetch(
        `${apiBaseUrl}/api/edit-sessions/${currentSessionId}/heartbeat/`,
        {
          method: "POST",
          credentials: "include",
          headers: buildHeaders(),
        }
      );
      if (resp.ok) {
        const body = await resp.json().catch(() => null);
        if (body?.last_seen_at) {
          setSession((prev) => (prev ? { ...prev, last_seen_at: body.last_seen_at } : prev));
        }
      } else if (resp.status === 400 || resp.status === 404) {
        stopHeartbeat();
        setStatus("EXPIRED");
      }
    } catch {
      // Thử lại ở chu kỳ 60 giây tiếp theo
    }
  }, [apiBaseUrl, buildHeaders, stopHeartbeat]);

  const abort = useCallback(
    async (reason = "user_abort") => {
      sendAbort(reason, false);
      setStatus("ABORTED");
      setSession(null);
      sessionIdRef.current = null;
    },
    [sendAbort]
  );

  useEffect(() => {
    if (!enabled || !versionId) {
      return undefined;
    }

    let cancelled = false;
    const controller = new AbortController();
    abortedRef.current = false;
    sessionIdRef.current = null;
    setError(null);
    setHolderName(null);
    setConflictBanner(null);
    setStatus("OPENING");

    async function initSession() {
      try {
        const resp = await fetch(
          `${apiBaseUrl}/api/evidence-versions/${versionId}/edit-sessions/`,
          {
            method: "POST",
            credentials: "include",
            headers: buildHeaders(),
            signal: controller.signal,
            body: JSON.stringify({}),
          }
        );
        const body = await resp.json().catch(() => ({}));
        if (cancelled) return;

        if (resp.status === 409) {
          const holder = body.holder_name || "người dùng khác";
          setHolderName(holder);
          setConflictBanner(`Đang được ${holder} chỉnh sửa`);
          setStatus("CONFLICT");
          return;
        }

        if (!resp.ok) {
          setError(body.detail || `Không thể mở phiên biên tập (HTTP ${resp.status}).`);
          setStatus("ERROR");
          return;
        }

        sessionIdRef.current = body.session_id;
        setSession(body);
        setStatus("OPENED");

        stopHeartbeat();
        heartbeatTimerRef.current = setInterval(() => {
          void sendHeartbeat();
        }, heartbeatIntervalMs);
      } catch (err) {
        if (err?.name === "AbortError" || cancelled) return;
        setError("Không thể kết nối máy chủ QEMS để khởi tạo phiên biên tập.");
        setStatus("ERROR");
      }
    }

    const handleBeforeUnload = () => {
      sendAbort("beforeunload", true);
    };

    window.addEventListener("beforeunload", handleBeforeUnload);
    void initSession();

    return () => {
      cancelled = true;
      controller.abort();
      window.removeEventListener("beforeunload", handleBeforeUnload);
      sendAbort("component_unmount", true);
    };
  }, [apiBaseUrl, buildHeaders, enabled, heartbeatIntervalMs, sendAbort, sendHeartbeat, stopHeartbeat, versionId]);

  const ConflictBanner = conflictBanner ? (
    <div
      role="alert"
      className="flex items-center justify-between px-4 py-2.5 text-sm font-medium text-amber-900 bg-amber-50 border border-amber-300 rounded"
    >
      <span>{conflictBanner}</span>
    </div>
  ) : null;

  return {
    session,
    status,
    holderName,
    conflictBanner,
    ConflictBanner,
    error,
    abort,
    sendHeartbeat,
  };
}

export default useEditSession;

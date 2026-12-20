import React, { useCallback, useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import { useQemsStore } from "../../store/useQemsStore";

const APP_VERSION = "v7.2.0";
const IS_STATIC_DEMO = import.meta.env.VITE_STATIC_DEMO === "1";

function formatSyncTime(iso) {
  if (!iso) return "—";
  try {
    return new Intl.DateTimeFormat("vi-VN", {
      timeZone: "Asia/Ho_Chi_Minh",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    }).format(new Date(iso));
  } catch {
    return "—";
  }
}

export default function WorkspaceStatusBar() {
  const lastSyncedAt = useQemsStore((s) => s.lastSyncedAt);
  const markSynced = useQemsStore((s) => s.markSynced);

  const [connected, setConnected] = useState(() =>
    IS_STATIC_DEMO ? true : typeof navigator !== "undefined" ? navigator.onLine : true
  );
  const [checking, setChecking] = useState(false);

  const checkHealth = useCallback(async () => {
    if (IS_STATIC_DEMO) {
      setConnected(true);
      markSynced();
      return;
    }
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      setConnected(false);
      return;
    }
    setChecking(true);
    try {
      const res = await fetch("/api/auth/profiles", { method: "GET" });
      setConnected(res.ok);
      if (res.ok) {
        markSynced();
      }
    } catch {
      setConnected(false);
    } finally {
      setChecking(false);
    }
  }, [markSynced]);

  useEffect(() => {
    checkHealth();
    const timer = window.setInterval(checkHealth, 30000);
    const onOnline = () => checkHealth();
    const onOffline = () => setConnected(false);

    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, [checkHealth]);

  return (
    <footer
      aria-label="Thanh trạng thái máy chủ và đồng bộ"
      className="px-5 py-2 border-t border-[var(--qems-border)] bg-[var(--qems-bg-subtle)] flex flex-wrap items-center justify-between gap-3 text-[11px] text-[var(--qems-text-muted)]"
    >
      <div className="flex items-center gap-3">
        <span className="inline-flex items-center gap-1.5 font-medium text-[var(--qems-text-secondary)]">
          <span
            aria-hidden="true"
            className={`w-2 h-2 rounded-full ${
              connected ? "bg-[var(--qems-success)]" : "bg-[var(--qems-danger)]"
            }`}
          />
          {connected ? "Máy chủ: Đã kết nối" : "Máy chủ: Mất kết nối"}
        </span>

        <span className="text-[var(--qems-text-faint)]" aria-hidden="true">
          ·
        </span>

        <span className="font-mono tabular-nums">
          QEMS {APP_VERSION}
        </span>
      </div>

      <div className="flex items-center gap-2.5 tabular-nums">
        <span>
          Đồng bộ gần nhất:{" "}
          <strong className="font-mono font-medium text-[var(--qems-text-primary)]">
            {formatSyncTime(lastSyncedAt)}
          </strong>
        </span>
        <button
          type="button"
          onClick={checkHealth}
          disabled={checking}
          title="Kiểm tra kết nối và đồng bộ ngay"
          aria-label="Đồng bộ lại trạng thái máy chủ"
          className="p-1 rounded-md text-[var(--qems-text-muted)] hover:text-[var(--qems-text-primary)] hover:bg-[var(--qems-bg-hover)] disabled:opacity-50 transition-colors"
        >
          <RefreshCw className={`w-3 h-3 ${checking ? "animate-spin" : ""}`} />
        </button>
      </div>
    </footer>
  );
}

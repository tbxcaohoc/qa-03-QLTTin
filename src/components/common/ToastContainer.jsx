import React from "react";
import { AlertTriangle, CheckCircle2, Info, X, XCircle } from "lucide-react";
import { useQemsStore } from "../../store/useQemsStore";

const TONE = {
  success: {
    icon: CheckCircle2,
    wrap: "border-[#BBF7D0] dark:border-emerald-800 bg-[var(--qems-bg-surface)] text-[var(--qems-text-primary)]",
    iconColor: "text-[var(--qems-success)]",
  },
  warning: {
    icon: AlertTriangle,
    wrap: "border-[#FDE68A] dark:border-amber-800 bg-[var(--qems-bg-surface)] text-[var(--qems-text-primary)]",
    iconColor: "text-[var(--qems-warning)]",
  },
  error: {
    icon: XCircle,
    wrap: "border-[#FECACA] dark:border-red-800 bg-[var(--qems-bg-surface)] text-[var(--qems-text-primary)]",
    iconColor: "text-[var(--qems-danger)]",
  },
  info: {
    icon: Info,
    wrap: "border-[var(--qems-accent-border)] bg-[var(--qems-bg-surface)] text-[var(--qems-text-primary)]",
    iconColor: "text-[var(--qems-accent)]",
  },
};

export default function ToastContainer() {
  const toasts = useQemsStore((s) => s.toasts);
  const dismissToast = useQemsStore((s) => s.dismissToast);

  if (!toasts.length) return null;

  return (
    <div
      className="fixed top-16 right-4 z-50 flex flex-col gap-2 w-80 max-w-[calc(100vw-2rem)]"
      role="region"
      aria-label="Thông báo hệ thống"
    >
      {toasts.map((toast) => {
        const cfg = TONE[toast.type] || TONE.info;
        const Icon = cfg.icon;
        return (
          <div
            key={toast.id}
            className={`flex items-start gap-2.5 p-3 rounded-[10px] border shadow-md transition-all ${cfg.wrap}`}
          >
            <Icon className={`w-4 h-4 mt-0.5 shrink-0 ${cfg.iconColor}`} />
            <div className="min-w-0 flex-1">
              {toast.title && (
                <p className="text-xs font-semibold text-[var(--qems-text-primary)]">{toast.title}</p>
              )}
              {toast.message && (
                <p className="text-xs text-[var(--qems-text-muted)] mt-0.5 leading-relaxed">{toast.message}</p>
              )}
            </div>
            <button
              type="button"
              onClick={() => dismissToast(toast.id)}
              aria-label="Đóng thông báo"
              className="p-0.5 text-[var(--qems-text-muted)] hover:text-[var(--qems-text-primary)] rounded"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}

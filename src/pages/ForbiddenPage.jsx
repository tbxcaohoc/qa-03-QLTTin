import React from "react";
import { useNavigate } from "react-router-dom";
import { ArrowLeft, FileEdit, ShieldAlert } from "lucide-react";
import { useAuthStore } from "../store/useAuthStore";

export default function ForbiddenPage({
  requiredPermission = "Quản trị hệ thống (Admin)",
}) {
  const navigate = useNavigate();
  const currentRole = useAuthStore((s) => s.currentRole);

  return (
    <div className="flex-1 flex flex-col items-center justify-center text-center py-16 px-6">
      <div className="w-14 h-14 rounded-2xl bg-[#FEE2E2] dark:bg-red-950/50 text-[var(--qems-danger)] flex items-center justify-center mb-4">
        <ShieldAlert className="w-7 h-7" />
      </div>
      <p className="font-mono text-xs font-bold tracking-wider text-[var(--qems-danger)] tabular-nums">
        403
      </p>
      <h2 className="text-lg font-bold text-[var(--qems-text-primary)] mt-1">
        Không đủ quyền truy cập
      </h2>
      <p className="text-sm text-[var(--qems-text-muted)] mt-2 max-w-md leading-relaxed">
        Vai trò hiện tại{" "}
        <strong className="text-[var(--qems-text-primary)]">
          {currentRole?.label || "Người dùng"}
        </strong>{" "}
        không có quyền truy cập chức năng này. Yêu cầu quyền:{" "}
        <strong className="text-[var(--qems-text-primary)]">{requiredPermission}</strong>.
      </p>
      <div className="mt-6 flex items-center justify-center gap-2.5 flex-wrap">
        <button
          type="button"
          onClick={() => navigate(-1)}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-[var(--qems-text-primary)] bg-[var(--qems-bg-surface)] border border-[var(--qems-border)] rounded-lg hover:bg-[var(--qems-bg-hover)] transition-colors whitespace-nowrap"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Quay lại
        </button>
        <button
          type="button"
          onClick={() => navigate("/soan-thao-dich")}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[var(--qems-accent)] rounded-lg hover:bg-[var(--qems-accent-hover)] transition-colors whitespace-nowrap"
        >
          <FileEdit className="w-3.5 h-3.5" />
          Về Soạn thảo
        </button>
      </div>
    </div>
  );
}

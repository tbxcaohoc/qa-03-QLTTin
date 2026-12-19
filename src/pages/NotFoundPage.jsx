import React from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { ArrowLeft, FileEdit, FileQuestion } from "lucide-react";

export default function NotFoundPage() {
  const navigate = useNavigate();
  const location = useLocation();

  return (
    <div className="flex-1 flex flex-col items-center justify-center text-center py-16 px-6">
      <div className="w-14 h-14 rounded-2xl bg-[var(--qems-accent-soft)] text-[var(--qems-accent)] flex items-center justify-center mb-4">
        <FileQuestion className="w-7 h-7" />
      </div>
      <p className="font-mono text-xs font-bold tracking-wider text-[var(--qems-accent)] tabular-nums">
        404
      </p>
      <h2 className="text-lg font-bold text-[var(--qems-text-primary)] mt-1">
        Không tìm thấy trang yêu cầu
      </h2>
      <p className="text-sm text-[var(--qems-text-muted)] mt-2 max-w-md leading-relaxed">
        Đường dẫn{" "}
        <code className="font-mono text-xs px-1.5 py-0.5 rounded bg-[var(--qems-bg-subtle)] border border-[var(--qems-border)] text-[var(--qems-text-primary)]">
          {location.pathname}
        </code>{" "}
        không tồn tại hoặc đã được chuyển vị trí trong phân hệ QEMS v7.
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

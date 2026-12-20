import React, { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  AlertTriangle,
  Bell,
  CheckCheck,
  Clock,
  FileEdit,
  Undo2,
} from "lucide-react";
import { useQemsStore } from "../../store/useQemsStore";
import { useSelectionStore } from "../../store/useSelectionStore";

const INITIAL_NOTIFICATIONS = [
  {
    id: "notif-1",
    category: "assigned",
    categoryLabel: "Được giao soạn",
    evidenceId: "ev-1",
    evidenceCode: "H1.01.01.01",
    title: "Bạn được giao soạn thảo minh chứng H1.01.01.01",
    detail: "Quyết định ban hành mục tiêu và chuẩn đầu ra CTĐT CNTT Ứng dụng.",
    createdAt: "2026-12-18T08:15:00+07:00",
    targetRoute: "/soan-thao-dich?tab=template",
    unread: true,
  },
  {
    id: "notif-2",
    category: "returned",
    categoryLabel: "Hồ sơ bị trả lại",
    evidenceId: "ev-4",
    evidenceCode: "H2.02.01.01",
    title: "Hồ sơ H2.02.01.01 bị trả lại để bổ sung",
    detail: "Thiếu bảng đối chiếu tín chỉ tự chọn và chưa cập nhật bản dịch tiếng Anh.",
    createdAt: "2026-12-18T07:50:00+07:00",
    targetRoute: "/soan-thao-dich?tab=editor",
    unread: true,
  },
  {
    id: "notif-3",
    category: "due_soon",
    categoryLabel: "Sắp đến hạn",
    evidenceId: "ev-8",
    evidenceCode: "H5.05.01.01",
    title: "Minh chứng H5.05.01.01 sắp đến hạn nộp",
    detail: "Còn 2 ngày trước hạn hoàn tất bộ Rubric chấm đồ án tốt nghiệp.",
    createdAt: "2026-12-18T07:10:00+07:00",
    targetRoute: "/soan-thao-dich?tab=editor",
    unread: true,
  },
  {
    id: "notif-4",
    category: "assigned",
    categoryLabel: "Được giao soạn",
    evidenceId: "ev-11",
    evidenceCode: "H8.08.01.01",
    title: "Phân công rà soát minh chứng H8.08.01.01",
    detail: "Báo cáo tình hình việc làm sinh viên tốt nghiệp sau 12 tháng.",
    createdAt: "2026-12-17T16:30:00+07:00",
    targetRoute: "/soan-thao-dich",
    unread: false,
  },
  {
    id: "notif-5",
    category: "due_soon",
    categoryLabel: "Sắp đến hạn",
    evidenceId: "ev-5",
    evidenceCode: "H2.02.01.02",
    title: "Minh chứng H2.02.01.02 chưa có tập tin và sắp đến hạn",
    detail: "Cần tải lên hoặc khởi tạo từ mẫu trước ngày 20/12/2026.",
    createdAt: "2026-12-17T14:00:00+07:00",
    targetRoute: "/soan-thao-dich?tab=upload",
    unread: false,
  },
];

const CATEGORY_META = {
  assigned: {
    icon: FileEdit,
    tone: "text-[var(--qems-accent)] bg-[var(--qems-accent-soft)]",
  },
  returned: {
    icon: Undo2,
    tone: "text-[var(--qems-danger)] bg-[#FEE2E2] dark:bg-red-950/50",
  },
  due_soon: {
    icon: Clock,
    tone: "text-[var(--qems-warning)] bg-[#FEF3C7] dark:bg-amber-950/50",
  },
};

function formatTime(iso) {
  try {
    return new Intl.DateTimeFormat("vi-VN", {
      timeZone: "Asia/Ho_Chi_Minh",
      day: "2-digit",
      month: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(iso));
  } catch {
    return "";
  }
}

export default function NotificationCenter() {
  const navigate = useNavigate();
  const setSelectedEvidenceId = useSelectionStore((s) => s.setSelectedEvidenceId);
  const setEditorFullscreen = useQemsStore((s) => s.setEditorFullscreen);

  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState("all"); // "all" | "unread"
  const [items, setItems] = useState(INITIAL_NOTIFICATIONS);
  const wrapRef = useRef(null);

  const unreadCount = useMemo(
    () => items.filter((item) => item.unread).length,
    [items]
  );

  const visibleItems = useMemo(
    () => (filter === "unread" ? items.filter((i) => i.unread) : items),
    [items, filter]
  );

  useEffect(() => {
    const handleOutside = (e) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    const handleEscape = () => setOpen(false);

    document.addEventListener("mousedown", handleOutside);
    window.addEventListener("qems:escape", handleEscape);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      window.removeEventListener("qems:escape", handleEscape);
    };
  }, []);

  const markAllRead = () => {
    setItems((prev) => prev.map((item) => ({ ...item, unread: false })));
  };

  const handleItemClick = (item) => {
    setItems((prev) =>
      prev.map((n) => (n.id === item.id ? { ...n, unread: false } : n))
    );
    if (item.evidenceId) {
      setSelectedEvidenceId(item.evidenceId);
    }
    setEditorFullscreen(false);
    setOpen(false);
    navigate(item.targetRoute || "/soan-thao-dich");
  };

  return (
    <div ref={wrapRef} className="relative shrink-0">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label={`Trung tâm thông báo (${unreadCount} chưa đọc)`}
        aria-expanded={open}
        title="Trung tâm thông báo"
        className="relative h-8 w-8 inline-flex items-center justify-center rounded-lg border border-[var(--qems-border)] bg-[var(--qems-bg-surface)] text-[var(--qems-text-secondary)] hover:bg-[var(--qems-bg-hover)] hover:text-[var(--qems-text-primary)] transition-colors"
      >
        <Bell className="w-4 h-4" />
        {unreadCount > 0 && (
          <span
            aria-label={`${unreadCount} thông báo chưa đọc`}
            className="absolute -top-1 -right-1 min-w-[17px] h-[17px] px-1 rounded-full bg-[var(--qems-danger)] text-white font-mono text-[10px] font-bold leading-none flex items-center justify-center tabular-nums ring-2 ring-[var(--qems-bg-surface)]"
          >
            {unreadCount > 9 ? "9+" : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Danh sách thông báo"
          className="absolute right-0 mt-2 w-[360px] max-w-[calc(100vw-1.5rem)] rounded-xl border border-[var(--qems-border)] bg-[var(--qems-bg-surface)] shadow-xl z-50 overflow-hidden"
        >
          <div className="px-4 py-3 border-b border-[var(--qems-border)] flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-[var(--qems-text-primary)]">
                Thông báo
              </h2>
              <p className="text-[11px] text-[var(--qems-text-muted)] tabular-nums">
                {unreadCount > 0 ? `${unreadCount} thông báo chưa đọc` : "Đã đọc tất cả"}
              </p>
            </div>
            <button
              type="button"
              disabled={unreadCount === 0}
              onClick={markAllRead}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-medium text-[var(--qems-accent)] hover:bg-[var(--qems-accent-soft)] disabled:opacity-40 disabled:pointer-events-none transition-colors"
            >
              <CheckCheck className="w-3.5 h-3.5" />
              Đánh dấu đã đọc
            </button>
          </div>

          <div className="px-4 py-2 border-b border-[var(--qems-border)] bg-[var(--qems-bg-subtle)] flex items-center gap-1">
            <button
              type="button"
              onClick={() => setFilter("all")}
              className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors ${
                filter === "all"
                  ? "bg-[var(--qems-bg-surface)] text-[var(--qems-text-primary)] shadow-xs"
                  : "text-[var(--qems-text-muted)] hover:text-[var(--qems-text-primary)]"
              }`}
            >
              Tất cả ({items.length})
            </button>
            <button
              type="button"
              onClick={() => setFilter("unread")}
              className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors ${
                filter === "unread"
                  ? "bg-[var(--qems-bg-surface)] text-[var(--qems-text-primary)] shadow-xs"
                  : "text-[var(--qems-text-muted)] hover:text-[var(--qems-text-primary)]"
              }`}
            >
              Chưa đọc ({unreadCount})
            </button>
          </div>

          <div className="max-h-80 overflow-y-auto qems-scroll divide-y divide-[var(--qems-border)]">
            {visibleItems.length === 0 ? (
              <div className="py-10 px-4 text-center text-xs text-[var(--qems-text-muted)]">
                <AlertTriangle className="w-5 h-5 mx-auto mb-2 text-[var(--qems-text-faint)]" />
                Không có thông báo chưa đọc nào.
              </div>
            ) : (
              visibleItems.map((item) => {
                const meta = CATEGORY_META[item.category] || CATEGORY_META.assigned;
                const Icon = meta.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleItemClick(item)}
                    className={`w-full text-left px-4 py-3 flex items-start gap-3 transition-colors hover:bg-[var(--qems-bg-hover)] ${
                      item.unread ? "bg-[var(--qems-accent-soft)]/40" : ""
                    }`}
                  >
                    <span
                      className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 mt-0.5 ${meta.tone}`}
                    >
                      <Icon className="w-4 h-4" />
                    </span>

                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center justify-between gap-2 text-[11px] text-[var(--qems-text-muted)]">
                        <span className="font-medium truncate">
                          {item.categoryLabel} ·{" "}
                          <span className="font-mono text-[var(--qems-accent)]">
                            {item.evidenceCode}
                          </span>
                        </span>
                        <span className="tabular-nums shrink-0">
                          {formatTime(item.createdAt)}
                        </span>
                      </div>

                      <p className="text-xs font-semibold text-[var(--qems-text-primary)] leading-snug">
                        {item.title}
                      </p>

                      <p className="text-[11px] text-[var(--qems-text-muted)] line-clamp-2 leading-relaxed">
                        {item.detail}
                      </p>
                    </div>

                    {item.unread && (
                      <span
                        aria-hidden="true"
                        className="w-2 h-2 rounded-full bg-[var(--qems-danger)] shrink-0 mt-2"
                      />
                    )}
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}

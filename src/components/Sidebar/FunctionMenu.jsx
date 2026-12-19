import React, { useState } from "react";
import { NavLink } from "react-router-dom";
import {
  Archive,
  BookOpen,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  FileCheck2,
  FileEdit,
  GitCompare,
  LayoutDashboard,
  MoreHorizontal,
  ShieldCheck,
  UserCheck,
  X,
} from "lucide-react";
import { useAuthStore } from "../../store/useAuthStore";

export const MENU_ITEMS = [
  { to: "/tong-quan", label: "Tổng quan", shortLabel: "Tổng quan", icon: LayoutDashboard },
  { to: "/danh-muc", label: "Danh mục minh chứng", shortLabel: "Danh mục", icon: ClipboardList },
  { to: "/phan-cong", label: "Phân công", shortLabel: "Phân công", icon: UserCheck },
  { to: "/phe-duyet-log", label: "Phê duyệt & Log", shortLabel: "Phê duyệt", icon: CheckCircle2 },
  { to: "/soan-thao-dich", label: "Soạn thảo", shortLabel: "Soạn thảo", icon: FileEdit },
  { to: "/ma-tran-doi-sanh", label: "Ma trận đối sánh", shortLabel: "Đối sánh", icon: GitCompare },
  { to: "/kho-vat-ly", label: "Kho vật lý", shortLabel: "Kho vật lý", icon: Archive },
  { to: "/nganh-bo-chuan", label: "Ngành & Bộ chuẩn", shortLabel: "Bộ chuẩn", icon: BookOpen },
  { to: "/quy-tac-the-thuc", label: "Quy tắc thể thức", shortLabel: "Quy tắc", icon: FileCheck2, adminOnly: true },
  { to: "/phan-quyen", label: "Phân quyền", shortLabel: "Phân quyền", icon: ShieldCheck, adminOnly: true },
];

export default function FunctionMenu({
  collapsed = false,
  onToggle,
  inDrawer = false,
  onCloseDrawer,
}) {
  const currentRole = useAuthStore((s) => s.currentRole);
  const isAdmin = currentRole?.id === "admin";
  const visibleItems = MENU_ITEMS.filter((item) => !item.adminOnly || isAdmin);

  if (!inDrawer && collapsed) {
    return (
      <aside className="w-11 shrink-0 bg-[var(--qems-bg-surface)] border-l border-[var(--qems-border)] flex flex-col items-center py-3">
        <button
          type="button"
          onClick={onToggle}
          title="Mở rộng Chức năng"
          aria-label="Mở rộng Chức năng"
          className="p-1.5 rounded-lg text-[var(--qems-text-muted)] hover:text-[var(--qems-accent)] hover:bg-[var(--qems-accent-soft)] transition-colors"
        >
          <ChevronLeft className="w-4 h-4" />
        </button>

        <nav className="mt-3 flex flex-col items-center gap-1" aria-label="Menu chức năng">
          {visibleItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                title={item.label}
                aria-label={item.label}
                className={({ isActive }) =>
                  `p-2 rounded-lg transition-colors ${
                    isActive
                      ? "bg-[var(--qems-accent-soft)] text-[var(--qems-accent)]"
                      : "text-[var(--qems-text-muted)] hover:bg-[var(--qems-bg-hover)] hover:text-[var(--qems-text-primary)]"
                  }`
                }
              >
                <Icon className="w-4 h-4" />
              </NavLink>
            );
          })}
        </nav>
      </aside>
    );
  }

  return (
    <aside
      className={`${
        inDrawer ? "w-[260px] h-full" : "w-[220px]"
      } shrink-0 bg-[var(--qems-bg-surface)] border-l border-[var(--qems-border)] flex flex-col min-h-0`}
    >
      <div className="h-11 px-3 border-b border-[var(--qems-border)] flex items-center justify-between">
        <h2 className="text-sm font-semibold text-[var(--qems-text-primary)]">Chức năng</h2>
        {inDrawer ? (
          <button
            type="button"
            onClick={onCloseDrawer}
            title="Đóng menu chức năng"
            aria-label="Đóng menu chức năng"
            className="p-1 rounded-md text-[var(--qems-text-muted)] hover:text-[var(--qems-text-primary)] hover:bg-[var(--qems-bg-hover)] transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        ) : (
          <button
            type="button"
            onClick={onToggle}
            title="Thu gọn Chức năng"
            aria-label="Thu gọn Chức năng"
            className="p-1 rounded-md text-[var(--qems-text-muted)] hover:text-[var(--qems-text-primary)] hover:bg-[var(--qems-bg-hover)] transition-colors"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        )}
      </div>

      <nav
        className="flex-1 overflow-y-auto qems-scroll p-2 space-y-0.5"
        aria-label="Menu chức năng"
      >
        {visibleItems.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              onClick={() => inDrawer && onCloseDrawer?.()}
              className={({ isActive }) =>
                `flex items-center gap-2.5 px-3 py-2 rounded-lg text-[13px] transition-colors ${
                  isActive
                    ? "bg-[var(--qems-accent-soft)] text-[var(--qems-accent)] font-semibold"
                    : "text-[var(--qems-text-secondary)] hover:bg-[var(--qems-bg-hover)] hover:text-[var(--qems-text-primary)] font-medium"
                }`
              }
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span className="truncate">{item.label}</span>
            </NavLink>
          );
        })}
      </nav>
    </aside>
  );
}

const PRIMARY_MOBILE_ROUTES = ["/tong-quan", "/soan-thao-dich", "/phe-duyet-log", "/danh-muc"];

export function MobileBottomNav() {
  const [moreOpen, setMoreOpen] = useState(false);
  const currentRole = useAuthStore((s) => s.currentRole);
  const isAdmin = currentRole?.id === "admin";
  const visibleItems = MENU_ITEMS.filter((item) => !item.adminOnly || isAdmin);

  const primaryItems = visibleItems.filter((item) => PRIMARY_MOBILE_ROUTES.includes(item.to));
  const secondaryItems = visibleItems.filter((item) => !PRIMARY_MOBILE_ROUTES.includes(item.to));

  return (
    <>
      {moreOpen && (
        <div
          className="md:hidden fixed inset-0 z-40 bg-black/40"
          onClick={() => setMoreOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="absolute bottom-14 inset-x-3 rounded-xl border border-[var(--qems-border)] bg-[var(--qems-bg-surface)] shadow-xl p-2 grid grid-cols-2 gap-1"
          >
            {secondaryItems.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  onClick={() => setMoreOpen(false)}
                  className={({ isActive }) =>
                    `flex items-center gap-2 px-3 py-2.5 rounded-lg text-xs font-medium transition-colors ${
                      isActive
                        ? "bg-[var(--qems-accent-soft)] text-[var(--qems-accent)] font-semibold"
                        : "text-[var(--qems-text-secondary)] hover:bg-[var(--qems-bg-hover)]"
                    }`
                  }
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </NavLink>
              );
            })}
          </div>
        </div>
      )}

      <nav
        aria-label="Điều hướng di động"
        className="md:hidden fixed bottom-0 inset-x-0 h-14 z-30 bg-[var(--qems-bg-surface)] border-t border-[var(--qems-border)] grid grid-cols-5 items-center px-1"
      >
        {primaryItems.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              onClick={() => setMoreOpen(false)}
              className={({ isActive }) =>
                `flex flex-col items-center justify-center gap-0.5 py-1 rounded-lg text-[10px] font-medium transition-colors ${
                  isActive
                    ? "text-[var(--qems-accent)] font-semibold"
                    : "text-[var(--qems-text-muted)]"
                }`
              }
            >
              <Icon className="w-4 h-4" />
              <span className="truncate max-w-[64px]">{item.shortLabel}</span>
            </NavLink>
          );
        })}

        <button
          type="button"
          onClick={() => setMoreOpen((v) => !v)}
          aria-expanded={moreOpen}
          className={`flex flex-col items-center justify-center gap-0.5 py-1 rounded-lg text-[10px] font-medium transition-colors ${
            moreOpen ? "text-[var(--qems-accent)] font-semibold" : "text-[var(--qems-text-muted)]"
          }`}
        >
          <MoreHorizontal className="w-4 h-4" />
          <span>Khác</span>
        </button>
      </nav>
    </>
  );
}

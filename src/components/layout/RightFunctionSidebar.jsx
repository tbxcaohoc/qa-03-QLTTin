import React from "react";
import { NavLink } from "react-router-dom";
import {
  Archive,
  BookOpen,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  FileEdit,
  GitCompare,
  LayoutDashboard,
  ShieldCheck,
  UserCheck,
} from "lucide-react";
import { useQemsStore } from "../../store/useQemsStore";

export const FUNCTION_MENU_ITEMS = [
  { to: "/tong-quan", label: "Tổng quan", icon: LayoutDashboard },
  { to: "/danh-muc", label: "Danh mục minh chứng", icon: ClipboardList },
  { to: "/phan-cong", label: "Phân công", icon: UserCheck },
  { to: "/phe-duyet", label: "Phê duyệt & Log", icon: CheckCircle2 },
  { to: "/soan-thao", label: "Soạn thảo", icon: FileEdit },
  { to: "/doi-sanh", label: "Ma trận đối sánh", icon: GitCompare },
  { to: "/kho-vat-ly", label: "Kho vật lý", icon: Archive },
  { to: "/nganh-bo-chuan", label: "Ngành & Bộ chuẩn", icon: BookOpen },
  { to: "/phan-quyen", label: "Phân quyền", icon: ShieldCheck },
];

export default function RightFunctionSidebar() {
  const rightCollapsed = useQemsStore((s) => s.rightCollapsed);
  const toggleRight = useQemsStore((s) => s.toggleRight);

  if (rightCollapsed) {
    return (
      <aside className="w-11 shrink-0 bg-white border-l border-[#E5E9F0] flex flex-col items-center py-3">
        <button
          type="button"
          onClick={toggleRight}
          title="Mở rộng Chức năng"
          aria-label="Mở rộng Chức năng"
          className="p-1.5 rounded-lg text-[#6B7280] hover:text-[#2563EB] hover:bg-[#EAF1FF] transition-colors"
        >
          <ChevronLeft className="w-4 h-4" />
        </button>
        <nav className="mt-3 flex flex-col items-center gap-1" aria-label="Menu chức năng">
          {FUNCTION_MENU_ITEMS.map((item) => {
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
                      ? "bg-[#EAF1FF] text-[#2563EB]"
                      : "text-[#6B7280] hover:bg-[#F5F7FA] hover:text-[#1F2937]"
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
    <aside className="w-[220px] shrink-0 bg-white border-l border-[#E5E9F0] flex flex-col min-h-0">
      <div className="h-11 px-3 border-b border-[#E5E9F0] flex items-center justify-between">
        <h2 className="text-sm font-semibold text-[#1F2937]">Chức năng</h2>
        <button
          type="button"
          onClick={toggleRight}
          title="Thu gọn Chức năng"
          aria-label="Thu gọn Chức năng"
          className="p-1 rounded-md text-[#6B7280] hover:text-[#1F2937] hover:bg-[#F5F7FA] transition-colors"
        >
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto qems-scroll p-2 space-y-0.5" aria-label="Menu chức năng">
        {FUNCTION_MENU_ITEMS.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              className={({ isActive }) =>
                `flex items-center gap-2.5 px-3 py-2 rounded-lg text-[13px] transition-colors ${
                  isActive
                    ? "bg-[#EAF1FF] text-[#2563EB] font-semibold"
                    : "text-[#374151] hover:bg-[#F5F7FA] hover:text-[#1F2937] font-medium"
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

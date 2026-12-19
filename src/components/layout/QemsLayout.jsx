import React, { useEffect, useRef } from "react";
import { Outlet, useLocation } from "react-router-dom";
import { CONTEXT_HIERARCHY } from "../../mock/contextData";
import { useQemsStore } from "../../store/useQemsStore";
import ConfirmModal from "../common/ConfirmModal";
import ToastContainer from "../common/ToastContainer";
import LeftTreeSidebar from "./LeftTreeSidebar";
import RightFunctionSidebar, { FUNCTION_MENU_ITEMS } from "./RightFunctionSidebar";
import Topbar from "./Topbar";

export default function QemsLayout() {
  const location = useLocation();
  const searchInputRef = useRef(null);

  const standardSetId = useQemsStore((s) => s.standardSetId);
  const leftCollapsed = useQemsStore((s) => s.leftCollapsed);
  const toggleLeft = useQemsStore((s) => s.toggleLeft);
  const confirmDialog = useQemsStore((s) => s.confirmDialog);
  const closeConfirm = useQemsStore((s) => s.closeConfirm);

  const activeMenu =
    FUNCTION_MENU_ITEMS.find((m) => m.to === location.pathname) ||
    FUNCTION_MENU_ITEMS.find((m) => m.to === "/soan-thao");

  const activeStandardSet =
    CONTEXT_HIERARCHY.standardSets.find((s) => s.id === standardSetId) ||
    CONTEXT_HIERARCHY.standardSets[0];

  // Phím tắt toàn cục: "/" focus ô tìm nhanh, "Esc" đóng modal/drawer
  useEffect(() => {
    const handleKeyDown = (e) => {
      const tag = e.target?.tagName?.toUpperCase();
      const isEditingField =
        tag === "INPUT" ||
        tag === "TEXTAREA" ||
        tag === "SELECT" ||
        e.target?.isContentEditable;

      if (e.key === "/" && !isEditingField && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        if (leftCollapsed) {
          toggleLeft();
          window.setTimeout(() => searchInputRef.current?.focus(), 60);
        } else {
          searchInputRef.current?.focus();
        }
      } else if (e.key === "Escape") {
        if (confirmDialog) {
          closeConfirm();
        } else {
          window.dispatchEvent(new CustomEvent("qems:escape"));
        }
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [leftCollapsed, toggleLeft, confirmDialog, closeConfirm]);

  return (
    <div className="h-screen w-screen overflow-hidden flex flex-col bg-[#F5F7FA] text-[#1F2937]">
      <Topbar />

      <div className="flex-1 flex min-h-0 overflow-hidden">
        <LeftTreeSidebar searchInputRef={searchInputRef} />

        {/* CỘT GIỮA — Không gian làm việc chính */}
        <main className="flex-1 min-w-0 overflow-y-auto qems-scroll p-4 md:p-5">
          <div className="bg-white rounded-[12px] border border-[#E5E9F0] shadow-[0_1px_3px_rgba(15,23,42,0.05)] min-h-full flex flex-col">
            {/* Thanh tiêu đề trang + badge bộ chuẩn */}
            <div className="px-5 py-3.5 border-b border-[#E5E9F0] flex items-center justify-between gap-3 flex-wrap">
              <h1 className="text-base font-bold text-[#1F2937] tracking-tight">
                {activeMenu?.label || "Soạn thảo"}
              </h1>
              <span className="inline-flex items-center px-2.5 py-1 rounded-md text-xs font-medium bg-[#EAF1FF] text-[#2563EB] border border-[#BFDBFE]">
                {activeStandardSet?.badgeLabel || "Bộ GD&ĐT -- AUN-QA v4.0"}
              </span>
            </div>

            {/* Nội dung route hiện tại */}
            <div className="flex-1 p-5 flex flex-col min-h-0">
              <Outlet />
            </div>
          </div>
        </main>

        <RightFunctionSidebar />
      </div>

      <ToastContainer />
      <ConfirmModal />
    </div>
  );
}

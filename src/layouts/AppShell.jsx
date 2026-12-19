import React, { useEffect, useRef, useState } from "react";
import { Link, Outlet, useLocation, useNavigate } from "react-router-dom";
import {
  BarChart3,
  HelpCircle,
  LogIn,
  Menu,
  Minimize2,
  PanelRight,
} from "lucide-react";
import ConfirmModal from "../components/common/ConfirmModal";
import ShortcutsModal from "../components/common/ShortcutsModal";
import ToastContainer from "../components/common/ToastContainer";
import EvidenceTree from "../components/EvidenceTree/EvidenceTree";
import ContextProgressBar from "../components/layout/ContextProgressBar";
import WorkspaceStatusBar from "../components/layout/WorkspaceStatusBar";
import FunctionMenu, { MENU_ITEMS, MobileBottomNav } from "../components/Sidebar/FunctionMenu";
import ContextBreadcrumb from "../components/Topbar/ContextBreadcrumb";
import NotificationCenter from "../components/Topbar/NotificationCenter";
import UserMenu from "../components/Topbar/UserMenu";
import { CONTEXT_DATA } from "../mock/context";
import { useAuthStore } from "../store/useAuthStore";
import { useContextStore } from "../store/useContextStore";
import { useQemsStore } from "../store/useQemsStore";

const STORAGE_LEFT_KEY = "qems_left_sidebar_collapsed";
const STORAGE_RIGHT_KEY = "qems_right_sidebar_collapsed";

function readBoolStorage(key, fallback = false) {
  try {
    const raw = window.localStorage.getItem(key);
    if (raw === null) return fallback;
    return raw === "true";
  } catch {
    return fallback;
  }
}

export default function AppShell() {
  const location = useLocation();
  const navigate = useNavigate();
  const searchInputRef = useRef(null);

  const [leftCollapsed, setLeftCollapsed] = useState(() =>
    readBoolStorage(STORAGE_LEFT_KEY, false)
  );
  const [rightCollapsed, setRightCollapsed] = useState(() =>
    readBoolStorage(STORAGE_RIGHT_KEY, false)
  );
  const [mobileTreeOpen, setMobileTreeOpen] = useState(false);
  const [tabletMenuOpen, setTabletMenuOpen] = useState(false);

  const standardSetId = useContextStore((s) => s.standardSetId);
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const loginAsDefault = useAuthStore((s) => s.loginAsDefault);

  const confirmDialog = useQemsStore((s) => s.confirmDialog);
  const closeConfirm = useQemsStore((s) => s.closeConfirm);
  const progressBarVisible = useQemsStore((s) => s.progressBarVisible);
  const setProgressBarVisible = useQemsStore((s) => s.setProgressBarVisible);
  const editorFullscreen = useQemsStore((s) => s.editorFullscreen);
  const setEditorFullscreen = useQemsStore((s) => s.setEditorFullscreen);
  const shortcutsOpen = useQemsStore((s) => s.shortcutsOpen);
  const setShortcutsOpen = useQemsStore((s) => s.setShortcutsOpen);
  const toggleShortcuts = useQemsStore((s) => s.toggleShortcuts);
  const toggleTheme = useQemsStore((s) => s.toggleTheme);

  const toggleLeft = () => {
    setLeftCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(STORAGE_LEFT_KEY, String(next));
      } catch {
        // ignore storage quota errors
      }
      return next;
    });
  };

  const toggleRight = () => {
    setRightCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(STORAGE_RIGHT_KEY, String(next));
      } catch {
        // ignore storage quota errors
      }
      return next;
    });
  };

  // Đóng drawer khi đổi route
  useEffect(() => {
    setMobileTreeOpen(false);
    setTabletMenuOpen(false);
  }, [location.pathname]);

  // Chuyển hướng trang "Không đủ quyền" khi Axios gặp HTTP 403
  useEffect(() => {
    const onForbidden = () => {
      navigate("/khong-du-quyen", { replace: true });
    };
    window.addEventListener("qems:forbidden", onForbidden);
    return () => window.removeEventListener("qems:forbidden", onForbidden);
  }, [navigate]);

  const activeMenu =
    MENU_ITEMS.find((m) => m.to === location.pathname) || null;

  const pageTitle = activeMenu
    ? activeMenu.label
    : location.pathname === "/khong-du-quyen"
    ? "Không đủ quyền"
    : "Không tìm thấy trang";

  const activeStandardSet =
    CONTEXT_DATA.standardSets.find((s) => s.id === standardSetId) ||
    CONTEXT_DATA.standardSets[0];

  // Phím tắt toàn cục: "/" tìm nhanh, "?" bảng phím tắt, "Alt+D" chế độ tối, "Esc" đóng/thoát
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
        if (window.innerWidth < 1280) {
          setMobileTreeOpen(true);
          window.setTimeout(() => searchInputRef.current?.focus(), 80);
        } else if (leftCollapsed) {
          toggleLeft();
          window.setTimeout(() => searchInputRef.current?.focus(), 60);
        } else {
          searchInputRef.current?.focus();
        }
      } else if (e.key === "?" && !isEditingField && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        toggleShortcuts();
      } else if (e.altKey && (e.key === "d" || e.key === "D") && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        toggleTheme();
      } else if (e.key === "Escape") {
        if (confirmDialog) {
          closeConfirm();
        } else if (shortcutsOpen) {
          setShortcutsOpen(false);
        } else if (mobileTreeOpen || tabletMenuOpen) {
          setMobileTreeOpen(false);
          setTabletMenuOpen(false);
        } else if (editorFullscreen) {
          setEditorFullscreen(false);
        } else {
          window.dispatchEvent(new CustomEvent("qems:escape"));
        }
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [
    leftCollapsed,
    confirmDialog,
    closeConfirm,
    shortcutsOpen,
    setShortcutsOpen,
    toggleShortcuts,
    toggleTheme,
    mobileTreeOpen,
    tabletMenuOpen,
    editorFullscreen,
    setEditorFullscreen,
  ]);

  if (!isAuthenticated) {
    return (
      <div className="h-screen w-screen bg-[var(--qems-bg-canvas)] flex items-center justify-center p-4 text-[var(--qems-text-primary)]">
        <div className="w-full max-w-sm bg-[var(--qems-bg-surface)] rounded-[12px] border border-[var(--qems-border)] shadow-sm p-6 text-center space-y-4">
          <div className="w-11 h-11 rounded-xl bg-[var(--qems-accent)] text-white font-bold text-lg flex items-center justify-center mx-auto">
            Q
          </div>
          <div>
            <h1 className="text-base font-bold text-[var(--qems-text-primary)]">
              Đã đăng xuất khỏi QEMS
            </h1>
            <p className="text-xs text-[var(--qems-text-muted)] mt-1">
              Nhấn nút bên dưới để tiếp tục phiên làm việc quản lý minh chứng kiểm định.
            </p>
          </div>
          <button
            type="button"
            onClick={loginAsDefault}
            className="w-full h-9 inline-flex items-center justify-center gap-1.5 rounded-lg bg-[var(--qems-accent)] text-white text-xs font-semibold hover:bg-[var(--qems-accent-hover)] transition-colors"
          >
            <LogIn className="w-4 h-4" />
            Đăng nhập lại (Admin)
          </button>
        </div>
        <ToastContainer />
      </div>
    );
  }

  return (
    <div className="h-screen w-screen overflow-hidden flex flex-col bg-[var(--qems-bg-canvas)] text-[var(--qems-text-primary)]">
      {/* TOPBAR 56px */}
      <header className="h-14 shrink-0 bg-[var(--qems-bg-surface)] border-b border-[var(--qems-border)] px-3 sm:px-4 flex items-center justify-between gap-2 sm:gap-3 z-20">
        <div className="flex items-center gap-2 sm:gap-3 min-w-0">
          {!editorFullscreen && (
            <button
              type="button"
              onClick={() => setMobileTreeOpen(true)}
              aria-label="Mở Cây minh chứng"
              title="Mở Cây minh chứng"
              className="xl:hidden h-8 w-8 inline-flex items-center justify-center rounded-lg border border-[var(--qems-border)] bg-[var(--qems-bg-surface)] text-[var(--qems-text-secondary)] hover:bg-[var(--qems-bg-hover)] shrink-0"
            >
              <Menu className="w-4 h-4" />
            </button>
          )}

          <Link
            to="/soan-thao-dich"
            onClick={() => setEditorFullscreen(false)}
            className="flex items-center gap-2 shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--qems-accent)] rounded-lg"
          >
            <span className="w-8 h-8 rounded-lg bg-[var(--qems-accent)] text-white font-bold text-base flex items-center justify-center select-none">
              Q
            </span>
            <span className="text-[17px] font-bold tracking-tight text-[var(--qems-text-primary)] whitespace-nowrap">
              QEMS
            </span>
          </Link>

          <div className="h-5 w-px bg-[var(--qems-border)] hidden lg:block shrink-0" />

          <div className="hidden lg:block min-w-0">
            <ContextBreadcrumb />
          </div>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {editorFullscreen && (
            <button
              type="button"
              onClick={() => setEditorFullscreen(false)}
              className="h-8 inline-flex items-center gap-1.5 px-2.5 rounded-lg bg-[var(--qems-accent-soft)] text-[var(--qems-accent)] border border-[var(--qems-accent-border)] text-xs font-semibold hover:opacity-90 transition-opacity whitespace-nowrap"
            >
              <Minimize2 className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Thoát toàn màn hình</span>
            </button>
          )}

          {!progressBarVisible && !editorFullscreen && (
            <button
              type="button"
              onClick={() => setProgressBarVisible(true)}
              title="Hiện thanh tiến độ ngữ cảnh"
              aria-label="Hiện thanh tiến độ ngữ cảnh"
              className="h-8 inline-flex items-center gap-1 px-2 rounded-lg border border-[var(--qems-border)] bg-[var(--qems-bg-surface)] text-xs font-medium text-[var(--qems-text-secondary)] hover:bg-[var(--qems-bg-hover)] whitespace-nowrap"
            >
              <BarChart3 className="w-3.5 h-3.5 text-[var(--qems-accent)]" />
              <span className="hidden md:inline">Tiến độ</span>
            </button>
          )}

          {!editorFullscreen && (
            <button
              type="button"
              onClick={() => setTabletMenuOpen(true)}
              aria-label="Mở menu Chức năng"
              title="Mở menu Chức năng"
              className="hidden md:inline-flex xl:hidden h-8 items-center gap-1.5 px-2.5 rounded-lg border border-[var(--qems-border)] bg-[var(--qems-bg-surface)] text-xs font-medium text-[var(--qems-text-primary)] hover:bg-[var(--qems-bg-hover)] whitespace-nowrap"
            >
              <PanelRight className="w-3.5 h-3.5 text-[var(--qems-text-muted)]" />
              <span>Chức năng</span>
            </button>
          )}

          <NotificationCenter />

          <button
            type="button"
            onClick={toggleShortcuts}
            aria-label="Mở bảng phím tắt"
            title="Phím tắt (?)"
            className="h-8 w-8 inline-flex items-center justify-center rounded-lg border border-[var(--qems-border)] bg-[var(--qems-bg-surface)] text-[var(--qems-text-secondary)] hover:bg-[var(--qems-bg-hover)] hover:text-[var(--qems-text-primary)] transition-colors shrink-0"
          >
            <HelpCircle className="w-4 h-4" />
          </button>

          <UserMenu />
        </div>
      </header>

      {/* THANH TIẾN ĐỘ NGỮ CẢNH NGAY DƯỚI TOPBAR */}
      {progressBarVisible && !editorFullscreen && (
        <ContextProgressBar
          onFilterPick={() => {
            if (window.innerWidth < 1280) {
              setMobileTreeOpen(true);
            }
          }}
        />
      )}

      {/* THÂN CHÍNH: >=1280px 3 cột; 768-1279px ngăn kéo; <768px 1 cột + menu đáy */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        {/* CỘT TRÁI — Cây minh chứng (Desktop >= 1280px) */}
        {!editorFullscreen && (
          <div className="hidden xl:flex min-h-0">
            <EvidenceTree
              searchInputRef={searchInputRef}
              collapsed={leftCollapsed}
              onToggle={toggleLeft}
            />
          </div>
        )}

        {/* CỘT GIỮA — Vùng làm việc chính */}
        <main className="flex-1 min-w-0 overflow-y-auto qems-scroll p-3 sm:p-4 md:p-5 pb-16 md:pb-5 flex flex-col">
          <div className="bg-[var(--qems-bg-surface)] rounded-[12px] border border-[var(--qems-border)] shadow-[0_1px_3px_rgba(15,23,42,0.05)] flex-1 flex flex-col overflow-hidden">
            {!editorFullscreen && (
              <div className="px-5 py-3.5 border-b border-[var(--qems-border)] flex items-center justify-between gap-3 flex-wrap">
                <h1 className="text-base font-bold text-[var(--qems-text-primary)] tracking-tight">
                  {pageTitle}
                </h1>
                <span className="inline-flex items-center px-2.5 py-1 rounded-md text-xs font-medium bg-[var(--qems-accent-soft)] text-[var(--qems-accent)] border border-[var(--qems-accent-border)]">
                  {activeStandardSet?.badgeLabel || "Bộ GD&ĐT (TT 04/2025) -- AUN-QA v4.0"}
                </span>
              </div>
            )}

            <div className="flex-1 p-4 sm:p-5 flex flex-col min-h-0 overflow-y-auto qems-scroll">
              <Outlet />
            </div>

            {!editorFullscreen && <WorkspaceStatusBar />}
          </div>
        </main>

        {/* CỘT PHẢI — Menu Chức năng (Desktop >= 1280px) */}
        {!editorFullscreen && (
          <div className="hidden xl:flex min-h-0">
            <FunctionMenu collapsed={rightCollapsed} onToggle={toggleRight} />
          </div>
        )}
      </div>

      {/* NGĂN KÉO CỘT TRÁI (< 1280px) */}
      {mobileTreeOpen && !editorFullscreen && (
        <div
          className="xl:hidden fixed inset-0 z-40 flex bg-black/45"
          onClick={() => setMobileTreeOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="h-full shadow-2xl flex flex-col bg-[var(--qems-bg-surface)]"
          >
            <EvidenceTree
              searchInputRef={searchInputRef}
              inDrawer
              onCloseDrawer={() => setMobileTreeOpen(false)}
            />
          </div>
        </div>
      )}

      {/* NGĂN KÉO CỘT PHẢI (768px - 1279px) */}
      {tabletMenuOpen && !editorFullscreen && (
        <div
          className="hidden md:flex xl:hidden fixed inset-0 z-40 justify-end bg-black/45"
          onClick={() => setTabletMenuOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="h-full shadow-2xl flex flex-col bg-[var(--qems-bg-surface)]"
          >
            <FunctionMenu
              inDrawer
              onCloseDrawer={() => setTabletMenuOpen(false)}
            />
          </div>
        </div>
      )}

      {/* MENU ĐÁY MÀN HÌNH (< 768px) */}
      {!editorFullscreen && <MobileBottomNav />}

      <ShortcutsModal />
      <ToastContainer />
      <ConfirmModal />
    </div>
  );
}

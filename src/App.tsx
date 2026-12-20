import React from "react";
import { BrowserRouter, HashRouter, Navigate, Route, Routes } from "react-router-dom";
import AppShell from "./layouts/AppShell";
import ForbiddenPage from "./pages/ForbiddenPage";
import KhoVatLyPage from "./pages/KhoVatLyPage";
import Nd30RulesPage from "./pages/Nd30RulesPage";
import NotFoundPage from "./pages/NotFoundPage";
import PheDuyetLogPage from "./pages/PheDuyetLogPage";
import PlaceholderPage from "./pages/PlaceholderPage";
import SoanThaoDichPage from "./pages/SoanThaoDichPage";
import { useAuthStore } from "./store/useAuthStore";

function RequireAdmin({ children }: { children: React.ReactNode }) {
  const currentRole = useAuthStore((s) => s.currentRole);
  if (currentRole?.id !== "admin") {
    return <ForbiddenPage requiredPermission="Quản trị phân quyền (Admin)" />;
  }
  return <>{children}</>;
}

interface AppErrorBoundaryState {
  hasError: boolean;
  message: string;
}

class AppErrorBoundary extends React.Component<
  { children: React.ReactNode },
  AppErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: "" };
  }

  static getDerivedStateFromError(error: Error): AppErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || "Đã xảy ra lỗi không xác định khi khởi tạo giao diện.",
    };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-[#F5F7FA] p-6 text-[#1F2937]">
          <div className="max-w-md w-full bg-white border border-[#E5E9F0] rounded-xl p-6 shadow-sm space-y-3">
            <h1 className="text-base font-bold text-[#DC2626]">
              Không thể hiển thị ứng dụng QEMS
            </h1>
            <p className="text-sm text-[#4B5563] break-words">{this.state.message}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-4 py-2 text-xs font-semibold text-white bg-[#2563EB] rounded-lg hover:bg-[#1D4ED8]"
            >
              Tải lại trang
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

export default function App() {
  const routerBasename = (import.meta.env.BASE_URL || "/").replace(/\/+$/, "") || "/";
  const isStaticDemo = import.meta.env.VITE_STATIC_DEMO === "1";

  const routes = (
    <Routes>
      <Route element={<AppShell />}>
        <Route index element={<Navigate to="/soan-thao-dich" replace />} />
        <Route path="/tong-quan" element={<PlaceholderPage title="Tổng quan" />} />
        <Route path="/danh-muc" element={<PlaceholderPage title="Danh mục minh chứng" />} />
        <Route path="/phan-cong" element={<PlaceholderPage title="Phân công" />} />
        <Route path="/phe-duyet-log" element={<PheDuyetLogPage />} />
        <Route path="/soan-thao-dich" element={<SoanThaoDichPage />} />
        <Route path="/ma-tran-doi-sanh" element={<PlaceholderPage title="Ma trận đối sánh" />} />
        <Route path="/kho-vat-ly" element={<KhoVatLyPage />} />
        <Route path="/nganh-bo-chuan" element={<PlaceholderPage title="Ngành & Bộ chuẩn" />} />
        <Route
          path="/quy-tac-the-thuc"
          element={
            <RequireAdmin>
              <Nd30RulesPage />
            </RequireAdmin>
          }
        />
        <Route
          path="/phan-quyen"
          element={
            <RequireAdmin>
              <PlaceholderPage title="Phân quyền" />
            </RequireAdmin>
          }
        />
        <Route path="/khong-du-quyen" element={<ForbiddenPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );

  return (
    <AppErrorBoundary>
      {isStaticDemo ? (
        <HashRouter>{routes}</HashRouter>
      ) : (
        <BrowserRouter basename={routerBasename}>{routes}</BrowserRouter>
      )}
    </AppErrorBoundary>
  );
}

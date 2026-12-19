import axios from "axios";
import { useAuthStore } from "../store/useAuthStore";
import { useQemsStore } from "../store/useQemsStore";

/**
 * Kiểm tra xem có đang bật chế độ dữ liệu giả lập (mock) hay không.
 * Khi `VITE_USE_MOCK=1` (hoặc `"true"`), hoặc khi biến chưa được cấu hình, hệ thống dùng mock fallback.
 * Đặt `VITE_USE_MOCK=0` hoặc `"false"` để gọi API Django REST thực.
 * @returns {boolean}
 */
export function isMockApiEnabled() {
  const raw = import.meta.env.VITE_USE_MOCK;
  if (raw === undefined || raw === "") return true;
  return raw === "1" || raw === "true";
}

export const USE_MOCK_API = isMockApiEnabled();

/**
 * Chuẩn hóa `VITE_API_BASE_URL` để không bị lặp `/api/api/...`.
 * @param {string | undefined} rawBaseUrl
 * @returns {string}
 */
function normalizeApiBaseUrl(rawBaseUrl) {
  if (!rawBaseUrl) return "";
  return String(rawBaseUrl)
    .trim()
    .replace(/\/+$/, "")
    .replace(/\/api$/i, "");
}

/**
 * Kiểm tra lỗi có phải do hủy request (`AbortController` / Axios Cancel) hay không.
 * @param {unknown} error
 * @returns {boolean}
 */
export function isRequestCanceled(error) {
  if (!error) return false;
  if (axios.isCancel(error)) return true;
  const errObj = /** @type {{ code?: string, name?: string }} */ (error);
  return (
    errObj.code === "ERR_CANCELED" ||
    errObj.name === "CanceledError" ||
    errObj.name === "AbortError"
  );
}

/**
 * Trích xuất tên người đang giữ phiên biên tập từ payload lỗi 409.
 * @param {Record<string, any> | undefined} data
 * @returns {string}
 */
function extractConflictHolderName(data) {
  if (!data || typeof data !== "object") return "";
  if (typeof data.holder_name === "string" && data.holder_name.trim()) {
    return data.holder_name.trim();
  }
  if (typeof data.editor_name === "string" && data.editor_name.trim()) {
    return data.editor_name.trim();
  }
  if (typeof data.detail === "string") {
    const match = data.detail.match(/đang được\s+(.+?)\s+(?:chỉnh sửa|giữ|biên tập)/i);
    if (match?.[1]) return match[1].trim();
  }
  return "";
}

/**
 * Instance Axios dùng chung cho toàn bộ phân hệ quản lý minh chứng.
 */
export const apiClient = axios.create({
  baseURL: normalizeApiBaseUrl(import.meta.env.VITE_API_BASE_URL),
  timeout: 15000,
  headers: {
    Accept: "application/json",
  },
});

apiClient.interceptors.request.use((config) => {
  try {
    const token = window.localStorage.getItem("qems_access_token");
    if (token) {
      config.headers = config.headers || {};
      config.headers.Authorization = `Bearer ${token}`;
    }
  } catch {
    // ignore storage access issues
  }
  return config;
});

apiClient.interceptors.response.use(
  (response) => response,
  (error) => {
    if (isRequestCanceled(error)) {
      return Promise.reject(error);
    }

    const status = error?.response?.status;
    const data = error?.response?.data;

    if (status === 401) {
      try {
        window.localStorage.removeItem("qems_access_token");
      } catch {
        // ignore storage errors
      }
      useAuthStore.getState().logout();
      useQemsStore.getState().addToast({
        type: "warning",
        title: "Phiên đăng nhập hết hạn (401)",
        message: "Vui lòng đăng nhập lại để tiếp tục làm việc.",
      });
    } else if (status === 403) {
      useQemsStore.getState().addToast({
        type: "error",
        title: "Không đủ quyền truy cập (403)",
        message: data?.detail || "Bạn không có quyền thực hiện thao tác này.",
      });
      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("qems:forbidden"));
      }
    } else if (status === 409) {
      const holderName = extractConflictHolderName(data);
      useQemsStore.getState().addToast({
        type: "warning",
        title: "Xung đột phiên biên tập (409)",
        message: holderName
          ? `Tài liệu đang được ${holderName} giữ phiên biên tập.`
          : data?.detail || "Tài nguyên đang bị khóa bởi người dùng khác.",
      });
    }

    return Promise.reject(error);
  }
);

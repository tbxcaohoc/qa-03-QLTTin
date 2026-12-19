import { create } from "zustand";

export const AUTH_ROLES = [
  {
    id: "admin",
    label: "Admin",
    userName: "Quản trị hệ thống",
    permissions: [
      "view",
      "download",
      "generate",
      "edit",
      "upload",
      "restore",
      "submit",
      "approve",
      "reject",
      "replace",
    ],
  },
  {
    id: "assignee",
    label: "Cán bộ phụ trách",
    userName: "Nguyễn Minh Anh",
    permissions: ["view", "download", "generate", "edit", "upload", "restore", "submit"],
  },
  {
    id: "approver",
    label: "Người duyệt",
    userName: "PGS.TS Lê Minh Hoàng",
    permissions: ["view", "download", "approve", "reject", "replace"],
  },
  {
    id: "viewer",
    label: "Người xem",
    userName: "ThS. Trần Thu Trang",
    permissions: ["view", "download"],
  },
];

export const useAuthStore = create((set, get) => ({
  roles: AUTH_ROLES,
  currentRole: AUTH_ROLES[0],
  isAuthenticated: true,

  setRole: (roleId) => {
    const found = AUTH_ROLES.find((r) => r.id === roleId) || AUTH_ROLES[0];
    set({ currentRole: found, isAuthenticated: true });
  },

  can: (permission) => {
    const role = get().currentRole;
    return Boolean(role?.permissions?.includes(permission));
  },

  logout: () => set({ isAuthenticated: false }),
  loginAsDefault: () => set({ currentRole: AUTH_ROLES[0], isAuthenticated: true }),
}));

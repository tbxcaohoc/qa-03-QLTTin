import React from "react";
import { LogOut, Moon, Sun, UserCircle2 } from "lucide-react";
import { useAuthStore } from "../../store/useAuthStore";
import { useQemsStore } from "../../store/useQemsStore";

export default function UserMenu() {
  const roles = useAuthStore((s) => s.roles);
  const currentRole = useAuthStore((s) => s.currentRole);
  const setRole = useAuthStore((s) => s.setRole);
  const logout = useAuthStore((s) => s.logout);

  const theme = useQemsStore((s) => s.theme);
  const toggleTheme = useQemsStore((s) => s.toggleTheme);
  const addToast = useQemsStore((s) => s.addToast);
  const openConfirm = useQemsStore((s) => s.openConfirm);

  const handleRoleChange = (e) => {
    const nextId = e.target.value;
    setRole(nextId);
    const matched = roles.find((r) => r.id === nextId);
    if (matched) {
      addToast({
        type: "info",
        title: "Đã chuyển vai trò làm việc",
        message: `${matched.label} — ${matched.userName}`,
      });
    }
  };

  const handleLogoutClick = () => {
    openConfirm({
      title: "Đăng xuất khỏi hệ thống QEMS?",
      description:
        "Phiên làm việc hiện tại sẽ kết thúc. Các phiên biên tập chưa lưu sẽ không được giữ lại.",
      confirmLabel: "Đăng xuất",
      tone: "danger",
      onConfirm: () => {
        logout();
        addToast({
          type: "info",
          title: "Đã đăng xuất",
          message: "Bạn có thể đăng nhập lại bất cứ lúc nào để tiếp tục.",
        });
      },
    });
  };

  const isDark = theme === "dark";

  return (
    <div className="flex items-center gap-2 shrink-0">
      <button
        type="button"
        onClick={toggleTheme}
        aria-label={isDark ? "Chuyển sang chế độ sáng" : "Chuyển sang chế độ tối"}
        title={isDark ? "Chế độ sáng (Alt + D)" : "Chế độ tối (Alt + D)"}
        className="h-8 w-8 inline-flex items-center justify-center rounded-lg border border-[var(--qems-border)] bg-[var(--qems-bg-surface)] text-[var(--qems-text-secondary)] hover:bg-[var(--qems-bg-hover)] hover:text-[var(--qems-text-primary)] transition-colors shrink-0"
      >
        {isDark ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4" />}
      </button>

      <div className="relative flex items-center">
        <UserCircle2 className="w-4 h-4 text-[var(--qems-accent)] absolute left-2.5 pointer-events-none" />
        <select
          aria-label="Chọn vai trò người dùng"
          title={`Người dùng: ${currentRole.userName}`}
          value={currentRole.id}
          onChange={handleRoleChange}
          className="h-8 pl-8 pr-3 rounded-lg bg-[var(--qems-accent-soft)] text-[var(--qems-accent)] text-xs font-semibold border border-[var(--qems-accent-border)] focus:outline-none focus:ring-2 focus:ring-[var(--qems-accent)]/20 cursor-pointer"
        >
          {roles.map((role) => (
            <option
              key={role.id}
              value={role.id}
              className="text-[var(--qems-text-primary)] bg-[var(--qems-bg-surface)]"
            >
              {role.label}
            </option>
          ))}
        </select>
      </div>

      <button
        type="button"
        onClick={handleLogoutClick}
        className="h-8 inline-flex items-center gap-1.5 px-2.5 sm:px-3 rounded-lg border border-[var(--qems-border)] bg-[var(--qems-bg-surface)] text-xs font-medium text-[var(--qems-text-primary)] hover:bg-[var(--qems-bg-hover)] transition-colors whitespace-nowrap shrink-0"
      >
        <LogOut className="w-3.5 h-3.5 text-[var(--qems-text-muted)]" />
        <span className="hidden sm:inline">Đăng xuất</span>
      </button>
    </div>
  );
}

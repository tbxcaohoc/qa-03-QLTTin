import React from "react";
import { Keyboard, X } from "lucide-react";
import { useQemsStore } from "../../store/useQemsStore";

const SHORTCUT_GROUPS = [
  {
    group: "Cây minh chứng & Điều hướng",
    items: [
      { keys: ["/"], desc: "Đưa con trỏ vào ô tìm nhanh Mã MC" },
      { keys: ["↑", "↓"], desc: "Di chuyển qua các mục trong cây minh chứng" },
      { keys: ["←", "→"], desc: "Thu gọn hoặc mở rộng Tiêu chuẩn / Tiêu chí" },
      { keys: ["Enter"], desc: "Chọn Mã MC đang được focus" },
    ],
  },
  {
    group: "Soạn thảo & Giao diện",
    items: [
      { keys: ["Ctrl", "S"], desc: "Lưu nháp văn bản đang soạn theo NĐ 30" },
      { keys: ["F11"], desc: "Bật / tắt chế độ toàn màn hình ở tab Biên tập" },
      { keys: ["Alt", "D"], desc: "Chuyển đổi chế độ Sáng / Tối" },
      { keys: ["Esc"], desc: "Thoát toàn màn hình, đóng hộp thoại hoặc ngăn kéo" },
      { keys: ["?"], desc: "Mở / đóng bảng danh sách phím tắt" },
    ],
  },
];

export default function ShortcutsModal() {
  const open = useQemsStore((s) => s.shortcutsOpen);
  const setShortcutsOpen = useQemsStore((s) => s.setShortcutsOpen);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="qems-shortcuts-title"
      onClick={() => setShortcutsOpen(false)}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg rounded-xl border border-[var(--qems-border)] bg-[var(--qems-bg-surface)] shadow-xl overflow-hidden"
      >
        <div className="px-5 py-3.5 border-b border-[var(--qems-border)] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="w-8 h-8 rounded-lg bg-[var(--qems-accent-soft)] text-[var(--qems-accent)] flex items-center justify-center">
              <Keyboard className="w-4 h-4" />
            </span>
            <div>
              <h2
                id="qems-shortcuts-title"
                className="text-sm font-bold text-[var(--qems-text-primary)]"
              >
                Phím tắt hệ thống
              </h2>
              <p className="text-[11px] text-[var(--qems-text-muted)]">
                Thao tác nhanh trên bàn phím trong QEMS v7
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setShortcutsOpen(false)}
            aria-label="Đóng hộp thoại phím tắt"
            className="p-1.5 rounded-lg text-[var(--qems-text-muted)] hover:text-[var(--qems-text-primary)] hover:bg-[var(--qems-bg-hover)] transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-5 max-h-[70vh] overflow-y-auto qems-scroll">
          {SHORTCUT_GROUPS.map((section) => (
            <section key={section.group} className="space-y-2">
              <h3 className="text-xs font-semibold text-[var(--qems-text-muted)]">
                {section.group}
              </h3>
              <div className="divide-y divide-[var(--qems-border)] rounded-lg border border-[var(--qems-border)]">
                {section.items.map((item) => (
                  <div
                    key={item.desc}
                    className="px-3.5 py-2.5 flex items-center justify-between gap-4 text-xs"
                  >
                    <span className="text-[var(--qems-text-primary)]">{item.desc}</span>
                    <span className="flex items-center gap-1 shrink-0">
                      {item.keys.map((k, idx) => (
                        <React.Fragment key={k}>
                          {idx > 0 && (
                            <span className="text-[var(--qems-text-faint)] text-[10px]">
                              +
                            </span>
                          )}
                          <kbd className="min-w-[26px] h-6 px-1.5 inline-flex items-center justify-center rounded-md border border-[var(--qems-border-strong)] bg-[var(--qems-bg-subtle)] font-mono text-[11px] font-semibold text-[var(--qems-text-primary)]">
                            {k}
                          </kbd>
                        </React.Fragment>
                      ))}
                    </span>
                  </div>
                ))}
              </div>
            </section>
          ))}
        </div>

        <div className="px-5 py-3 border-t border-[var(--qems-border)] bg-[var(--qems-bg-subtle)] flex items-center justify-between text-[11px] text-[var(--qems-text-muted)]">
          <span>Nhấn Esc để đóng hộp thoại</span>
          <button
            type="button"
            onClick={() => setShortcutsOpen(false)}
            className="px-3 py-1.5 rounded-lg bg-[var(--qems-accent)] text-white text-xs font-semibold hover:bg-[var(--qems-accent-hover)] transition-colors"
          >
            Đã hiểu
          </button>
        </div>
      </div>
    </div>
  );
}

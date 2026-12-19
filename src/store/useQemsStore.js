import { create } from "zustand";
import { CONTEXT_HIERARCHY, ROLES } from "../mock/contextData";

const THEME_STORAGE_KEY = "qems_theme";
const PROGRESS_STORAGE_KEY = "qems_progress_bar_visible";

function readInitialTheme() {
  try {
    const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === "dark" || saved === "light") {
      document.documentElement.classList.toggle("dark", saved === "dark");
      return saved;
    }
  } catch {
    // ignore storage access issues
  }
  return "light";
}

function readInitialProgressVisible() {
  try {
    const saved = window.localStorage.getItem(PROGRESS_STORAGE_KEY);
    if (saved === "false") return false;
  } catch {
    // ignore storage access issues
  }
  return true;
}

function applyThemeClass(theme) {
  try {
    document.documentElement.classList.toggle("dark", theme === "dark");
    window.localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // ignore storage access issues
  }
}

function resolveCascade({ educationLevelId, majorId, programId, standardSetId }) {
  const levels = CONTEXT_HIERARCHY.educationLevels;
  const nextLevelId = levels.some((l) => l.id === educationLevelId)
    ? educationLevelId
    : levels[0].id;

  const validMajors = CONTEXT_HIERARCHY.majors.filter((m) => m.educationLevelId === nextLevelId);
  const nextMajorId = validMajors.some((m) => m.id === majorId)
    ? majorId
    : validMajors[0]?.id || "";

  const validPrograms = CONTEXT_HIERARCHY.programs.filter((p) => p.majorId === nextMajorId);
  const nextProgramId = validPrograms.some((p) => p.id === programId)
    ? programId
    : validPrograms[0]?.id || "";

  const validSets = CONTEXT_HIERARCHY.standardSets.filter((s) =>
    s.programIds.includes(nextProgramId)
  );
  const nextStandardSetId = validSets.some((s) => s.id === standardSetId)
    ? standardSetId
    : validSets[0]?.id || CONTEXT_HIERARCHY.standardSets[0].id;

  return {
    educationLevelId: nextLevelId,
    majorId: nextMajorId,
    programId: nextProgramId,
    standardSetId: nextStandardSetId,
  };
}

export const useQemsStore = create((set, get) => ({
  // Bộ lọc ngữ cảnh chuỗi phụ thuộc
  ...resolveCascade({
    educationLevelId: "edu-dh",
    majorId: "maj-cntt",
    programId: "prg-cntt-ud",
    standardSetId: "ssv-moet-2025",
  }),
  setEducationLevel: (educationLevelId) =>
    set((state) => ({
      ...resolveCascade({
        educationLevelId,
        majorId: "",
        programId: "",
        standardSetId: "",
      }),
      selectedEvidenceId: null,
      dataVersion: state.dataVersion + 1,
      lastSyncedAt: new Date().toISOString(),
    })),
  setMajor: (majorId) =>
    set((state) => ({
      ...resolveCascade({
        educationLevelId: state.educationLevelId,
        majorId,
        programId: "",
        standardSetId: "",
      }),
      selectedEvidenceId: null,
      dataVersion: state.dataVersion + 1,
      lastSyncedAt: new Date().toISOString(),
    })),
  setProgram: (programId) =>
    set((state) => ({
      ...resolveCascade({
        educationLevelId: state.educationLevelId,
        majorId: state.majorId,
        programId,
        standardSetId: "",
      }),
      selectedEvidenceId: null,
      dataVersion: state.dataVersion + 1,
      lastSyncedAt: new Date().toISOString(),
    })),
  setStandardSet: (standardSetId) =>
    set((state) => ({
      standardSetId,
      selectedEvidenceId: null,
      dataVersion: state.dataVersion + 1,
      lastSyncedAt: new Date().toISOString(),
    })),

  // Vai trò / người dùng
  currentRole: ROLES[0],
  setCurrentRoleById: (roleId) => {
    const found = ROLES.find((r) => r.id === roleId) || ROLES[0];
    set({ currentRole: found });
  },

  // Bố cục 3 cột & chế độ toàn màn hình Biên tập
  leftCollapsed: false,
  rightCollapsed: false,
  toggleLeft: () => set((s) => ({ leftCollapsed: !s.leftCollapsed })),
  toggleRight: () => set((s) => ({ rightCollapsed: !s.rightCollapsed })),

  editorFullscreen: false,
  setEditorFullscreen: (editorFullscreen) => set({ editorFullscreen }),
  toggleEditorFullscreen: () => set((s) => ({ editorFullscreen: !s.editorFullscreen })),

  // Thanh tiến độ ngữ cảnh (tùy chọn ẩn)
  progressBarVisible: readInitialProgressVisible(),
  setProgressBarVisible: (visible) => {
    try {
      window.localStorage.setItem(PROGRESS_STORAGE_KEY, String(visible));
    } catch {
      // ignore storage issues
    }
    set({ progressBarVisible: visible });
  },
  toggleProgressBar: () => {
    const next = !get().progressBarVisible;
    get().setProgressBarVisible(next);
  },

  // Giao diện sáng / tối
  theme: readInitialTheme(),
  setTheme: (theme) => {
    applyThemeClass(theme);
    set({ theme });
  },
  toggleTheme: () => {
    const next = get().theme === "dark" ? "light" : "dark";
    applyThemeClass(next);
    set({ theme: next });
  },

  // Hộp thoại phím tắt
  shortcutsOpen: false,
  setShortcutsOpen: (shortcutsOpen) => set({ shortcutsOpen }),
  toggleShortcuts: () => set((s) => ({ shortcutsOpen: !s.shortcutsOpen })),

  // Minh chứng đang chọn & tìm nhanh cây
  selectedEvidenceId: "ev-1",
  selectEvidence: (id) => set({ selectedEvidenceId: id }),
  treeSearchQuery: "",
  setTreeSearchQuery: (q) => set({ treeSearchQuery: q }),

  // Đồng bộ dữ liệu toàn cục
  dataVersion: 0,
  lastSyncedAt: new Date().toISOString(),
  bumpDataVersion: () =>
    set((s) => ({
      dataVersion: s.dataVersion + 1,
      lastSyncedAt: new Date().toISOString(),
    })),
  markSynced: () => set({ lastSyncedAt: new Date().toISOString() }),

  // Toast tự tắt sau 4s
  toasts: [],
  addToast: ({ type = "info", title, message }) => {
    const id = `toast-${Date.now()}-${Math.random().toString(16).slice(2, 6)}`;
    set((s) => ({ toasts: [...s.toasts, { id, type, title, message }] }));
    window.setTimeout(() => {
      get().dismissToast(id);
    }, 4000);
  },
  dismissToast: (id) =>
    set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),

  // Hộp thoại xác nhận hành động nguy hiểm
  confirmDialog: null,
  openConfirm: (config) => set({ confirmDialog: config }),
  closeConfirm: () => set({ confirmDialog: null }),
}));

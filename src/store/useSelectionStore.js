import { create } from "zustand";

export const useSelectionStore = create((set) => ({
  selectedEvidenceId: "ev-1",
  setSelectedEvidenceId: (id) => set({ selectedEvidenceId: id }),

  selectedVersionId: null,
  setSelectedVersionId: (versionId) => set({ selectedVersionId: versionId }),

  pendingPreviewVersionId: null,
  requestPreviewVersion: (versionId) => set({ pendingPreviewVersionId: versionId }),
  clearPendingPreviewVersion: () => set({ pendingPreviewVersionId: null }),

  pendingEditVersion: null,
  requestEditVersion: (evidenceId, versionId) =>
    set({ pendingEditVersion: { evidenceId, versionId } }),
  clearPendingEditVersion: () => set({ pendingEditVersion: null }),

  expandedStandards: { "std-H-1": true, "std-H-2": true },
  expandedCriteria: { "crit-H-1-1": true, "crit-H-1-2": true },
  expandedEvidences: {},

  toggleStandard: (stdId) =>
    set((s) => ({
      expandedStandards: {
        ...s.expandedStandards,
        [stdId]: !s.expandedStandards[stdId],
      },
    })),

  setStandardExpanded: (stdId, open) =>
    set((s) => ({
      expandedStandards: { ...s.expandedStandards, [stdId]: open },
    })),

  toggleCriterion: (critId) =>
    set((s) => ({
      expandedCriteria: {
        ...s.expandedCriteria,
        [critId]: !s.expandedCriteria[critId],
      },
    })),

  setCriterionExpanded: (critId, open) =>
    set((s) => ({
      expandedCriteria: { ...s.expandedCriteria, [critId]: open },
    })),

  toggleEvidence: (evId) =>
    set((s) => ({
      expandedEvidences: {
        ...s.expandedEvidences,
        [evId]: !s.expandedEvidences[evId],
      },
    })),

  setEvidenceExpanded: (evId, open) =>
    set((s) => ({
      expandedEvidences: { ...s.expandedEvidences, [evId]: open },
    })),

  revealEvidenceInTree: ({
    standardId,
    criterionId,
    evidenceId,
    versionId = null,
    resetFilter = false,
  }) =>
    set((s) => ({
      selectedEvidenceId: evidenceId || s.selectedEvidenceId,
      selectedVersionId: versionId ?? s.selectedVersionId,
      expandedStandards: standardId
        ? { ...s.expandedStandards, [standardId]: true }
        : s.expandedStandards,
      expandedCriteria: criterionId
        ? { ...s.expandedCriteria, [criterionId]: true }
        : s.expandedCriteria,
      expandedEvidences: evidenceId
        ? { ...s.expandedEvidences, [evidenceId]: true }
        : s.expandedEvidences,
      ...(resetFilter ? { statusFilter: "ALL", searchInput: "" } : {}),
    })),

  expandAll: (standardIds, criterionIds, evidenceIds = []) =>
    set(() => {
      const nextStd = {};
      const nextCrit = {};
      const nextEv = {};
      standardIds.forEach((id) => {
        nextStd[id] = true;
      });
      criterionIds.forEach((id) => {
        nextCrit[id] = true;
      });
      evidenceIds.forEach((id) => {
        nextEv[id] = true;
      });
      return {
        expandedStandards: nextStd,
        expandedCriteria: nextCrit,
        expandedEvidences: nextEv,
      };
    }),

  collapseAll: () =>
    set({ expandedStandards: {}, expandedCriteria: {}, expandedEvidences: {} }),

  statusFilter: "ALL",
  setStatusFilter: (statusFilter) => set({ statusFilter }),

  searchInput: "",
  setSearchInput: (searchInput) => set({ searchInput }),
}));

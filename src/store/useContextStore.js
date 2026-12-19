import { create } from "zustand";
import { CONTEXT_DATA } from "../mock/context";

function resolveCascade({ educationLevelId, majorId, programId, standardSetId }) {
  const levels = CONTEXT_DATA.educationLevels;
  const nextLevelId = levels.some((l) => l.id === educationLevelId)
    ? educationLevelId
    : levels[0].id;

  const majors = CONTEXT_DATA.majors.filter((m) => m.educationLevelId === nextLevelId);
  const nextMajorId = majors.some((m) => m.id === majorId)
    ? majorId
    : majors[0]?.id || "";

  const programs = CONTEXT_DATA.programs.filter((p) => p.majorId === nextMajorId);
  const nextProgramId = programs.some((p) => p.id === programId)
    ? programId
    : programs[0]?.id || "";

  const standardSets = CONTEXT_DATA.standardSets.filter((s) =>
    s.programIds.includes(nextProgramId)
  );
  const nextStandardSetId = standardSets.some((s) => s.id === standardSetId)
    ? standardSetId
    : standardSets[0]?.id || CONTEXT_DATA.standardSets[0].id;

  return {
    educationLevelId: nextLevelId,
    majorId: nextMajorId,
    programId: nextProgramId,
    standardSetId: nextStandardSetId,
  };
}

export const useContextStore = create((set) => ({
  ...resolveCascade({
    educationLevelId: "edu-dh",
    majorId: "maj-cntt",
    programId: "prg-cntt-ud",
    standardSetId: "ssv-moet-2025",
  }),

  setEducationLevel: (educationLevelId) =>
    set(() =>
      resolveCascade({
        educationLevelId,
        majorId: "",
        programId: "",
        standardSetId: "",
      })
    ),

  setMajor: (majorId) =>
    set((state) =>
      resolveCascade({
        educationLevelId: state.educationLevelId,
        majorId,
        programId: "",
        standardSetId: "",
      })
    ),

  setProgram: (programId) =>
    set((state) =>
      resolveCascade({
        educationLevelId: state.educationLevelId,
        majorId: state.majorId,
        programId,
        standardSetId: "",
      })
    ),

  setStandardSet: (standardSetId) =>
    set((state) =>
      resolveCascade({
        educationLevelId: state.educationLevelId,
        majorId: state.majorId,
        programId: state.programId,
        standardSetId,
      })
    ),
}));

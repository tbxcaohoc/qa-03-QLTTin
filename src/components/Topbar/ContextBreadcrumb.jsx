import React, { useMemo } from "react";
import { CONTEXT_DATA } from "../../mock/context";
import { useContextStore } from "../../store/useContextStore";
import { useQemsStore } from "../../store/useQemsStore";
import { useSelectionStore } from "../../store/useSelectionStore";

const selectClass =
  "h-8 max-w-[175px] truncate rounded-lg border border-[var(--qems-border)] bg-[var(--qems-bg-subtle)] px-2.5 text-xs font-medium text-[var(--qems-text-primary)] hover:border-[var(--qems-border-strong)] focus:border-[var(--qems-accent)] focus:bg-[var(--qems-bg-surface)] focus:outline-none focus:ring-2 focus:ring-[var(--qems-accent)]/15 transition-colors cursor-pointer";

export default function ContextBreadcrumb() {
  const educationLevelId = useContextStore((s) => s.educationLevelId);
  const majorId = useContextStore((s) => s.majorId);
  const programId = useContextStore((s) => s.programId);
  const standardSetId = useContextStore((s) => s.standardSetId);

  const setEducationLevel = useContextStore((s) => s.setEducationLevel);
  const setMajor = useContextStore((s) => s.setMajor);
  const setProgram = useContextStore((s) => s.setProgram);
  const setStandardSet = useContextStore((s) => s.setStandardSet);

  const setSelectedEvidenceId = useSelectionStore((s) => s.setSelectedEvidenceId);
  const bumpDataVersion = useQemsStore((s) => s.bumpDataVersion);

  const majors = useMemo(
    () => CONTEXT_DATA.majors.filter((m) => m.educationLevelId === educationLevelId),
    [educationLevelId]
  );

  const programs = useMemo(
    () => CONTEXT_DATA.programs.filter((p) => p.majorId === majorId),
    [majorId]
  );

  const standardSets = useMemo(
    () => CONTEXT_DATA.standardSets.filter((s) => s.programIds.includes(programId)),
    [programId]
  );

  const handleCascade = (updater) => (e) => {
    updater(e.target.value);
    setSelectedEvidenceId(null);
    bumpDataVersion();
  };

  return (
    <nav
      aria-label="Bộ lọc ngữ cảnh kiểm định"
      className="flex items-center gap-1.5 overflow-x-auto py-1"
    >
      <select
        aria-label="Cấp đào tạo"
        title="Cấp đào tạo"
        value={educationLevelId}
        onChange={handleCascade(setEducationLevel)}
        className={selectClass}
      >
        {CONTEXT_DATA.educationLevels.map((lvl) => (
          <option key={lvl.id} value={lvl.id}>
            {lvl.name}
          </option>
        ))}
      </select>

      <span className="text-[var(--qems-text-faint)] text-xs select-none" aria-hidden="true">
        /
      </span>

      <select
        aria-label="Ngành đào tạo"
        title="Ngành đào tạo"
        value={majorId}
        onChange={handleCascade(setMajor)}
        className={selectClass}
      >
        {majors.map((maj) => (
          <option key={maj.id} value={maj.id}>
            {maj.name}
          </option>
        ))}
      </select>

      <span className="text-[var(--qems-text-faint)] text-xs select-none" aria-hidden="true">
        /
      </span>

      <select
        aria-label="Chương trình đào tạo"
        title="Chương trình đào tạo"
        value={programId}
        onChange={handleCascade(setProgram)}
        className={selectClass}
      >
        {programs.map((prg) => (
          <option key={prg.id} value={prg.id}>
            {prg.name}
          </option>
        ))}
      </select>

      <span className="text-[var(--qems-text-faint)] text-xs select-none" aria-hidden="true">
        /
      </span>

      <select
        aria-label="Bộ tiêu chuẩn"
        title="Bộ tiêu chuẩn"
        value={standardSetId}
        onChange={handleCascade(setStandardSet)}
        className={`${selectClass} max-w-[215px]`}
      >
        {standardSets.map((set) => (
          <option key={set.id} value={set.id}>
            {set.name}
          </option>
        ))}
      </select>
    </nav>
  );
}

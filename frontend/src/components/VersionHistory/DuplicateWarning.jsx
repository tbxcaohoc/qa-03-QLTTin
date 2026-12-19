import React from "react";

/**
 * Tầng V — Cảnh báo trùng SHA-256 không chặn người dùng và liên kết sang minh chứng đã có.
 */
export default function DuplicateWarning({ duplicates = [], onNavigateEvidence }) {
  if (!Array.isArray(duplicates) || duplicates.length === 0) {
    return null;
  }

  return (
    <div
      role="alert"
      className="px-3.5 py-2.5 text-xs bg-amber-50 border border-amber-300 rounded text-amber-950 space-y-1.5"
    >
      <div className="font-semibold flex items-center gap-1.5">
        <span aria-hidden="true">⚠</span>
        <span>Cảnh báo trùng lặp tập tin minh chứng ({duplicates.length})</span>
      </div>
      <ul className="space-y-1 pl-4 list-disc">
        {duplicates.map((dup) => {
          const pct = Math.round(Number(dup.similarity_score || 1) * 100);
          const href = `#/evidences/${dup.matched_evidence_id}/versions/${dup.matched_version_id}`;
          return (
            <li key={dup.id || `${dup.matched_version_id}-${dup.reason}`}>
              <span>
                Trùng nội dung ({dup.reason || "SAME_SHA256"} · {pct}%) với{" "}
              </span>
              {typeof onNavigateEvidence === "function" ? (
                <button
                  type="button"
                  onClick={() => onNavigateEvidence(dup)}
                  className="font-mono font-semibold text-amber-900 underline hover:text-amber-700"
                >
                  {dup.matched_evidence_code} (v{dup.matched_version_no})
                </button>
              ) : (
                <a
                  href={href}
                  className="font-mono font-semibold text-amber-900 underline hover:text-amber-700"
                >
                  {dup.matched_evidence_code} (v{dup.matched_version_no})
                </a>
              )}
              <span className="text-amber-800"> — chỉ cảnh báo, hệ thống không tự xóa/gộp.</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

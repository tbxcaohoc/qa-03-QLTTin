import React from "react";
import { STATUS_META } from "../../mock/evidenceData";

export default function StatusBadge({ status }) {
  const meta = STATUS_META[status] || STATUS_META.DRAFT;
  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 text-xs font-medium rounded-full border whitespace-nowrap ${meta.badgeClass}`}
    >
      {meta.label}
    </span>
  );
}

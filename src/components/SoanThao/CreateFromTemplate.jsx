import React from "react";
import SoanThaoWizard from "./nd30/SoanThaoWizard";

export default function CreateFromTemplate({
  evidence,
  onCreated,
  onDownload,
  onPreview,
  onOpenEditor,
  onSubmitForApproval,
  onPickTreeVersion = undefined,
}) {
  return (
    <SoanThaoWizard
      evidence={evidence}
      onCreated={onCreated}
      onDownload={onDownload}
      onPreview={onPreview}
      onOpenEditor={onOpenEditor}
      onSubmitForApproval={onSubmitForApproval}
      onPickTreeVersion={onPickTreeVersion}
    />
  );
}

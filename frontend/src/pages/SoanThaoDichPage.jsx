import React, { useCallback, useEffect, useState } from "react";
import OnlyOfficeEditor from "../components/EvidenceEditor/OnlyOfficeEditor";
import EvidenceTree from "../components/EvidenceTree/EvidenceTree";
import VersionTable from "../components/VersionHistory/VersionTable";

const TABS = [
  { key: "generate", label: "Tạo từ mẫu" },
  { key: "edit", label: "Biên tập" },
  { key: "history", label: "Lịch sử phiên bản" },
];

/**
 * Tầng V — Màn hình "Soạn thảo" QEMS gồm 3 tab:
 * 1. Tạo từ mẫu (chọn requirement, điền context, sinh DOCX+PDF, link tải)
 * 2. Biên tập (nhúng OnlyOffice cho version đang chọn + nút "Lưu phiên bản mới")
 * 3. Lịch sử phiên bản (bảng version_no, language_code, created_at, status, Xem/Tải)
 */
export default function SoanThaoDichPage({
  standardSetVersionId = "",
  programId = "",
  programName = "",
  requirements = [],
  apiBaseUrl = "",
  authToken = "",
}) {
  const [activeTab, setActiveTab] = useState("generate");
  const [selectedEvidence, setSelectedEvidence] = useState(null);
  const [selectedVersionId, setSelectedVersionId] = useState("");
  const [refreshKey, setRefreshKey] = useState(0);

  // State tab "Tạo từ mẫu"
  const [requirementId, setRequirementId] = useState(requirements[0]?.id || "");
  const [contextForm, setContextForm] = useState({
    evidence_code: "",
    title: "",
    program_name: programName || "",
    criterion_code: "",
    issued_date: new Date().toISOString().slice(0, 10),
    assignee_name: "",
  });
  const [generating, setGenerating] = useState(false);
  const [generateError, setGenerateError] = useState(null);
  const [generatedResult, setGeneratedResult] = useState(null);

  // State tab "Biên tập"
  const [savingVersionMsg, setSavingVersionMsg] = useState(null);
  const [editorKey, setEditorKey] = useState(0);

  const buildHeaders = useCallback(
    (json = false) => {
      const headers = { Accept: "application/json" };
      if (json) headers["Content-Type"] = "application/json";
      if (authToken) headers.Authorization = `Bearer ${authToken}`;
      return headers;
    },
    [authToken]
  );

  useEffect(() => {
    if (!requirementId && requirements.length > 0) {
      setRequirementId(requirements[0].id);
    }
  }, [requirementId, requirements]);

  const handleSelectEvidence = (ev) => {
    setSelectedEvidence(ev);
    setSelectedVersionId(ev.latest_version_id || ev.current_version_id || "");
    if (ev.requirement_id) setRequirementId(ev.requirement_id);
    setContextForm((prev) => ({
      ...prev,
      evidence_code: ev.code || prev.evidence_code,
      title: ev.title || prev.title,
      assignee_name: ev.assignee_name || prev.assignee_name,
    }));
  };

  const handleGenerate = async (e) => {
    e.preventDefault();
    if (!requirementId.trim()) {
      setGenerateError("Vui lòng chọn hoặc nhập mã yêu cầu minh chứng (requirement_id).");
      return;
    }
    setGenerating(true);
    setGenerateError(null);
    setGeneratedResult(null);

    try {
      const resp = await fetch(`${apiBaseUrl}/generate/`, {
        method: "POST",
        credentials: "include",
        headers: buildHeaders(true),
        body: JSON.stringify({
          requirement_id: requirementId.trim(),
          context: {
            ...contextForm,
            ...(programId ? { program_id: programId } : {}),
          },
        }),
      });
      const body = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        throw new Error(body.detail || `Sinh minh chứng thất bại (HTTP ${resp.status}).`);
      }
      setGeneratedResult(body);
      setSelectedEvidence({
        id: body.evidence_id,
        code: body.evidence_code,
        title: contextForm.title || body.evidence_code,
        latest_version_id: body.version_id,
      });
      setSelectedVersionId(body.version_id);
      setRefreshKey((k) => k + 1);
    } catch (err) {
      setGenerateError(err.message || "Không thể sinh tập tin DOCX/PDF từ mẫu.");
    } finally {
      setGenerating(false);
    }
  };

  const handleSaveNewVersion = async () => {
    if (!selectedEvidence?.id) return;
    setSavingVersionMsg("Đang đồng bộ và kiểm tra phiên bản mới từ callback OnlyOffice...");
    try {
      const resp = await fetch(
        `${apiBaseUrl}/api/evidences/${selectedEvidence.id}/versions/`,
        {
          method: "GET",
          credentials: "include",
          headers: buildHeaders(),
        }
      );
      const versions = await resp.json().catch(() => []);
      if (!resp.ok) {
        throw new Error(versions?.detail || `Không thể tải danh sách phiên bản (HTTP ${resp.status}).`);
      }
      if (Array.isArray(versions) && versions.length > 0) {
        const newest = versions[0];
        setSelectedVersionId(newest.id);
        setRefreshKey((k) => k + 1);
        setSavingVersionMsg(
          `Đã cập nhật phiên bản mới nhất: v${newest.version_no} (${newest.status_label || newest.status}).`
        );
      } else {
        setSavingVersionMsg("Chưa ghi nhận phiên bản mới từ callback OnlyOffice.");
      }
    } catch (err) {
      setSavingVersionMsg(err.message || "Lỗi đồng bộ phiên bản mới.");
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
      <aside className="lg:col-span-4">
        <EvidenceTree
          standardSetVersionId={standardSetVersionId}
          programId={programId}
          selectedEvidenceId={selectedEvidence?.id || null}
          apiBaseUrl={apiBaseUrl}
          authToken={authToken}
          refreshKey={refreshKey}
          onSelectEvidence={handleSelectEvidence}
        />
      </aside>

      <section className="lg:col-span-8 flex flex-col gap-3">
        <div className="border border-slate-200 rounded bg-white overflow-hidden">
          <div className="px-4 pt-3 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1" role="tablist">
              {TABS.map((tab) => {
                const active = activeTab === tab.key;
                return (
                  <button
                    key={tab.key}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setActiveTab(tab.key)}
                    className={`px-3.5 py-2 text-xs font-semibold border-b-2 transition-colors ${
                      active
                        ? "border-sky-600 text-sky-700 bg-white rounded-t"
                        : "border-transparent text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>
            {selectedEvidence && (
              <div className="pb-2 text-xs text-slate-600">
                Đang chọn:{" "}
                <span className="font-mono font-semibold text-slate-900">
                  {selectedEvidence.code}
                </span>
              </div>
            )}
          </div>

          <div className="p-4">
            {activeTab === "generate" && (
              <form onSubmit={handleGenerate} className="space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div className="md:col-span-2">
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Yêu cầu minh chứng (requirement_id)
                    </label>
                    {requirements.length > 0 ? (
                      <select
                        value={requirementId}
                        onChange={(e) => setRequirementId(e.target.value)}
                        className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded bg-white"
                      >
                        <option value="">-- Chọn yêu cầu minh chứng --</option>
                        {requirements.map((req) => (
                          <option key={req.id} value={req.id}>
                            {req.code} — {req.title}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <input
                        type="text"
                        value={requirementId}
                        onChange={(e) => setRequirementId(e.target.value)}
                        placeholder="Nhập UUID của evidence_requirement..."
                        className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded"
                      />
                    )}
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Mã MC (evidence_code)
                    </label>
                    <input
                      type="text"
                      value={contextForm.evidence_code}
                      onChange={(e) =>
                        setContextForm((p) => ({ ...p, evidence_code: e.target.value }))
                      }
                      placeholder="H1.01.01.01"
                      className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded font-mono"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Mã tiêu chí (criterion_code)
                    </label>
                    <input
                      type="text"
                      value={contextForm.criterion_code}
                      onChange={(e) =>
                        setContextForm((p) => ({ ...p, criterion_code: e.target.value }))
                      }
                      placeholder="1.1"
                      className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded font-mono"
                    />
                  </div>

                  <div className="md:col-span-2">
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Tên minh chứng (title)
                    </label>
                    <input
                      type="text"
                      value={contextForm.title}
                      onChange={(e) =>
                        setContextForm((p) => ({ ...p, title: e.target.value }))
                      }
                      placeholder="Quyết định ban hành mục tiêu và chuẩn đầu ra CTĐT"
                      className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Chương trình đào tạo (program_name)
                    </label>
                    <input
                      type="text"
                      value={contextForm.program_name}
                      onChange={(e) =>
                        setContextForm((p) => ({ ...p, program_name: e.target.value }))
                      }
                      className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Ngày ban hành (issued_date)
                    </label>
                    <input
                      type="date"
                      value={contextForm.issued_date}
                      onChange={(e) =>
                        setContextForm((p) => ({ ...p, issued_date: e.target.value }))
                      }
                      className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded"
                    />
                  </div>

                  <div className="md:col-span-2">
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Người phụ trách (assignee_name)
                    </label>
                    <input
                      type="text"
                      value={contextForm.assignee_name}
                      onChange={(e) =>
                        setContextForm((p) => ({ ...p, assignee_name: e.target.value }))
                      }
                      placeholder="Nguyễn Minh Anh"
                      className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded"
                    />
                  </div>
                </div>

                {generateError && (
                  <div className="p-2.5 text-xs text-red-700 bg-red-50 border border-red-200 rounded">
                    {generateError}
                  </div>
                )}

                <div className="flex items-center gap-2">
                  <button
                    type="submit"
                    disabled={generating}
                    className="px-4 py-2 text-xs font-semibold text-white bg-sky-600 rounded hover:bg-sky-700 disabled:opacity-50"
                  >
                    {generating ? "Đang tạo DOCX + PDF..." : "Tạo DOCX + PDF từ mẫu"}
                  </button>
                </div>

                {generatedResult && (
                  <div className="p-3 bg-sky-50/70 border border-sky-200 rounded space-y-2 text-xs">
                    <div className="font-semibold text-sky-900">
                      Đã tạo thành công {generatedResult.evidence_code} — phiên bản v
                      {generatedResult.version_no} (Đang soạn)
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {generatedResult.docx_download_url && (
                        <a
                          href={generatedResult.docx_download_url}
                          download
                          className="px-3 py-1 font-medium text-sky-800 bg-white border border-sky-300 rounded hover:bg-sky-50"
                        >
                          Tải DOCX
                        </a>
                      )}
                      {generatedResult.pdf_download_url && (
                        <a
                          href={generatedResult.pdf_download_url}
                          download
                          className="px-3 py-1 font-medium text-emerald-800 bg-white border border-emerald-300 rounded hover:bg-emerald-50"
                        >
                          Tải PDF
                        </a>
                      )}
                      <button
                        type="button"
                        onClick={() => setActiveTab("edit")}
                        className="px-3 py-1 font-medium text-slate-700 bg-white border border-slate-300 rounded hover:bg-slate-50"
                      >
                        Mở biên tập OnlyOffice
                      </button>
                    </div>
                  </div>
                )}
              </form>
            )}

            {activeTab === "edit" && (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs text-slate-600">
                    {selectedVersionId
                      ? `Đang mở trình biên tập OnlyOffice cho phiên bản ${selectedVersionId.slice(0, 8)}…`
                      : "Chọn một minh chứng từ cây bên trái hoặc tạo mới ở tab Tạo từ mẫu để biên tập."}
                  </div>
                  <button
                    type="button"
                    disabled={!selectedEvidence?.id}
                    onClick={handleSaveNewVersion}
                    className="px-3.5 py-1.5 text-xs font-semibold text-white bg-sky-600 rounded hover:bg-sky-700 disabled:opacity-40"
                  >
                    Lưu phiên bản mới
                  </button>
                </div>

                {savingVersionMsg && (
                  <div className="p-2.5 text-xs text-sky-800 bg-sky-50 border border-sky-200 rounded">
                    {savingVersionMsg}
                  </div>
                )}

                {selectedVersionId ? (
                  <OnlyOfficeEditor
                    key={`${selectedVersionId}-${editorKey}`}
                    versionId={selectedVersionId}
                    apiBaseUrl={apiBaseUrl}
                    authToken={authToken}
                    onSavedToRepo={(newVer) => {
                      setSelectedVersionId(newVer.id);
                      setEditorKey((k) => k + 1);
                      setRefreshKey((k) => k + 1);
                      setSavingVersionMsg(
                        `Đã lưu phiên bản mới v${newVer.version_no} vào kho minh chứng.`
                      );
                    }}
                  />
                ) : (
                  <div className="p-8 text-center text-sm text-slate-500 border border-dashed border-slate-300 rounded">
                    Chưa có phiên bản minh chứng nào được chọn để biên tập.
                  </div>
                )}
              </div>
            )}

            {activeTab === "history" && (
              <VersionTable
                evidenceId={selectedEvidence?.id || ""}
                apiBaseUrl={apiBaseUrl}
                authToken={authToken}
                refreshKey={refreshKey}
                onRestored={() => setRefreshKey((k) => k + 1)}
              />
            )}
          </div>
        </div>
      </section>
    </div>
  );
}

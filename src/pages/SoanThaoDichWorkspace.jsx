import React, { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Edit3,
  Eye,
  FileCode2,
  FilePlus2,
  History,
  Lock,
  RefreshCw,
  RotateCcw,
  Save,
  Send,
  Upload,
  XCircle,
} from "lucide-react";
import {
  abortEditSession,
  evaluateSubmitGateForVersion,
  fetchEvidenceById,
  fetchNd30RulesConfig,
  fetchTemplates,
  generateFromTemplate,
  openEditSession,
  recheckVersionFormat,
  replaceEvidence,
  restoreVersion,
  saveEditorVersion,
  submitForApproval,
  uploadExternalFile,
} from "../api/evidenceService";
import PreviewDrawer, { triggerBlobDownload } from "../components/common/PreviewDrawer";
import { buildExportBlob } from "../utils/documentExport";
import { EmptyState, ErrorState, SkeletonRows } from "../components/common/ListStates";
import StatusBadge from "../components/common/StatusBadge";
import FormatReportDrawer from "../components/SoanThao/FormatReportDrawer";
import FormatScoreBadge from "../components/SoanThao/FormatScoreBadge";
import { CONTEXT_DATA } from "../mock/context";
import { useAuthStore } from "../store/useAuthStore";
import { useContextStore } from "../store/useContextStore";
import { useQemsStore } from "../store/useQemsStore";
import { useSelectionStore } from "../store/useSelectionStore";

const SOURCE_LABELS = {
  TEMPLATE: "Từ mẫu",
  EDITOR: "OnlyOffice",
  UPLOAD: "Tải lên ngoài",
  RESTORE: "Khôi phục",
};

function formatDateTime(iso) {
  if (!iso) return "—";
  try {
    return new Intl.DateTimeFormat("vi-VN", {
      timeZone: "Asia/Ho_Chi_Minh",
      dateStyle: "short",
      timeStyle: "short",
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export default function SoanThaoDichWorkspace() {
  const selectedEvidenceId = useSelectionStore((s) => s.selectedEvidenceId);
  const programId = useContextStore((s) => s.programId);
  const currentRole = useAuthStore((s) => s.currentRole);
  const can = useAuthStore((s) => s.can);
  const dataVersion = useQemsStore((s) => s.dataVersion);
  const bumpDataVersion = useQemsStore((s) => s.bumpDataVersion);
  const addToast = useQemsStore((s) => s.addToast);
  const openConfirm = useQemsStore((s) => s.openConfirm);

  const canGenerate = can("generate");
  const canEdit = can("edit");
  const canUpload = can("upload");
  const canRestore = can("restore");
  const canSubmitPerm = can("submit");
  const canReplace = can("replace");

  const [activeTab, setActiveTab] = useState("template");
  const [evidence, setEvidence] = useState(null);
  const [templates, setTemplates] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // Tab 1: Tạo từ mẫu
  const [selectedTemplateId, setSelectedTemplateId] = useState("tpl-01");
  const [tplContext, setTplContext] = useState({
    evidenceCode: "",
    title: "",
    programName: "",
    criterionCode: "",
    issuedDate: new Date().toISOString().slice(0, 10),
    assigneeName: "",
  });
  const [generating, setGenerating] = useState(false);
  const [lastGeneratedVersion, setLastGeneratedVersion] = useState(null);

  // Tab 2: Biên tập OnlyOffice
  const [editorBaseVersionId, setEditorBaseVersionId] = useState("");
  const [activeSession, setActiveSession] = useState(null);
  const [editorText, setEditorText] = useState("");
  const [editorNote, setEditorNote] = useState("");
  const [editorBusy, setEditorBusy] = useState(false);

  // Tab 3: Tải lên ngoài
  const [uploadFileObj, setUploadFileObj] = useState(null);
  const [uploadLang, setUploadLang] = useState("vi");
  const [uploadNote, setUploadNote] = useState("");
  const [uploading, setUploading] = useState(false);

  // Preview & report drawers
  const [previewVersion, setPreviewVersion] = useState(null);
  const [reportVersion, setReportVersion] = useState(null);
  const [recheckingId, setRecheckingId] = useState(null);
  const [activeRuleSetVersion, setActiveRuleSetVersion] = useState("ND30-2020.1");
  const [submitGateCfg, setSubmitGateCfg] = useState({
    mode: "warn",
    min_score: 75,
    min_reason_length: 10,
  });

  useEffect(() => {
    const controller = new AbortController();
    fetchNd30RulesConfig({ signal: controller.signal })
      .then((cfg) => {
        if (cfg?.layout?.submit_gate) setSubmitGateCfg(cfg.layout.submit_gate);
        if (cfg?.rule_set_version) setActiveRuleSetVersion(cfg.rule_set_version);
      })
      .catch(() => {});
    return () => controller.abort();
  }, []);

  const currentProgramName = useMemo(() => {
    const found = CONTEXT_DATA.programs.find((p) => p.id === programId);
    return found?.name || "CNTT Ứng dụng";
  }, [programId]);

  const loadData = async () => {
    if (!selectedEvidenceId) {
      setEvidence(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError("");
    try {
      const [ev, tpls] = await Promise.all([
        fetchEvidenceById(selectedEvidenceId),
        fetchTemplates(),
      ]);
      setEvidence(ev);
      setTemplates(tpls);
      if (tpls.length > 0 && !selectedTemplateId) {
        setSelectedTemplateId(tpls[0].id);
      }
      if (ev) {
        setTplContext({
          evidenceCode: ev.code,
          title: ev.title,
          programName: currentProgramName,
          criterionCode: ev.criterionCode,
          issuedDate: new Date().toISOString().slice(0, 10),
          assigneeName: ev.assigneeName,
        });
        const latestVi =
          ev.versions.find((v) => v.languageCode === "vi") || ev.versions[0];
        setEditorBaseVersionId(latestVi?.id || "");
        setEditorText(latestVi?.contentPreview || "");
      }
    } catch (err) {
      setError(err?.message || "Không thể tải thông tin minh chứng.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setActiveSession(null);
    setLastGeneratedVersion(null);
    loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedEvidenceId, dataVersion, currentProgramName]);

  const handleDownloadVersion = async (version, format = "docx") => {
    if (!evidence || !version) return;
    const ext = format === "pdf" ? "pdf" : "docx";
    const fileName = `${evidence.code}_v${version.versionNo}.${ext}`;
    try {
      const blob = await buildExportBlob({
        format: ext,
        draft: version.nd30Draft || null,
        contentText: version.contentPreview,
        title: evidence.title,
        evidenceCode: evidence.code,
        versionNo: version.versionNo,
        languageCode: version.languageCode || "vi",
        sha256: version.sha256,
      });
      triggerBlobDownload(fileName, blob);
      addToast({
        type: "success",
        title: "Đã tải tập tin xuống",
        message: `Tệp ${fileName} đã sẵn sàng trên thiết bị của bạn.`,
      });
    } catch (err) {
      addToast({
        type: "error",
        title: "Tải tệp thất bại",
        message: err?.message || "Không thể tạo tập tin.",
      });
    }
  };

  const handleGenerate = async (e) => {
    e.preventDefault();
    if (!evidence) return;
    setGenerating(true);
    try {
      const { version } = await generateFromTemplate({
        evidenceId: evidence.id,
        templateId: selectedTemplateId,
        context: tplContext,
        actorName: currentRole.userName,
      });
      setLastGeneratedVersion(version);
      bumpDataVersion();
      addToast({
        type: "success",
        title: "Tạo DOCX + PDF thành công",
        message: `Đã sinh phiên bản v${version.versionNo} cho mã ${evidence.code}.`,
      });
    } catch (err) {
      addToast({
        type: "error",
        title: "Không thể tạo từ mẫu",
        message: err?.message || "Đã xảy ra lỗi khi render tài liệu.",
      });
    } finally {
      setGenerating(false);
    }
  };

  const handleOpenEditorSession = async () => {
    if (!evidence || !editorBaseVersionId) return;
    setEditorBusy(true);
    try {
      const targetVer = evidence.versions.find((v) => v.id === editorBaseVersionId);
      if (targetVer && targetVer.languageCode !== "vi") {
        throw new Error("Chỉ hỗ trợ biên tập OnlyOffice cho phiên bản tiếng Việt (vi).");
      }
      const sess = await openEditSession({
        evidenceId: evidence.id,
        versionId: editorBaseVersionId,
        actorName: currentRole.userName,
      });
      setActiveSession(sess);
      setEditorText(targetVer?.contentPreview || "");
      addToast({
        type: "info",
        title: "Đã mở phiên biên tập OnlyOffice",
        message: `Khóa biên tập đang thuộc về ${currentRole.userName}.`,
      });
    } catch (err) {
      addToast({
        type: "error",
        title: "Không thể mở phiên biên tập",
        message: err?.message || "Phiên bản hiện đang được người khác chỉnh sửa.",
      });
    } finally {
      setEditorBusy(false);
    }
  };

  const handleSaveEditorVersion = async () => {
    if (!evidence || !activeSession) return;
    setEditorBusy(true);
    try {
      const { version } = await saveEditorVersion({
        evidenceId: evidence.id,
        baseVersionId: activeSession.versionId,
        contentText: editorText,
        changeNote: editorNote,
        actorName: currentRole.userName,
      });
      setActiveSession(null);
      setEditorNote("");
      bumpDataVersion();
      addToast({
        type: "success",
        title: "Đã lưu phiên bản mới",
        message: `Tạo mới phiên bản v${version.versionNo} (không ghi đè bản cũ).`,
      });
    } catch (err) {
      addToast({
        type: "error",
        title: "Lưu phiên bản thất bại",
        message: err?.message || "Vui lòng thử lại.",
      });
    } finally {
      setEditorBusy(false);
    }
  };

  const handleAbortEditorSession = () => {
    if (!evidence || !activeSession) return;
    openConfirm({
      title: "Hủy phiên biên tập hiện tại?",
      description:
        "Các nội dung chưa lưu sẽ không tạo phiên bản mới và khóa phiên biên tập sẽ được giải phóng ngay lập tức.",
      confirmLabel: "Hủy phiên biên tập",
      tone: "danger",
      onConfirm: async () => {
        await abortEditSession({
          evidenceCode: evidence.code,
          versionId: activeSession.versionId,
          actorName: currentRole.userName,
        });
        setActiveSession(null);
        addToast({
          type: "info",
          title: "Đã hủy phiên biên tập",
          message: "Trạng thái phiên chuyển sang ABORTED và đã ghi nhật ký.",
        });
      },
    });
  };

  const handleUploadSubmit = async (e) => {
    e.preventDefault();
    if (!evidence || !uploadFileObj) {
      addToast({
        type: "error",
        title: "Chưa chọn tập tin",
        message: "Vui lòng chọn tập tin .docx hoặc .pdf trước khi tải lên.",
      });
      return;
    }
    setUploading(true);
    try {
      const { version } = await uploadExternalFile({
        evidenceId: evidence.id,
        fileName: uploadFileObj.name,
        fileSize: uploadFileObj.size,
        languageCode: uploadLang,
        changeNote: uploadNote,
        actorName: currentRole.userName,
      });
      setUploadFileObj(null);
      setUploadNote("");
      bumpDataVersion();
      setActiveTab("history");
      addToast({
        type: "success",
        title: "Tải lên tập tin thành công",
        message: `Đã lưu phiên bản v${version.versionNo} (${version.languageCode.toUpperCase()}) mà không thay đổi bản hiện hành.`,
      });
    } catch (err) {
      addToast({
        type: "error",
        title: "Tập tin bị từ chối",
        message: err?.message || "Định dạng tập tin không hợp lệ.",
      });
    } finally {
      setUploading(false);
    }
  };

  const handleRestoreVersion = async (ver) => {
    if (!evidence) return;
    try {
      const { version } = await restoreVersion({
        evidenceId: evidence.id,
        sourceVersionId: ver.id,
        actorName: currentRole.userName,
      });
      bumpDataVersion();
      addToast({
        type: "success",
        title: "Đã khôi phục phiên bản",
        message: `Tạo bản mới v${version.versionNo} (Đang soạn) sao chép từ v${ver.versionNo}.`,
      });
    } catch (err) {
      addToast({
        type: "error",
        title: "Khôi phục thất bại",
        message: err?.message || "Không thể khôi phục phiên bản.",
      });
    }
  };

  const handleReplaceWithVersion = (ver) => {
    if (!evidence) return;
    openConfirm({
      title: `Thay thế hồ sơ hiện hành bằng v${ver.versionNo}?`,
      description: `Phiên bản v${ver.versionNo} (${ver.fileName}) sẽ trở thành bản Đã duyệt hiện hành của mã ${evidence.code}. Phiên bản cũ sẽ chuyển sang trạng thái Đã thay thế và vẫn được lưu trữ.`,
      confirmLabel: "Xác nhận thay thế",
      tone: "danger",
      requireReason: true,
      reasonLabel: "Lý do thay thế hồ sơ",
      reasonPlaceholder: "Ví dụ: Bổ sung chữ ký xác nhận và cập nhật số liệu mới nhất...",
      onConfirm: async (reason) => {
        await replaceEvidence({
          evidenceId: evidence.id,
          newVersionId: ver.id,
          reason,
          actorName: currentRole.userName,
        });
        bumpDataVersion();
        addToast({
          type: "success",
          title: "Đã thay thế hồ sơ hiện hành",
          message: `Phiên bản v${ver.versionNo} hiện là hồ sơ chính thức của ${evidence.code}.`,
        });
      },
    });
  };

  const executeSubmit = async (version, comment = "") => {
    try {
      await submitForApproval({
        evidenceId: evidence.id,
        versionId: version.id,
        comment: comment || undefined,
        actorName: currentRole.userName,
      });
      bumpDataVersion();
      addToast({
        type: "success",
        title: "Đã gửi phê duyệt",
        message: `Hồ sơ ${evidence.code} (v${version.versionNo}) đã chuyển sang Chờ duyệt.`,
      });
    } catch (err) {
      addToast({
        type: "error",
        title: "Không thể gửi duyệt",
        message: err?.message || "Vui lòng kiểm tra trạng thái phiên bản.",
      });
    }
  };

  const handleSubmitForApproval = async () => {
    const targetVer = evidence?.versions?.[0];
    if (!evidence || !targetVer) return;
    const gate = evaluateSubmitGateForVersion(targetVer, submitGateCfg);
    if (gate.blocked) {
      addToast({
        type: "error",
        title: "Bị chặn gửi duyệt theo quy tắc NĐ 30",
        message: `Phiên bản v${targetVer.versionNo} còn ${gate.errorCount} lỗi mức 'error'.`,
      });
      return;
    }
    if (gate.triggered) {
      const minLen = gate.minReasonLength || 10;
      openConfirm({
        title: `Cảnh báo thể thức trước khi gửi duyệt ${evidence.code}?`,
        description: `Phiên bản v${targetVer.versionNo} chưa đạt ngưỡng (${gate.score ?? "—"}/${gate.minScore}) hoặc còn ${gate.errorCount} lỗi 'error'. Nhập lý do (tối thiểu ${minLen} ký tự) để xác nhận gửi duyệt.`,
        confirmLabel: "Xác nhận gửi duyệt",
        tone: "danger",
        requireReason: true,
        minReasonLength: minLen,
        reasonLabel: `Lý do vẫn gửi duyệt (tối thiểu ${minLen} ký tự)`,
        onConfirm: async (reason) => {
          await executeSubmit(targetVer, reason);
        },
      });
      return;
    }
    await executeSubmit(targetVer);
  };

  const handleRecheckFormat = async (ver) => {
    if (!ver) return;
    setRecheckingId(ver.id);
    try {
      const res = await recheckVersionFormat({
        evidenceId: evidence.id,
        versionId: ver.id,
        actorName: currentRole.userName,
      });
      bumpDataVersion();
      addToast({
        type: "success",
        title: "Đã soát lại thể thức",
        message: `Đạt ${res.total_score}/100 (Loại ${res.grade}).`,
      });
    } catch (err) {
      addToast({
        type: "error",
        title: "Soát lại thất bại",
        message: err?.message || "Không thể soát lại thể thức.",
      });
    } finally {
      setRecheckingId(null);
    }
  };

  if (loading) {
    return <SkeletonRows rows={6} />;
  }

  if (error) {
    return <ErrorState message={error} onRetry={loadData} />;
  }

  if (!evidence) {
    return (
      <EmptyState
        title="Chưa chọn minh chứng"
        description="Vui lòng chọn một Mã minh chứng ở Cây minh chứng bên trái để bắt đầu soạn thảo, tải lên hoặc xem lịch sử phiên bản."
      />
    );
  }

  const latestVersion = evidence.versions[0];
  const canSubmit = canSubmitPerm && latestVersion && latestVersion.status === "DRAFT";

  const tabs = [
    { id: "template", label: "Tạo từ mẫu", icon: FilePlus2 },
    { id: "editor", label: "Biên tập OnlyOffice", icon: Edit3 },
    { id: "upload", label: "Tải lên ngoài", icon: Upload },
    {
      id: "history",
      label: `Lịch sử phiên bản (${evidence.versions.length})`,
      icon: History,
    },
  ];

  return (
    <div className="space-y-4">
      {/* Thẻ tóm tắt minh chứng đang chọn */}
      <div className="rounded-xl border border-[#E5E9F0] bg-[#F5F7FA]/70 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="font-mono text-sm font-bold text-[#2563EB] bg-[#EAF1FF] px-2 py-0.5 rounded">
              {evidence.code}
            </span>
            <StatusBadge status={evidence.status} />
            {latestVersion && <FormatScoreBadge version={latestVersion} />}
            <span className="text-xs text-[#6B7280]">
              Tiêu chí <strong className="text-[#1F2937]">{evidence.criterionCode}</strong> ·{" "}
              {evidence.requirementCode}
            </span>
          </div>
          <h2 className="text-[15px] font-semibold text-[#1F2937] leading-snug">
            {evidence.title}
          </h2>
          <p className="text-xs text-[#6B7280]">
            Phụ trách: <span className="font-medium text-[#1F2937]">{evidence.assigneeName}</span>{" "}
            · Đơn vị: {evidence.orgUnitName} · Cập nhật:{" "}
            <span className="tabular-nums">{formatDateTime(evidence.updatedAt)}</span>
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {latestVersion && (
            <button
              type="button"
              onClick={() => setPreviewVersion(latestVersion)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#1F2937] bg-white border border-[#E5E9F0] rounded-lg hover:bg-[#F5F7FA] transition-colors"
            >
              <Eye className="w-3.5 h-3.5" />
              Xem bản mới nhất
            </button>
          )}
          {canSubmit && (
            <button
              type="button"
              onClick={handleSubmitForApproval}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#2563EB] rounded-lg hover:bg-[#1D4ED8] transition-colors"
            >
              <Send className="w-3.5 h-3.5" />
              Gửi phê duyệt
            </button>
          )}
        </div>
      </div>

      {/* Cảnh báo lý do bị trả lại */}
      {evidence.status === "REJECTED" && evidence.rejectReason && (
        <div className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 flex items-start gap-2.5 text-xs text-[#991B1B]">
          <AlertTriangle className="w-4 h-4 text-[#DC2626] shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold">Hồ sơ bị trả lại — Cần chỉnh sửa trước khi gửi duyệt lại:</p>
            <p className="mt-0.5 text-[#7F1D1D]">{evidence.rejectReason}</p>
          </div>
        </div>
      )}

      {/* Thanh tab nghiệp vụ */}
      <div className="border-b border-[#E5E9F0] flex items-center gap-1 overflow-x-auto">
        {tabs.map((t) => {
          const Icon = t.icon;
          const isActive = activeTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-semibold border-b-2 whitespace-nowrap transition-colors ${
                isActive
                  ? "border-[#2563EB] text-[#2563EB]"
                  : "border-transparent text-[#6B7280] hover:text-[#1F2937]"
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {t.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: TẠO TỪ MẪU */}
      {activeTab === "template" && (
        <form onSubmit={handleGenerate} className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="md:col-span-2">
              <label className="block text-xs font-semibold text-[#1F2937] mb-1.5">
                Chọn biểu mẫu đã duyệt (APPROVED)
              </label>
              <select
                value={selectedTemplateId}
                onChange={(e) => setSelectedTemplateId(e.target.value)}
                className="w-full h-9 px-3 text-sm bg-white border border-[#E5E9F0] rounded-lg focus:outline-none focus:border-[#2563EB] focus:ring-2 focus:ring-[#2563EB]/15"
              >
                {templates.map((tpl) => (
                  <option key={tpl.id} value={tpl.id}>
                    [{tpl.code}] {tpl.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#374151] mb-1">
                Mã minh chứng <span className="font-mono text-[#6B7280]">{"{{ evidence_code }}"}</span>
              </label>
              <input
                type="text"
                value={tplContext.evidenceCode}
                onChange={(e) =>
                  setTplContext((prev) => ({ ...prev, evidenceCode: e.target.value }))
                }
                className="w-full h-9 px-3 font-mono text-sm border border-[#E5E9F0] rounded-lg focus:outline-none focus:border-[#2563EB]"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#374151] mb-1">
                Tiêu chí <span className="font-mono text-[#6B7280]">{"{{ criterion_code }}"}</span>
              </label>
              <input
                type="text"
                value={tplContext.criterionCode}
                onChange={(e) =>
                  setTplContext((prev) => ({ ...prev, criterionCode: e.target.value }))
                }
                className="w-full h-9 px-3 text-sm border border-[#E5E9F0] rounded-lg focus:outline-none focus:border-[#2563EB]"
                required
              />
            </div>

            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-[#374151] mb-1">
                Tên minh chứng <span className="font-mono text-[#6B7280]">{"{{ title }}"}</span>
              </label>
              <input
                type="text"
                value={tplContext.title}
                onChange={(e) =>
                  setTplContext((prev) => ({ ...prev, title: e.target.value }))
                }
                className="w-full h-9 px-3 text-sm border border-[#E5E9F0] rounded-lg focus:outline-none focus:border-[#2563EB]"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#374151] mb-1">
                Chương trình đào tạo <span className="font-mono text-[#6B7280]">{"{{ program_name }}"}</span>
              </label>
              <input
                type="text"
                value={tplContext.programName}
                onChange={(e) =>
                  setTplContext((prev) => ({ ...prev, programName: e.target.value }))
                }
                className="w-full h-9 px-3 text-sm border border-[#E5E9F0] rounded-lg focus:outline-none focus:border-[#2563EB]"
                required
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#374151] mb-1">
                  Ngày ban hành
                </label>
                <input
                  type="date"
                  value={tplContext.issuedDate}
                  onChange={(e) =>
                    setTplContext((prev) => ({ ...prev, issuedDate: e.target.value }))
                  }
                  className="w-full h-9 px-2.5 text-sm border border-[#E5E9F0] rounded-lg focus:outline-none focus:border-[#2563EB]"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#374151] mb-1">
                  Người phụ trách
                </label>
                <input
                  type="text"
                  value={tplContext.assigneeName}
                  onChange={(e) =>
                    setTplContext((prev) => ({ ...prev, assigneeName: e.target.value }))
                  }
                  className="w-full h-9 px-3 text-sm border border-[#E5E9F0] rounded-lg focus:outline-none focus:border-[#2563EB]"
                  required
                />
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between gap-3 pt-2">
            <p className="text-xs text-[#6B7280]">
              {canGenerate
                ? "Hệ thống sẽ render DOCX theo biểu mẫu và sinh sẵn bản PDF xem trước."
                : `Vai trò "${currentRole.label}" chỉ có quyền xem biểu mẫu, không thể sinh phiên bản mới.`}
            </p>
            {canGenerate && (
              <button
                type="submit"
                disabled={generating}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#2563EB] rounded-lg hover:bg-[#1D4ED8] disabled:opacity-50 transition-colors"
              >
                <FileCode2 className="w-4 h-4" />
                {generating ? "Đang sinh tài liệu..." : "Sinh DOCX & PDF (phiên bản mới)"}
              </button>
            )}
          </div>

          {lastGeneratedVersion && (
            <div className="rounded-lg border border-[#BBF7D0] bg-[#F0FDF4] p-3.5 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs text-[#15803D]">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>
                  Đã tạo phiên bản <strong className="font-mono">v{lastGeneratedVersion.versionNo}</strong>:{" "}
                  <span className="font-mono">{lastGeneratedVersion.fileName}</span>
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setPreviewVersion(lastGeneratedVersion)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#1F2937] bg-white border border-[#E5E9F0] rounded-md hover:bg-[#F5F7FA]"
                >
                  <Eye className="w-3.5 h-3.5" />
                  Xem trước
                </button>
                <button
                  type="button"
                  onClick={() => handleDownloadVersion(lastGeneratedVersion, "docx")}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#1F2937] bg-white border border-[#E5E9F0] rounded-md hover:bg-[#F5F7FA]"
                >
                  <Download className="w-3.5 h-3.5" />
                  Tải DOCX
                </button>
                <button
                  type="button"
                  onClick={() => handleDownloadVersion(lastGeneratedVersion, "pdf")}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-white bg-[#16A34A] rounded-md hover:bg-[#15803D]"
                >
                  <Download className="w-3.5 h-3.5" />
                  Tải PDF
                </button>
              </div>
            </div>
          )}
        </form>
      )}

      {/* TAB 2: BIÊN TẬP ONLYOFFICE */}
      {activeTab === "editor" && (
        <div className="space-y-4">
          {evidence.versions.length === 0 ? (
            <EmptyState
              title="Chưa có phiên bản để biên tập"
              description="Minh chứng này chưa có tập tin gốc. Hãy tạo từ biểu mẫu hoặc tải lên tập tin ngoài trước."
              actionLabel="Chuyển sang Tạo từ mẫu"
              onAction={() => setActiveTab("template")}
            />
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3 bg-[#F5F7FA] border border-[#E5E9F0] rounded-lg p-3">
                <div className="flex items-center gap-2.5 flex-wrap">
                  <label className="text-xs font-medium text-[#374151]">Phiên bản gốc:</label>
                  <select
                    value={editorBaseVersionId}
                    disabled={Boolean(activeSession)}
                    onChange={(e) => {
                      const nextId = e.target.value;
                      setEditorBaseVersionId(nextId);
                      const found = evidence.versions.find((v) => v.id === nextId);
                      setEditorText(found?.contentPreview || "");
                    }}
                    className="h-8 px-2.5 text-xs font-mono bg-white border border-[#E5E9F0] rounded-md disabled:opacity-60"
                  >
                    {evidence.versions.map((v) => (
                      <option key={v.id} value={v.id}>
                        v{v.versionNo} · {v.languageCode.toUpperCase()} — {v.fileName}
                      </option>
                    ))}
                  </select>

                  {activeSession && (
                    <span className="inline-flex items-center gap-1 text-xs font-medium text-[#15803D] bg-[#DCFCE7] px-2 py-0.5 rounded">
                      <Lock className="w-3 h-3" />
                      Đang giữ khóa phiên ({activeSession.editorName})
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  {!canEdit ? (
                    <span className="text-xs text-[#6B7280]">
                      Chế độ chỉ đọc ({currentRole.label})
                    </span>
                  ) : !activeSession ? (
                    <button
                      type="button"
                      disabled={editorBusy}
                      onClick={handleOpenEditorSession}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-[#2563EB] rounded-lg hover:bg-[#1D4ED8] disabled:opacity-50"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      {editorBusy ? "Đang kết nối..." : "Mở phiên biên tập"}
                    </button>
                  ) : (
                    <>
                      <button
                        type="button"
                        disabled={editorBusy}
                        onClick={handleAbortEditorSession}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#DC2626] bg-white border border-[#FECACA] rounded-lg hover:bg-[#FEF2F2]"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        Hủy phiên biên tập
                      </button>
                      <button
                        type="button"
                        disabled={editorBusy}
                        onClick={handleSaveEditorVersion}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-[#2563EB] rounded-lg hover:bg-[#1D4ED8] disabled:opacity-50"
                      >
                        <Save className="w-3.5 h-3.5" />
                        {editorBusy ? "Đang lưu..." : "Lưu phiên bản mới"}
                      </button>
                    </>
                  )}
                </div>
              </div>

              {/* Khung giả lập OnlyOffice Document Server */}
              <div className="rounded-xl border border-[#E5E9F0] overflow-hidden">
                <div className="px-4 py-2 bg-[#F5F7FA] border-b border-[#E5E9F0] flex items-center justify-between text-xs text-[#6B7280]">
                  <span className="font-medium text-[#1F2937]">
                    Trình soạn thảo OnlyOffice —{" "}
                    <span className="font-mono text-[#2563EB]">{evidence.code}</span>
                  </span>
                  <span className="font-mono text-[11px]">
                    Chế độ: {activeSession ? "BIÊN TẬP (OPENED)" : "CHỈ ĐỌC"}
                  </span>
                </div>
                <div className="p-4 bg-[#F5F7FA]/40">
                  <textarea
                    rows={10}
                    value={editorText}
                    readOnly={!activeSession}
                    onChange={(e) => setEditorText(e.target.value)}
                    placeholder="Nội dung tài liệu minh chứng..."
                    className={`w-full p-4 text-sm leading-relaxed rounded-lg border border-[#E5E9F0] focus:outline-none ${
                      activeSession
                        ? "bg-white text-[#1F2937] focus:border-[#2563EB] focus:ring-2 focus:ring-[#2563EB]/15"
                        : "bg-[#F5F7FA] text-[#4B5563] cursor-not-allowed"
                    }`}
                  />
                  {activeSession && (
                    <div className="mt-3">
                      <label className="block text-xs font-medium text-[#374151] mb-1">
                        Ghi chú thay đổi cho phiên bản mới
                      </label>
                      <input
                        type="text"
                        value={editorNote}
                        onChange={(e) => setEditorNote(e.target.value)}
                        placeholder="Ví dụ: Cập nhật bảng chuẩn đầu ra học kỳ II..."
                        className="w-full h-9 px-3 text-sm bg-white border border-[#E5E9F0] rounded-lg focus:outline-none focus:border-[#2563EB]"
                      />
                    </div>
                  )}
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {/* TAB 3: TẢI LÊN NGOÀI */}
      {activeTab === "upload" && (
        <form onSubmit={handleUploadSubmit} className="space-y-4">
          <div className="rounded-xl border-2 border-dashed border-[#CBD5E1] bg-[#F5F7FA]/60 p-6 text-center">
            <div className="w-11 h-11 rounded-xl bg-[#EAF1FF] text-[#2563EB] flex items-center justify-center mx-auto mb-2.5">
              <Upload className="w-5 h-5" />
            </div>
            <p className="text-sm font-semibold text-[#1F2937]">
              Chọn tập tin minh chứng từ máy tính (.docx hoặc .pdf)
            </p>
            <p className="text-xs text-[#6B7280] mt-1">
              Hệ thống tự động kiểm tra chữ ký định dạng và từ chối tập tin chứa macro (.docm).
            </p>

            <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
              <label className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#2563EB] rounded-lg hover:bg-[#1D4ED8] cursor-pointer transition-colors">
                <Upload className="w-3.5 h-3.5" />
                Chọn tệp từ máy
                <input
                  type="file"
                  accept=".docx,.pdf,.docm"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) {
                      setUploadFileObj({ name: file.name, size: file.size });
                    }
                  }}
                />
              </label>
              <button
                type="button"
                onClick={() =>
                  setUploadFileObj({
                    name: `${evidence.code}_ban_scan_ky_so.pdf`,
                    size: 384512,
                  })
                }
                className="px-3 py-2 text-xs font-medium text-[#1F2937] bg-white border border-[#E5E9F0] rounded-lg hover:bg-[#F5F7FA]"
              >
                Dùng tệp mẫu PDF
              </button>
              <button
                type="button"
                onClick={() =>
                  setUploadFileObj({
                    name: `${evidence.code}_macro_bi_chan.docm`,
                    size: 98400,
                  })
                }
                className="px-3 py-2 text-xs font-medium text-[#B45309] bg-[#FEF3C7] border border-[#FDE68A] rounded-lg hover:bg-[#FDE68A]/70"
              >
                Thử kiểm tra tệp .docm
              </button>
            </div>

            {uploadFileObj && (
              <div className="mt-4 inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-white border border-[#E5E9F0] text-xs text-[#1F2937]">
                <span className="font-mono font-medium">{uploadFileObj.name}</span>
                <span className="text-[#6B7280] tabular-nums">
                  ({(uploadFileObj.size / 1024).toFixed(1)} KB)
                </span>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#374151] mb-1">
                Ngôn ngữ tài liệu
              </label>
              <select
                value={uploadLang}
                onChange={(e) => setUploadLang(e.target.value)}
                className="w-full h-9 px-3 text-sm bg-white border border-[#E5E9F0] rounded-lg focus:outline-none focus:border-[#2563EB]"
              >
                <option value="vi">Tiếng Việt (vi)</option>
                <option value="en">Tiếng Anh (en)</option>
              </select>
            </div>
            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-[#374151] mb-1">
                Ghi chú phiên bản
              </label>
              <input
                type="text"
                value={uploadNote}
                onChange={(e) => setUploadNote(e.target.value)}
                placeholder="Mô tả nội dung cập nhật hoặc nguồn văn bản gốc..."
                className="w-full h-9 px-3 text-sm border border-[#E5E9F0] rounded-lg focus:outline-none focus:border-[#2563EB]"
              />
            </div>
          </div>

          <div className="flex items-center justify-between gap-3">
            {!canUpload ? (
              <span className="text-xs text-[#6B7280]">
                Vai trò &ldquo;{currentRole.label}&rdquo; không có quyền tải lên tập tin minh chứng.
              </span>
            ) : (
              <span />
            )}
            {canUpload && (
              <button
                type="submit"
                disabled={uploading || !uploadFileObj}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#2563EB] rounded-lg hover:bg-[#1D4ED8] disabled:opacity-50 transition-colors"
              >
                <Upload className="w-3.5 h-3.5" />
                {uploading ? "Đang tải lên..." : "Lưu thành phiên bản mới"}
              </button>
            )}
          </div>
        </form>
      )}

      {/* TAB 4: LỊCH SỬ PHIÊN BẢN */}
      {activeTab === "history" && (
        <div>
          {evidence.versions.length === 0 ? (
            <EmptyState
              title="Chưa có phiên bản hồ sơ nào"
              description="Hãy sinh tài liệu từ biểu mẫu hoặc tải lên tập tin ngoài để khởi tạo phiên bản đầu tiên."
              actionLabel="Tạo từ mẫu ngay"
              onAction={() => setActiveTab("template")}
            />
          ) : (
            <div className="overflow-x-auto border border-[#E5E9F0] rounded-xl">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-[#F5F7FA] border-b border-[#E5E9F0] text-xs font-semibold text-[#6B7280]">
                    <th className="py-2.5 px-3">Phiên bản</th>
                    <th className="py-2.5 px-3">Ngôn ngữ</th>
                    <th className="py-2.5 px-3">Nguồn</th>
                    <th className="py-2.5 px-3">Người tạo</th>
                    <th className="py-2.5 px-3">Thời điểm</th>
                    <th className="py-2.5 px-3">Trạng thái</th>
                    <th className="py-2.5 px-3">Thể thức</th>
                    <th className="py-2.5 px-3 text-right">Thao tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E9F0] text-xs">
                  {evidence.versions.map((ver) => {
                    const isCurrent = evidence.currentVersionId === ver.id;
                    return (
                      <tr key={ver.id} className="hover:bg-[#F5F7FA]/60 transition-colors">
                        <td className="py-3 px-3">
                          <div className="flex items-center gap-1.5">
                            <span className="font-mono font-bold text-[#1F2937]">
                              v{ver.versionNo}
                            </span>
                            {isCurrent && (
                              <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-[#EAF1FF] text-[#2563EB] border border-[#BFDBFE]">
                                Hiện hành
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-[#6B7280] truncate max-w-[200px] mt-0.5">
                            {ver.fileName}
                          </p>
                        </td>
                        <td className="py-3 px-3 font-mono uppercase text-[#374151]">
                          {ver.languageCode}
                        </td>
                        <td className="py-3 px-3 text-[#374151]">
                          {SOURCE_LABELS[ver.source] || ver.source}
                        </td>
                        <td className="py-3 px-3 text-[#1F2937] font-medium">
                          {ver.createdBy}
                        </td>
                        <td className="py-3 px-3 text-[#6B7280] tabular-nums whitespace-nowrap">
                          {formatDateTime(ver.createdAt)}
                        </td>
                        <td className="py-3 px-3">
                          <StatusBadge status={ver.status} />
                        </td>
                        <td className="py-3 px-3">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <FormatScoreBadge version={ver} compact />
                            <button
                              type="button"
                              onClick={() => setReportVersion(ver)}
                              className="px-2 py-0.5 rounded text-[11px] font-medium bg-[#EAF1FF] text-[#2563EB]"
                            >
                              Xem báo cáo
                            </button>
                          </div>
                        </td>
                        <td className="py-3 px-3">
                          <div className="flex items-center justify-end gap-1">
                            <button
                              type="button"
                              onClick={() => setPreviewVersion(ver)}
                              title="Xem trước PDF"
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[#1F2937] bg-white border border-[#E5E9F0] hover:bg-[#EAF1FF] hover:text-[#2563EB]"
                            >
                              <Eye className="w-3 h-3" />
                              Xem
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDownloadVersion(ver, "docx")}
                              title="Tải tập tin"
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[#1F2937] bg-white border border-[#E5E9F0] hover:bg-[#F5F7FA]"
                            >
                              <Download className="w-3 h-3" />
                              Tải
                            </button>
                            {canRestore && (
                              <button
                                type="button"
                                onClick={() => handleRestoreVersion(ver)}
                                title="Khôi phục thành bản nháp mới"
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[#1F2937] bg-white border border-[#E5E9F0] hover:bg-[#F5F7FA]"
                              >
                                <RotateCcw className="w-3 h-3" />
                                Khôi phục
                              </button>
                            )}
                            {canReplace && !isCurrent && (
                              <button
                                type="button"
                                onClick={() => handleReplaceWithVersion(ver)}
                                title="Đặt làm hồ sơ hiện hành (thay thế)"
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[#DC2626] bg-white border border-[#FECACA] hover:bg-[#FEF2F2]"
                              >
                                <RefreshCw className="w-3 h-3" />
                                Thay thế
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      <PreviewDrawer
        open={Boolean(previewVersion)}
        evidence={evidence}
        version={previewVersion}
        onClose={() => setPreviewVersion(null)}
        onDownload={handleDownloadVersion}
      />

      <FormatReportDrawer
        open={Boolean(reportVersion)}
        evidenceCode={evidence.code}
        version={reportVersion}
        activeRuleSetVersion={activeRuleSetVersion}
        rechecking={Boolean(reportVersion && recheckingId === reportVersion.id)}
        onRecheck={handleRecheckFormat}
        onClose={() => setReportVersion(null)}
      />
    </div>
  );
}

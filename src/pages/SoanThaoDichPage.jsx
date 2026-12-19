import React, { useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import {
  downloadEvidenceVersion,
  evaluateSubmitGateForVersion,
  fetchEvidenceById,
  fetchNd30RulesConfig,
  hasUploadedBlob,
  isRequestCanceled,
  replaceEvidence,
  submitForApproval,
} from "../api/evidenceService";
import { EmptyState, ErrorState, SkeletonRows } from "../components/common/ListStates";
import PreviewDrawer from "../components/common/PreviewDrawer";
import CreateFromTemplate from "../components/SoanThao/CreateFromTemplate";
import EvidenceEditor from "../components/SoanThao/EvidenceEditor";
import EvidenceHeader from "../components/SoanThao/EvidenceHeader";
import EvidenceMetaDrawer from "../components/SoanThao/EvidenceMetaDrawer";
import Tabs, { SOAN_THAO_TABS } from "../components/SoanThao/Tabs";
import UploadExternal from "../components/SoanThao/UploadExternal";
import VersionHistory from "../components/SoanThao/VersionHistory";
import { useAuthStore } from "../store/useAuthStore";
import { useQemsStore } from "../store/useQemsStore";
import { useSelectionStore } from "../store/useSelectionStore";

const VALID_TABS = new Set(SOAN_THAO_TABS.map((t) => t.id));

export default function SoanThaoDichPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const rawTab = searchParams.get("tab") || "template";
  const activeTab = VALID_TABS.has(rawTab) ? rawTab : "template";

  const selectedEvidenceId = useSelectionStore((s) => s.selectedEvidenceId);
  const pendingPreviewVersionId = useSelectionStore((s) => s.pendingPreviewVersionId);
  const clearPendingPreviewVersion = useSelectionStore((s) => s.clearPendingPreviewVersion);
  const requestEditVersion = useSelectionStore((s) => s.requestEditVersion);
  const revealEvidenceInTree = useSelectionStore((s) => s.revealEvidenceInTree);
  const currentRole = useAuthStore((s) => s.currentRole);
  const dataVersion = useQemsStore((s) => s.dataVersion);
  const bumpDataVersion = useQemsStore((s) => s.bumpDataVersion);
  const addToast = useQemsStore((s) => s.addToast);
  const openConfirm = useQemsStore((s) => s.openConfirm);
  const editorFullscreen = useQemsStore((s) => s.editorFullscreen);
  const setEditorFullscreen = useQemsStore((s) => s.setEditorFullscreen);
  const toggleEditorFullscreen = useQemsStore((s) => s.toggleEditorFullscreen);

  const [evidence, setEvidence] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [metaDrawerOpen, setMetaDrawerOpen] = useState(false);
  const [previewVersion, setPreviewVersion] = useState(null);
  const [submitGateCfg, setSubmitGateCfg] = useState({
    mode: "warn",
    min_score: 75,
    min_reason_length: 10,
  });
  const [activeRuleSetVersion, setActiveRuleSetVersion] = useState("ND30-2020.1");

  useEffect(() => {
    const controller = new AbortController();
    fetchNd30RulesConfig({ signal: controller.signal })
      .then((cfg) => {
        if (cfg?.layout?.submit_gate) {
          setSubmitGateCfg(cfg.layout.submit_gate);
        }
        if (cfg?.rule_set_version) {
          setActiveRuleSetVersion(cfg.rule_set_version);
        }
      })
      .catch(() => {});
    return () => controller.abort();
  }, []);

  const handleTabChange = (nextTab) => {
    const next = new URLSearchParams(searchParams);
    next.set("tab", nextTab);
    setSearchParams(next, { replace: true });
  };

  const activeControllerRef = useRef(null);

  const loadEvidence = useCallback(
    async (externalSignal) => {
      let localController = null;
      if (!externalSignal) {
        activeControllerRef.current?.abort();
        localController = new AbortController();
        activeControllerRef.current = localController;
      }
      const signal = externalSignal || localController?.signal;

      if (!selectedEvidenceId) {
        setEvidence(null);
        setLoading(false);
        setError("");
        return;
      }
      setLoading(true);
      setError("");
      try {
        const data = await fetchEvidenceById(selectedEvidenceId, { signal });
        if (signal?.aborted) return;
        setEvidence(data);
      } catch (err) {
        if (isRequestCanceled(err)) return;
        setError(err?.message || "Không thể tải thông tin minh chứng.");
      } finally {
        if (!signal?.aborted) {
          setLoading(false);
        }
      }
    },
    [selectedEvidenceId]
  );

  useEffect(() => {
    const controller = new AbortController();
    activeControllerRef.current = controller;
    loadEvidence(controller.signal);
    return () => {
      controller.abort();
    };
  }, [loadEvidence, dataVersion]);

  useEffect(() => {
    if (activeTab !== "editor" && editorFullscreen) {
      setEditorFullscreen(false);
    }
  }, [activeTab, editorFullscreen, setEditorFullscreen]);

  useEffect(() => {
    return () => setEditorFullscreen(false);
  }, [setEditorFullscreen]);

  useEffect(() => {
    if (activeTab !== "editor") return undefined;
    const handleF11 = (e) => {
      if (e.key === "F11") {
        e.preventDefault();
        toggleEditorFullscreen();
      }
    };
    window.addEventListener("keydown", handleF11);
    return () => window.removeEventListener("keydown", handleF11);
  }, [activeTab, toggleEditorFullscreen]);

  useEffect(() => {
    if (!pendingPreviewVersionId || !evidence?.versions?.length) return;
    const matched = evidence.versions.find((v) => v.id === pendingPreviewVersionId);
    if (matched) {
      setPreviewVersion(matched);
      clearPendingPreviewVersion();
    }
  }, [pendingPreviewVersionId, evidence, clearPendingPreviewVersion]);

  const handleEditVersionInNd30 = useCallback(
    (ver) => {
      if (!evidence?.id || !ver?.id) return;
      requestEditVersion(evidence.id, ver.id);
      if (activeTab !== "template") {
        const next = new URLSearchParams(searchParams);
        next.set("tab", "template");
        setSearchParams(next, { replace: true });
      }
    },
    [evidence?.id, requestEditVersion, activeTab, searchParams, setSearchParams]
  );

  const handlePickTreeVersion = useCallback(
    ({ standardId, criterionId, evidenceId, versionId }) => {
      if (!evidenceId || !versionId) return;
      revealEvidenceInTree({
        standardId,
        criterionId,
        evidenceId,
        versionId,
        resetFilter: false,
      });
      requestEditVersion(evidenceId, versionId);
      if (activeTab !== "template") {
        const next = new URLSearchParams(searchParams);
        next.set("tab", "template");
        setSearchParams(next, { replace: true });
      }
    },
    [revealEvidenceInTree, requestEditVersion, activeTab, searchParams, setSearchParams]
  );

  const handleDownload = async (version, format = "docx") => {
    if (!evidence || !version) return;
    const isPreservedUpload =
      version.source === "UPLOAD" &&
      (version.isUploadedBinary || hasUploadedBlob(version.id)) &&
      Boolean(version.fileName);
    const isUploadedPdf = String(version.fileName || "").toLowerCase().endsWith(".pdf");
    const ext = isPreservedUpload
      ? isUploadedPdf
        ? "pdf"
        : "docx"
      : format === "pdf"
        ? "pdf"
        : "docx";
    const fileName = isPreservedUpload
      ? version.fileName
      : `${evidence.code}_v${version.versionNo}.${ext}`;
    try {
      await downloadEvidenceVersion({
        versionId: version.id,
        format: ext,
        fileName,
        evidenceId: evidence.id,
        evidenceCode: evidence.code,
        versionNo: version.versionNo,
        contentPreview: version.contentPreview,
        sha256: version.sha256,
        title: evidence.title,
        languageCode: version.languageCode,
        actorName: currentRole.userName,
        nd30Draft: version.nd30Draft || null,
      });
      addToast({
        type: "success",
        title: "Đã tải tệp xuống",
        message: `Tập tin ${fileName} đã được lưu về máy.`,
      });
    } catch (err) {
      if (isRequestCanceled(err)) return;
      addToast({
        type: "error",
        title: "Tải tệp thất bại",
        message: err?.message || "Không thể tải xuống tập tin.",
      });
    }
  };

  const executeSubmitForApproval = async (version, comment = "") => {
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
        message: `Hồ sơ ${evidence.code} (v${version.versionNo}) đã chuyển sang trạng thái Chờ duyệt.`,
      });
    } catch (err) {
      addToast({
        type: "error",
        title: "Không thể gửi duyệt",
        message: err?.message || "Vui lòng kiểm tra trạng thái và liên kết chính.",
      });
    }
  };

  const handleSubmitForApproval = async (version) => {
    if (!evidence || !version) return;
    const gate = evaluateSubmitGateForVersion(version, submitGateCfg);
    if (gate.blocked) {
      addToast({
        type: "error",
        title: "Bị chặn gửi duyệt theo quy tắc NĐ 30",
        message: `Phiên bản v${version.versionNo} còn ${gate.errorCount} lỗi thể thức mức 'error'. Chế độ block yêu cầu khắc phục trước khi gửi duyệt.`,
      });
      return;
    }
    if (gate.triggered) {
      const minLen = gate.minReasonLength || 10;
      const reasonDetails = [
        gate.score !== null && gate.score < gate.minScore
          ? `điểm thể thức (${gate.score}/100) thấp hơn ngưỡng (${gate.minScore})`
          : null,
        gate.errorCount > 0 ? `còn ${gate.errorCount} lỗi mức 'error'` : null,
      ]
        .filter(Boolean)
        .join(" và ");

      openConfirm({
        title: `Cảnh báo thể thức trước khi gửi duyệt ${evidence.code}?`,
        description: `Phiên bản v${version.versionNo} hiện có ${reasonDetails || "cảnh báo thể thức"}. Nếu vẫn muốn gửi duyệt, bạn bắt buộc phải nhập lý do (tối thiểu ${minLen} ký tự).`,
        confirmLabel: "Xác nhận gửi duyệt",
        tone: "danger",
        requireReason: true,
        minReasonLength: minLen,
        reasonLabel: `Lý do vẫn gửi duyệt (tối thiểu ${minLen} ký tự)`,
        reasonPlaceholder: "Nêu rõ lý do vẫn gửi duyệt khi điểm thể thức dưới ngưỡng hoặc còn lỗi...",
        onConfirm: async (reason) => {
          await executeSubmitForApproval(version, reason);
        },
      });
      return;
    }
    await executeSubmitForApproval(version);
  };

  const handleReplaceEvidence = (version) => {
    if (!evidence || !version) return;
    openConfirm({
      title: `Thay thế hồ sơ hiện hành của ${evidence.code}?`,
      description: `Phiên bản v${version.versionNo} sẽ trở thành hồ sơ Đã duyệt hiện hành. Phiên bản cũ vẫn được lưu trữ với trạng thái Đã thay thế.`,
      confirmLabel: "Xác nhận thay thế",
      tone: "danger",
      requireReason: true,
      reasonLabel: "Lý do thay thế hồ sơ",
      reasonPlaceholder: "Nêu rõ căn cứ cập nhật hoặc thay thế hồ sơ...",
      onConfirm: async (reason) => {
        await replaceEvidence({
          evidenceId: evidence.id,
          oldVersionId: evidence.currentVersionId,
          newVersionId: version.id,
          reason,
          actorName: currentRole.userName,
        });
        bumpDataVersion();
        addToast({
          type: "success",
          title: "Đã thay thế hồ sơ hiện hành",
          message: `Phiên bản v${version.versionNo} đã trở thành hồ sơ hiện hành của ${evidence.code}.`,
        });
      },
    });
  };

  if (!selectedEvidenceId) {
    return (
      <EmptyState
        title="Chọn một mã minh chứng ở cây bên trái để bắt đầu"
        description="Nhấn vào bất kỳ Mã MC nào trong Cây minh chứng (TC 1 – TC 8) để tạo từ mẫu, biên tập OnlyOffice, tải lên hoặc xem lịch sử phiên bản."
      />
    );
  }

  if (loading && !evidence) {
    return <SkeletonRows rows={6} />;
  }

  if (error) {
    return <ErrorState message={error} onRetry={() => loadEvidence()} />;
  }

  if (!evidence) {
    return (
      <EmptyState
        title="Chọn một mã minh chứng ở cây bên trái để bắt đầu"
        description="Không tìm thấy hồ sơ tương ứng trong bộ chuẩn hiện tại."
      />
    );
  }

  return (
    <div className="flex flex-1 min-h-0 gap-4">
      {/* Vùng nội dung chính của Soạn thảo */}
      <div className="flex-1 min-w-0 flex flex-col space-y-4">
        {!editorFullscreen && (
          <EvidenceHeader
            evidence={evidence}
            metaDrawerOpen={metaDrawerOpen}
            onToggleMetaDrawer={() => setMetaDrawerOpen((v) => !v)}
            onSubmitForApproval={handleSubmitForApproval}
            onReplaceEvidence={handleReplaceEvidence}
            onDownload={handleDownload}
            onPreviewLatest={(ver) => setPreviewVersion(ver)}
          />
        )}

        <Tabs
          activeTab={activeTab}
          onChange={handleTabChange}
          versionCount={evidence.versions?.length || 0}
        />

        <div className="flex-1 flex flex-col min-h-0">
          {activeTab === "template" && (
            <CreateFromTemplate
              evidence={evidence}
              onCreated={bumpDataVersion}
              onDownload={handleDownload}
              onPreview={(ver) => setPreviewVersion(ver)}
              onOpenEditor={() => handleTabChange("editor")}
              onSubmitForApproval={handleSubmitForApproval}
              onPickTreeVersion={handlePickTreeVersion}
            />
          )}

          {activeTab === "editor" && (
            <EvidenceEditor
              evidence={evidence}
              onSaved={bumpDataVersion}
              onSwitchToTemplate={() => handleTabChange("template")}
            />
          )}

          {activeTab === "upload" && (
            <UploadExternal
              evidence={evidence}
              onUploaded={bumpDataVersion}
              onPreview={(ver) => setPreviewVersion(ver)}
              onDownload={handleDownload}
              onEditNd30={handleEditVersionInNd30}
            />
          )}

          {activeTab === "history" && (
            <VersionHistory
              evidence={evidence}
              activeRuleSetVersion={activeRuleSetVersion}
              onPreview={(ver) => setPreviewVersion(ver)}
              onDownload={handleDownload}
              onRestored={bumpDataVersion}
              onSwitchToTemplate={() => handleTabChange("template")}
              onEditNd30={handleEditVersionInNd30}
            />
          )}
        </div>
      </div>

      {/* Ngăn kéo chi tiết bên phải vùng giữa (bật/tắt) */}
      <EvidenceMetaDrawer
        open={metaDrawerOpen}
        evidence={evidence}
        onClose={() => setMetaDrawerOpen(false)}
        onUpdated={bumpDataVersion}
      />

      {/* Xem trước PDF inline */}
      <PreviewDrawer
        open={Boolean(previewVersion)}
        evidence={evidence}
        version={previewVersion}
        onClose={() => setPreviewVersion(null)}
        onDownload={handleDownload}
        onEditNd30={handleEditVersionInNd30}
      />
    </div>
  );
}

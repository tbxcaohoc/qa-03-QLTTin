import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Download,
  Eye,
  FileEdit,
  FileText,
  FolderPlus,
  FolderTree,
  RefreshCw,
  Trash2,
  Upload,
} from "lucide-react";
import {
  createEvidenceNodeInMock,
  fetchEvidenceTree,
  findEvidenceTreeLocation,
  uploadExternalFile,
} from "../../api/evidenceService";
import { useAuthStore } from "../../store/useAuthStore";
import { useContextStore } from "../../store/useContextStore";
import { useQemsStore } from "../../store/useQemsStore";
import { useSelectionStore } from "../../store/useSelectionStore";

const MAX_BYTES = 50 * 1024 * 1024; // 50 MB

function formatSize(bytes) {
  if (!bytes) return "0 B";
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function suggestNextEvidenceCode(criterion) {
  if (!criterion) return "";
  const existing = criterion.evidences || [];
  const pattern = /^([A-Za-z0-9.]+)\.(\d+)$/;
  let maxNum = 0;
  let prefix = "";
  let padLen = 2;

  existing.forEach((ev) => {
    const m = String(ev.code || "").match(pattern);
    if (m) {
      const n = parseInt(m[2], 10);
      if (n >= maxNum) {
        maxNum = n;
        prefix = m[1];
        padLen = Math.max(2, m[2].length);
      }
    }
  });

  if (prefix) {
    return `${prefix}.${String(maxNum + 1).padStart(padLen, "0")}`;
  }

  const parts = String(criterion.code || "1.1").split(".");
  const p1 = (parts[0] || "1").padStart(2, "0");
  const p2 = (parts[1] || "1").padStart(2, "0");
  return `H${parts[0] || "1"}.${p1}.${p2}.${String(existing.length + 1).padStart(2, "0")}`;
}

export default function UploadExternal({
  evidence,
  onUploaded,
  onPreview = undefined,
  onDownload = undefined,
  onEditNd30 = undefined,
}) {
  const currentRole = useAuthStore((s) => s.currentRole);
  const can = useAuthStore((s) => s.can);
  const standardSetId = useContextStore((s) => s.standardSetId);
  const programId = useContextStore((s) => s.programId);
  const addToast = useQemsStore((s) => s.addToast);
  const revealEvidenceInTree = useSelectionStore((s) => s.revealEvidenceInTree);

  const canUpload = can("upload");

  const [targetMode, setTargetMode] = useState("current"); // current | new
  const [treeOptions, setTreeOptions] = useState([]);
  const [loadingTree, setLoadingTree] = useState(false);
  const [selectedStdId, setSelectedStdId] = useState("");
  const [selectedCritId, setSelectedCritId] = useState("");
  const [newCode, setNewCode] = useState("");
  const [newTitle, setNewTitle] = useState("");

  const [isDragging, setIsDragging] = useState(false);
  const [queue, setQueue] = useState([]);
  const [validationError, setValidationError] = useState("");
  const [duplicateWarning, setDuplicateWarning] = useState("");
  const [lastUploadedTarget, setLastUploadedTarget] = useState(null);
  const [languageCode, setLanguageCode] = useState("vi");
  const [changeNote, setChangeNote] = useState("");
  const [uploading, setUploading] = useState(false);

  const currentLoc = useMemo(
    () => findEvidenceTreeLocation(evidence?.id),
    [evidence?.id]
  );

  // Nạp danh sách TC/Tiêu chí chỉ khi người dùng mở chế độ "Tạo mã minh chứng mới"
  useEffect(() => {
    if (targetMode !== "new") return undefined;
    const controller = new AbortController();
    setLoadingTree(true);
    fetchEvidenceTree({ standardSetId, programId }, { signal: controller.signal })
      .then((standards) => {
        if (controller.signal.aborted) return;
        setTreeOptions(standards || []);
        const defaultStd =
          standards.find((s) => s.id === currentLoc?.standard?.id) || standards[0];
        if (defaultStd) {
          setSelectedStdId((prev) =>
            standards.some((s) => s.id === prev) ? prev : defaultStd.id
          );
          const defaultCrit =
            defaultStd.criteria.find((c) => c.id === currentLoc?.criterion?.id) ||
            defaultStd.criteria[0];
          if (defaultCrit) {
            setSelectedCritId((prev) => {
              const stillExists = standards.some((s) =>
                s.criteria.some((c) => c.id === prev)
              );
              return stillExists ? prev : defaultCrit.id;
            });
          }
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!controller.signal.aborted) setLoadingTree(false);
      });
    return () => controller.abort();
  }, [targetMode, standardSetId, programId, currentLoc?.standard?.id, currentLoc?.criterion?.id]);

  const selectedStandard = useMemo(
    () => treeOptions.find((s) => s.id === selectedStdId) || treeOptions[0] || null,
    [treeOptions, selectedStdId]
  );

  const selectedCriterion = useMemo(
    () =>
      selectedStandard?.criteria?.find((c) => c.id === selectedCritId) ||
      selectedStandard?.criteria?.[0] ||
      null,
    [selectedStandard, selectedCritId]
  );

  // Tự động gợi ý mã minh chứng tiếp theo khi đổi tiêu chí
  useEffect(() => {
    if (targetMode === "new" && selectedCriterion) {
      setNewCode(suggestNextEvidenceCode(selectedCriterion));
    }
  }, [targetMode, selectedCriterion?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const validateAndEnqueue = (fileMeta) => {
    setValidationError("");
    setDuplicateWarning("");
    const name = fileMeta.name || "";
    const lower = name.toLowerCase();

    if (lower.endsWith(".docm")) {
      setValidationError(
        `Tệp "${name}" bị từ chối: không cho phép tập tin chứa macro (.docm).`
      );
      return;
    }
    if (!lower.endsWith(".docx") && !lower.endsWith(".pdf")) {
      setValidationError(
        `Định dạng "${name}" không hợp lệ. Chỉ chấp nhận tệp .docx hoặc .pdf.`
      );
      return;
    }
    if ((fileMeta.size || 0) > MAX_BYTES) {
      setValidationError(
        `Tệp "${name}" (${formatSize(fileMeta.size)}) vượt quá giới hạn tối đa 50 MB.`
      );
      return;
    }

    setQueue((prev) => [
      ...prev,
      {
        id: `q-${Date.now()}-${Math.random().toString(16).slice(2, 6)}`,
        file: fileMeta.file || null,
        name,
        size: fileMeta.size || 245760,
        forcedSha256: fileMeta.forcedSha256 || null,
        progress: 0,
        status: "pending", // pending | uploading | done | error
        errorMessage: "",
      },
    ]);
  };

  const handleFilesSelected = (fileList) => {
    Array.from(fileList || []).forEach((file) => {
      validateAndEnqueue({ file, name: file.name, size: file.size });
    });
  };

  const handleDrop = (e) => {
    e.preventDefault();
    setIsDragging(false);
    if (!canUpload) return;
    handleFilesSelected(e.dataTransfer.files);
  };

  const uploadQueueItems = async (itemsToUpload) => {
    if (!canUpload || itemsToUpload.length === 0) return;
    setValidationError("");
    setDuplicateWarning("");
    setUploading(true);

    try {
      let targetEvidenceId = evidence.id;
      let targetCode = evidence.code;
      let targetStdId = currentLoc?.standard?.id || evidence.standardId || null;
      let targetStdCode = currentLoc?.standard?.code || evidence.standardCode || "";
      let targetCritId = currentLoc?.criterion?.id || evidence.criterionId || null;
      let targetCritCode = currentLoc?.criterion?.code || evidence.criterionCode || "";

      if (targetMode === "new") {
        if (!selectedCriterion) {
          throw new Error("Vui lòng chọn Tiêu chí đích trong cây thư mục.");
        }
        const cleanCode = newCode.trim();
        const cleanTitle = newTitle.trim();
        if (!cleanCode) {
          throw new Error("Vui lòng nhập mã minh chứng mới.");
        }
        if (!cleanTitle) {
          throw new Error("Vui lòng nhập tên minh chứng mới.");
        }
        const created = createEvidenceNodeInMock({
          standardSetId,
          programId,
          criterionId: selectedCriterion.id,
          code: cleanCode,
          title: cleanTitle,
          assigneeName: currentRole.userName,
        });
        targetEvidenceId = created.evidence.id;
        targetCode = created.evidence.code;
        targetStdId = created.standard.id;
        targetStdCode = created.standard.code;
        targetCritId = created.criterion.id;
        targetCritCode = created.criterion.code;
      }

      let lastRes = null;
      let anySucceeded = false;

      for (const item of itemsToUpload) {
        setQueue((prev) =>
          prev.map((q) =>
            q.id === item.id
              ? { ...q, status: "uploading", progress: 45, errorMessage: "" }
              : q
          )
        );

        try {
          const res = await uploadExternalFile({
            evidenceId: targetEvidenceId,
            file: item.file,
            fileName: item.name,
            fileSize: item.size,
            forcedSha256: item.forcedSha256,
            languageCode,
            changeNote,
            actorName: currentRole.userName,
          });
          lastRes = res;
          anySucceeded = true;

          setQueue((prev) =>
            prev.map((q) =>
              q.id === item.id
                ? { ...q, status: "done", progress: 100, errorMessage: "" }
                : q
            )
          );

          if (res.duplicateOfVersionNo) {
            const warnMsg = `Tệp trùng với phiên bản v${res.duplicateOfVersionNo} (trùng mã băm SHA-256). Hệ thống vẫn lưu thành phiên bản mới v${res.version.versionNo}.`;
            setDuplicateWarning(warnMsg);
            addToast({
              type: "info",
              title: `Cảnh báo trùng với v${res.duplicateOfVersionNo}`,
              message: `Tệp vẫn được lưu thành phiên bản v${res.version.versionNo} trong ${targetCode}.`,
            });
          } else {
            addToast({
              type: "success",
              title: "Tải lên và đưa vào cây thư mục",
              message: `Đã lưu ${item.name} thành phiên bản v${res.version.versionNo} tại ${targetCode}.`,
            });
          }
        } catch (itemErr) {
          const msg = itemErr?.message || "Lỗi tải lên tập tin.";
          setQueue((prev) =>
            prev.map((q) =>
              q.id === item.id
                ? { ...q, status: "error", progress: 0, errorMessage: msg }
                : q
            )
          );
          setValidationError(msg);
          addToast({
            type: "error",
            title: "Tải lên thất bại",
            message: msg,
          });
        }
      }

      if (anySucceeded && lastRes) {
        const revealedStdId = lastRes.standardId || targetStdId;
        const revealedCritId = lastRes.criterionId || targetCritId;
        setLastUploadedTarget({
          standardId: revealedStdId,
          standardCode: targetStdCode,
          criterionId: revealedCritId,
          criterionCode: targetCritCode,
          evidenceId: targetEvidenceId,
          evidenceCode: targetCode,
          versionId: lastRes.version.id,
          fileName: lastRes.version.fileName,
          versionNo: lastRes.version.versionNo,
        });
        revealEvidenceInTree({
          standardId: revealedStdId,
          criterionId: revealedCritId,
          evidenceId: targetEvidenceId,
          versionId: lastRes.version.id,
          resetFilter: false,
        });
        setChangeNote("");
        if (targetMode === "new") {
          setNewTitle("");
          setTargetMode("current");
        }
        onUploaded?.(lastRes);
      }
    } catch (err) {
      const msg = err?.message || "Lỗi tải lên tập tin.";
      setValidationError(msg);
      addToast({
        type: "error",
        title: "Không thể lưu vào cây thư mục",
        message: msg,
      });
    } finally {
      setUploading(false);
    }
  };

  const handleUploadAll = async (e) => {
    e.preventDefault();
    const pendingItems = queue.filter((item) => item.status !== "done");
    await uploadQueueItems(pendingItems);
  };

  const handleRevealInTree = (version = null) => {
    revealEvidenceInTree({
      standardId: currentLoc?.standard?.id || evidence.standardId || null,
      criterionId: currentLoc?.criterion?.id || evidence.criterionId || null,
      evidenceId: evidence.id,
      versionId: version?.id || null,
      resetFilter: true,
    });
  };

  const latestVer = evidence.versions?.[0] || null;
  const storedVersions = evidence.versions || [];
  const pendingCount = queue.filter((q) => q.status !== "done").length;

  const destinationBreadcrumb =
    targetMode === "new" && selectedStandard && selectedCriterion
      ? [selectedStandard.code, `Tiêu chí ${selectedCriterion.code}`, newCode.trim() || "Mã mới"]
      : [
          currentLoc?.standard?.code || evidence.standardCode || "TC",
          currentLoc?.criterion?.code
            ? `Tiêu chí ${currentLoc.criterion.code}`
            : evidence.criterionCode
              ? `Tiêu chí ${evidence.criterionCode}`
              : null,
          evidence.code,
        ].filter(Boolean);

  return (
    <div className="space-y-4">
      <form onSubmit={handleUploadAll} className="space-y-4">
        {/* Vị trí lưu trữ trong cây thư mục & chế độ chọn thư mục đích */}
        <div className="rounded-xl border border-[var(--qems-border)] bg-[var(--qems-bg-surface)] p-3.5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs text-[var(--qems-text-secondary)] min-w-0">
              <FolderTree className="w-4 h-4 text-[var(--qems-accent)] shrink-0" />
              <span className="font-medium shrink-0">Lưu vào cây thư mục:</span>
              <span className="font-mono font-semibold text-[var(--qems-text-primary)] truncate">
                {destinationBreadcrumb.join(" › ")}
              </span>
            </div>

            {targetMode === "current" && (
              <button
                type="button"
                onClick={() => handleRevealInTree(latestVer)}
                className="text-xs font-medium text-[var(--qems-accent)] hover:underline shrink-0"
              >
                Hiện trên cây
              </button>
            )}
          </div>

          {/* Chuyển đổi lưu vào mã đang chọn / tạo mã minh chứng mới */}
          <div
            role="radiogroup"
            aria-label="Chọn đích lưu trữ trong cây minh chứng"
            className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 p-1 rounded-lg bg-[var(--qems-bg-subtle)] border border-[var(--qems-border)]"
          >
            <button
              type="button"
              role="radio"
              aria-checked={targetMode === "current"}
              onClick={() => setTargetMode("current")}
              className={`h-8 px-3 rounded-md text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors ${
                targetMode === "current"
                  ? "bg-[var(--qems-bg-surface)] text-[var(--qems-accent)] shadow-sm border border-[var(--qems-border)]"
                  : "text-[var(--qems-text-muted)] hover:text-[var(--qems-text-primary)]"
              }`}
            >
              <FolderTree className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">Lưu vào {evidence.code}</span>
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={targetMode === "new"}
              onClick={() => setTargetMode("new")}
              className={`h-8 px-3 rounded-md text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors ${
                targetMode === "new"
                  ? "bg-[var(--qems-bg-surface)] text-[var(--qems-accent)] shadow-sm border border-[var(--qems-border)]"
                  : "text-[var(--qems-text-muted)] hover:text-[var(--qems-text-primary)]"
              }`}
            >
              <FolderPlus className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">Tạo mã minh chứng mới trong cây</span>
            </button>
          </div>

          {targetMode === "new" && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
              <div>
                <label className="block text-xs font-medium text-[var(--qems-text-secondary)] mb-1">
                  Tiêu chuẩn (TC)
                </label>
                <select
                  value={selectedStdId}
                  disabled={loadingTree}
                  onChange={(e) => {
                    const nextStdId = e.target.value;
                    setSelectedStdId(nextStdId);
                    const nextStd = treeOptions.find((s) => s.id === nextStdId);
                    setSelectedCritId(nextStd?.criteria?.[0]?.id || "");
                  }}
                  className="w-full h-9 px-3 text-xs bg-[var(--qems-bg-surface)] text-[var(--qems-text-primary)] border border-[var(--qems-border)] rounded-lg focus:outline-none focus:border-[var(--qems-accent)]"
                >
                  {treeOptions.map((std) => (
                    <option key={std.id} value={std.id}>
                      {std.code}: {std.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--qems-text-secondary)] mb-1">
                  Tiêu chí
                </label>
                <select
                  value={selectedCritId}
                  disabled={loadingTree || !selectedStandard}
                  onChange={(e) => setSelectedCritId(e.target.value)}
                  className="w-full h-9 px-3 text-xs bg-[var(--qems-bg-surface)] text-[var(--qems-text-primary)] border border-[var(--qems-border)] rounded-lg focus:outline-none focus:border-[var(--qems-accent)]"
                >
                  {(selectedStandard?.criteria || []).map((crit) => (
                    <option key={crit.id} value={crit.id}>
                      Tiêu chí {crit.code}: {crit.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--qems-text-secondary)] mb-1">
                  Mã minh chứng mới *
                </label>
                <input
                  type="text"
                  value={newCode}
                  onChange={(e) => setNewCode(e.target.value)}
                  placeholder="Ví dụ: H1.01.01.04"
                  className="w-full h-9 px-3 font-mono text-xs bg-[var(--qems-bg-surface)] text-[var(--qems-text-primary)] border border-[var(--qems-border)] rounded-lg focus:outline-none focus:border-[var(--qems-accent)]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--qems-text-secondary)] mb-1">
                  Tên minh chứng mới *
                </label>
                <input
                  type="text"
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="Ví dụ: Báo cáo khảo sát phản hồi cựu sinh viên 2026"
                  className="w-full h-9 px-3 text-xs bg-[var(--qems-bg-surface)] text-[var(--qems-text-primary)] border border-[var(--qems-border)] rounded-lg focus:outline-none focus:border-[var(--qems-accent)]"
                />
              </div>
            </div>
          )}
        </div>

        {/* Vùng kéo-thả .docx/.pdf */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            if (canUpload) setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
          className={`rounded-xl border-2 border-dashed p-6 text-center transition-colors ${
            isDragging
              ? "border-[var(--qems-accent)] bg-[var(--qems-accent-soft)]"
              : "border-[var(--qems-border-strong)] bg-[var(--qems-bg-subtle)]"
          }`}
        >
          <div className="w-11 h-11 rounded-xl bg-[var(--qems-accent-soft)] text-[var(--qems-accent)] flex items-center justify-center mx-auto mb-2.5">
            <Upload className="w-5 h-5" />
          </div>
          <p className="text-sm font-semibold text-[var(--qems-text-primary)]">
            Kéo-thả tập tin .docx hoặc .pdf vào đây (tối đa 50 MB)
          </p>
          <p className="text-xs text-[var(--qems-text-muted)] mt-1">
            Từ chối định dạng chứa macro (.docm), tự động đối chiếu trùng SHA-256 và hiển thị ngay trong cây thư mục.
          </p>

          <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
            <label
              title={
                !canUpload
                  ? `Vai trò "${currentRole.label}" không có quyền tải lên tập tin.`
                  : "Chọn tệp .docx hoặc .pdf từ máy"
              }
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors ${
                canUpload
                  ? "text-white bg-[var(--qems-accent)] hover:bg-[var(--qems-accent-hover)] cursor-pointer"
                  : "bg-[var(--qems-border-strong)] text-[var(--qems-text-muted)] cursor-not-allowed"
              }`}
            >
              <Upload className="w-3.5 h-3.5" />
              Chọn tệp từ máy
              <input
                type="file"
                accept=".docx,.pdf,.docm"
                multiple
                disabled={!canUpload}
                className="hidden"
                onChange={(e) => {
                  handleFilesSelected(e.target.files);
                  e.target.value = "";
                }}
              />
            </label>

            <button
              type="button"
              disabled={!canUpload}
              onClick={() =>
                validateAndEnqueue({
                  name: `${evidence.code}_scan_co_dau.pdf`,
                  size: 1458200,
                })
              }
              className="px-3 py-2 text-xs font-medium text-[var(--qems-text-primary)] bg-[var(--qems-bg-surface)] border border-[var(--qems-border)] rounded-lg hover:bg-[var(--qems-bg-hover)] disabled:opacity-50"
            >
              + Tệp PDF mẫu
            </button>

            {latestVer && (
              <button
                type="button"
                disabled={!canUpload}
                onClick={() =>
                  validateAndEnqueue({
                    name: `${evidence.code}_ban_sao_trung.pdf`,
                    size: latestVer.sizeBytes,
                    forcedSha256: latestVer.sha256,
                  })
                }
                className="px-3 py-2 text-xs font-medium text-[#B45309] bg-[#FEF3C7] border border-[#FDE68A] rounded-lg hover:bg-[#FDE68A]/70 disabled:opacity-50"
              >
                + Tệp trùng SHA256 (v{latestVer.versionNo})
              </button>
            )}

            <button
              type="button"
              disabled={!canUpload}
              onClick={() =>
                validateAndEnqueue({
                  name: "ho_so_qua_lon.pdf",
                  size: 62 * 1024 * 1024,
                })
              }
              className="px-3 py-2 text-xs font-medium text-[#DC2626] bg-[#FEF2F2] border border-[#FECACA] rounded-lg hover:bg-[#FEE2E2] disabled:opacity-50"
            >
              + Thử tệp 62 MB
            </button>
          </div>
        </div>

        {/* Lỗi định dạng / dung lượng */}
        {validationError && (
          <div className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2.5 flex items-start gap-2 text-xs text-[#991B1B]">
            <AlertCircle className="w-4 h-4 text-[#DC2626] shrink-0 mt-0.5" />
            <span>{validationError}</span>
          </div>
        )}

        {/* Cảnh báo trùng SHA-256 */}
        {duplicateWarning && (
          <div className="rounded-lg border border-[#FDE68A] bg-[#FFFBEB] px-3.5 py-2.5 flex items-start gap-2 text-xs text-[#92400E]">
            <AlertTriangle className="w-4 h-4 text-[#D97706] shrink-0 mt-0.5" />
            <span>{duplicateWarning}</span>
          </div>
        )}

        {/* Xác nhận đã đưa vào cây thư mục */}
        {lastUploadedTarget && (
          <div className="rounded-lg border border-[#A7F3D0] bg-[#ECFDF5] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-[#065F46]">
            <div className="flex items-start gap-2 min-w-0">
              <CheckCircle2 className="w-4 h-4 text-[#059669] shrink-0 mt-0.5" />
              <span className="min-w-0">
                Đã lưu <strong className="font-mono">{lastUploadedTarget.fileName}</strong> (v
                {lastUploadedTarget.versionNo}) vào{" "}
                <strong className="font-mono">
                  {[
                    lastUploadedTarget.standardCode,
                    lastUploadedTarget.criterionCode
                      ? `Tiêu chí ${lastUploadedTarget.criterionCode}`
                      : null,
                    lastUploadedTarget.evidenceCode,
                  ]
                    .filter(Boolean)
                    .join(" › ")}
                </strong>
                .
              </span>
            </div>
            <button
              type="button"
              onClick={() =>
                revealEvidenceInTree({
                  standardId: lastUploadedTarget.standardId,
                  criterionId: lastUploadedTarget.criterionId,
                  evidenceId: lastUploadedTarget.evidenceId,
                  versionId: lastUploadedTarget.versionId,
                  resetFilter: true,
                })
              }
              className="px-2.5 py-1 text-xs font-semibold text-[#047857] bg-white border border-[#A7F3D0] rounded-md hover:bg-[#D1FAE5] shrink-0"
            >
              Hiện trên cây thư mục
            </button>
          </div>
        )}

        {/* Danh sách file chờ + thanh tiến trình */}
        {queue.length > 0 && (
          <div className="rounded-xl border border-[var(--qems-border)] divide-y divide-[var(--qems-border)] bg-[var(--qems-bg-surface)]">
            {queue.map((item) => {
              const statusLabel =
                item.status === "done"
                  ? "Hoàn tất"
                  : item.status === "uploading"
                    ? "Đang xử lý..."
                    : item.status === "error"
                      ? "Lỗi"
                      : "Chờ tải";
              return (
                <div key={item.id} className="p-3 flex items-center gap-3 text-xs">
                  <FileText className="w-4 h-4 text-[var(--qems-accent)] shrink-0" />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono font-medium text-[var(--qems-text-primary)] truncate">
                        {item.name}
                      </span>
                      <div className="flex items-center gap-2 shrink-0">
                        <span
                          className={`text-[11px] font-medium ${
                            item.status === "done"
                              ? "text-[#059669]"
                              : item.status === "error"
                                ? "text-[#DC2626]"
                                : item.status === "uploading"
                                  ? "text-[var(--qems-accent)]"
                                  : "text-[var(--qems-text-muted)]"
                          }`}
                        >
                          {statusLabel}
                        </span>
                        <span className="text-[var(--qems-text-muted)] tabular-nums">
                          {formatSize(item.size)}
                        </span>
                      </div>
                    </div>
                    <div className="mt-1.5 h-1.5 w-full bg-[var(--qems-border)] rounded-full overflow-hidden">
                      <div
                        className={`h-full transition-all duration-300 ${
                          item.status === "done"
                            ? "bg-[var(--qems-success)]"
                            : item.status === "error"
                              ? "bg-[var(--qems-danger)]"
                              : "bg-[var(--qems-accent)]"
                        }`}
                        style={{ width: `${item.progress}%` }}
                      />
                    </div>
                    {item.errorMessage && (
                      <p className="mt-1 text-[11px] text-[#DC2626]">{item.errorMessage}</p>
                    )}
                  </div>
                  {item.status === "done" ? (
                    <CheckCircle2 className="w-4 h-4 text-[var(--qems-success)] shrink-0" />
                  ) : (
                    <div className="flex items-center gap-1 shrink-0">
                      {item.status === "error" && (
                        <button
                          type="button"
                          disabled={uploading}
                          onClick={() => uploadQueueItems([item])}
                          aria-label="Thử tải lại"
                          title="Thử tải lại"
                          className="p-1 text-[var(--qems-accent)] hover:bg-[var(--qems-accent-soft)] rounded"
                        >
                          <RefreshCw className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={uploading}
                        onClick={() => setQueue((prev) => prev.filter((q) => q.id !== item.id))}
                        aria-label="Xóa khỏi hàng chờ"
                        className="p-1 text-[var(--qems-text-muted)] hover:text-[var(--qems-danger)]"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* Ngôn ngữ + Ghi chú + Nút Tải lên */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div>
            <label className="block text-xs font-medium text-[var(--qems-text-secondary)] mb-1">
              Ngôn ngữ tập tin
            </label>
            <select
              value={languageCode}
              onChange={(e) => setLanguageCode(e.target.value)}
              className="w-full h-9 px-3 text-xs bg-[var(--qems-bg-surface)] text-[var(--qems-text-primary)] border border-[var(--qems-border)] rounded-lg focus:outline-none focus:border-[var(--qems-accent)]"
            >
              <option value="vi">Tiếng Việt (mặc định)</option>
              <option value="en">Tiếng Anh (bản dịch)</option>
            </select>
          </div>
          <div className="md:col-span-2">
            <label className="block text-xs font-medium text-[var(--qems-text-secondary)] mb-1">
              Ghi chú phiên bản
            </label>
            <input
              type="text"
              value={changeNote}
              onChange={(e) => setChangeNote(e.target.value)}
              placeholder="Ví dụ: Bản scan PDF có chữ ký và dấu đỏ của Hiệu trưởng..."
              className="w-full h-9 px-3 text-xs bg-[var(--qems-bg-surface)] text-[var(--qems-text-primary)] border border-[var(--qems-border)] rounded-lg focus:outline-none focus:border-[var(--qems-accent)]"
            />
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={!canUpload || uploading || pendingCount === 0}
            title={
              !canUpload
                ? `Vai trò "${currentRole.label}" không có quyền tải lên tập tin ngoài.`
                : "Tải tập tin trong hàng chờ lên hệ thống"
            }
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#2563EB] rounded-lg hover:bg-[#1D4ED8] disabled:bg-[#CBD5E1] disabled:text-[#64748B] disabled:cursor-not-allowed transition-colors"
          >
            <Upload className="w-3.5 h-3.5" />
            {uploading
              ? "Đang tải lên..."
              : targetMode === "new"
                ? "Tạo mã & Tải lên"
                : "Tải lên"}
          </button>
        </div>
      </form>

      {/* Danh sách tệp đã lưu trong thư mục minh chứng hiện tại */}
      {storedVersions.length > 0 && (
        <div className="rounded-xl border border-[var(--qems-border)] bg-[var(--qems-bg-surface)] overflow-hidden">
          <div className="px-4 py-2.5 bg-[var(--qems-bg-subtle)] border-b border-[var(--qems-border)] flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[var(--qems-text-primary)]">
              Tệp đã lưu trong {evidence.code} ({storedVersions.length})
            </span>
            <button
              type="button"
              onClick={() => handleRevealInTree(storedVersions[0])}
              className="text-[11px] font-medium text-[var(--qems-accent)] hover:underline"
            >
              Mở nhánh trên cây
            </button>
          </div>
          <div className="divide-y divide-[var(--qems-border)]">
            {storedVersions.map((ver) => {
              const isPdf =
                ver.mimeType === "application/pdf" ||
                String(ver.fileName || "").toLowerCase().endsWith(".pdf");
              const isUpload = ver.source === "UPLOAD";
              return (
                <div
                  key={ver.id}
                  className="px-4 py-2.5 flex items-center justify-between gap-3 hover:bg-[var(--qems-bg-hover)]/60 transition-colors"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <FileText
                      className={`w-4 h-4 shrink-0 ${
                        isPdf ? "text-[#DC2626]" : "text-[#2563EB]"
                      }`}
                    />
                    <div className="min-w-0">
                      <p className="text-xs font-mono font-medium text-[var(--qems-text-primary)] truncate">
                        {ver.fileName}
                      </p>
                      <p className="text-[11px] text-[var(--qems-text-muted)] flex items-center gap-1.5 flex-wrap">
                        <span className="font-mono">v{ver.versionNo}</span>
                        <span>·</span>
                        <span>{(ver.languageCode || "vi").toUpperCase()}</span>
                        <span>·</span>
                        <span className="tabular-nums">{formatSize(ver.sizeBytes)}</span>
                        <span>·</span>
                        <span className={isUpload ? "font-medium text-[#047857]" : ""}>
                          {isUpload
                            ? "Tải lên từ ngoài"
                            : ver.source === "EDITOR"
                              ? "Biên tập trực tuyến"
                              : "Tạo từ mẫu"}
                        </span>
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleRevealInTree(ver)}
                      title="Định vị tệp trên cây thư mục"
                      aria-label={`Hiện ${ver.fileName} trên cây thư mục`}
                      className="p-1.5 rounded-lg text-[var(--qems-text-muted)] hover:text-[var(--qems-accent)] hover:bg-[var(--qems-accent-soft)] transition-colors"
                    >
                      <FolderTree className="w-3.5 h-3.5" />
                    </button>
                    {onEditNd30 && (
                      <button
                        type="button"
                        onClick={() => onEditNd30(ver)}
                        title="Điều chỉnh nội dung theo thể thức NĐ 30"
                        aria-label={`Điều chỉnh ${ver.fileName} theo NĐ 30`}
                        className="p-1.5 rounded-lg text-[var(--qems-accent)] hover:bg-[var(--qems-accent-soft)] transition-colors"
                      >
                        <FileEdit className="w-3.5 h-3.5" />
                      </button>
                    )}
                    {onPreview && (
                      <button
                        type="button"
                        onClick={() => onPreview(ver)}
                        title="Xem trước tệp"
                        aria-label={`Xem trước ${ver.fileName}`}
                        className="p-1.5 rounded-lg text-[var(--qems-text-muted)] hover:text-[var(--qems-accent)] hover:bg-[var(--qems-accent-soft)] transition-colors"
                      >
                        <Eye className="w-3.5 h-3.5" />
                      </button>
                    )}
                    {onDownload && (
                      <button
                        type="button"
                        onClick={() => onDownload(ver, isPdf ? "pdf" : "docx")}
                        title="Tải tệp xuống"
                        aria-label={`Tải xuống ${ver.fileName}`}
                        className="p-1.5 rounded-lg text-[var(--qems-text-muted)] hover:text-[var(--qems-accent)] hover:bg-[var(--qems-accent-soft)] transition-colors"
                      >
                        <Download className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  CheckCircle2,
  ClipboardCheck,
  Eye,
  History,
  RefreshCw,
  Search,
  Send,
  XCircle,
} from "lucide-react";
import {
  approveEvidence,
  fetchAuditLogs,
  fetchEvidences,
  rejectEvidence,
  replaceEvidence,
  submitForApproval,
} from "../api/evidenceService";
import PreviewDrawer, { triggerBlobDownload } from "../components/common/PreviewDrawer";
import { buildExportBlob } from "../utils/documentExport";
import { EmptyState, ErrorState, SkeletonRows } from "../components/common/ListStates";
import StatusBadge from "../components/common/StatusBadge";
import { useAuthStore } from "../store/useAuthStore";
import { useContextStore } from "../store/useContextStore";
import { useQemsStore } from "../store/useQemsStore";
import { useSelectionStore } from "../store/useSelectionStore";

const STATUS_FILTERS = [
  { key: "ALL", label: "Tất cả" },
  { key: "SUBMITTED", label: "Chờ duyệt" },
  { key: "DRAFT", label: "Đang soạn" },
  { key: "APPROVED", label: "Đã duyệt" },
  { key: "REJECTED", label: "Bị trả lại" },
  { key: "EMPTY", label: "Chưa có hồ sơ" },
];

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

export default function PheDuyetLogWorkspace() {
  const navigate = useNavigate();
  const standardSetId = useContextStore((s) => s.standardSetId);
  const programId = useContextStore((s) => s.programId);
  const currentRole = useAuthStore((s) => s.currentRole);
  const can = useAuthStore((s) => s.can);
  const dataVersion = useQemsStore((s) => s.dataVersion);
  const bumpDataVersion = useQemsStore((s) => s.bumpDataVersion);
  const setSelectedEvidenceId = useSelectionStore((s) => s.setSelectedEvidenceId);
  const addToast = useQemsStore((s) => s.addToast);
  const openConfirm = useQemsStore((s) => s.openConfirm);

  const canSubmit = can("submit");
  const canApprove = can("approve");
  const canReject = can("reject");
  const canReplace = can("replace");

  const [subTab, setSubTab] = useState("approvals");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [searchText, setSearchText] = useState("");

  const [evidences, setEvidences] = useState([]);
  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [previewTarget, setPreviewTarget] = useState(null);

  const loadWorkspace = async () => {
    setLoading(true);
    setError("");
    try {
      const [evRows, auditRows] = await Promise.all([
        fetchEvidences({
          standardSetId,
          programId,
          status: statusFilter,
          q: searchText,
        }),
        fetchAuditLogs(),
      ]);
      setEvidences(evRows);
      setLogs(auditRows);
    } catch (err) {
      setError(err?.message || "Không thể tải danh sách phê duyệt và nhật ký.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadWorkspace();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [standardSetId, programId, statusFilter, searchText, dataVersion]);

  const handleOpenInEditor = (evId) => {
    setSelectedEvidenceId(evId);
    navigate("/soan-thao-dich");
  };

  const handleSubmit = async (ev) => {
    const latest = ev.versions[0];
    if (!latest) return;
    try {
      await submitForApproval({
        evidenceId: ev.id,
        versionId: latest.id,
        actorName: currentRole.userName,
      });
      bumpDataVersion();
      addToast({
        type: "success",
        title: "Đã gửi phê duyệt",
        message: `Mã ${ev.code} (v${latest.versionNo}) đã chuyển sang Chờ duyệt.`,
      });
    } catch (err) {
      addToast({
        type: "error",
        title: "Không thể gửi duyệt",
        message: err?.message || "Vui lòng kiểm tra trạng thái phiên bản.",
      });
    }
  };

  const handleApprove = async (ev) => {
    const latest = ev.versions[0];
    if (!latest) return;
    try {
      await approveEvidence({
        evidenceId: ev.id,
        versionId: latest.id,
        actorName: currentRole.userName,
      });
      bumpDataVersion();
      addToast({
        type: "success",
        title: "Đã phê duyệt minh chứng",
        message: `Phiên bản v${latest.versionNo} của ${ev.code} đã trở thành hồ sơ hiện hành.`,
      });
    } catch (err) {
      addToast({
        type: "error",
        title: "Phê duyệt thất bại",
        message: err?.message || "Vui lòng thử lại.",
      });
    }
  };

  const handleReject = (ev) => {
    const latest = ev.versions[0];
    if (!latest) return;
    openConfirm({
      title: `Trả lại hồ sơ ${ev.code}?`,
      description:
        "Hồ sơ sẽ chuyển về trạng thái Bị trả lại và hiển thị yêu cầu chỉnh sửa cho người phụ trách.",
      confirmLabel: "Xác nhận trả lại",
      tone: "danger",
      requireReason: true,
      reasonLabel: "Lý do trả lại hồ sơ",
      reasonPlaceholder: "Nêu rõ nội dung còn thiếu hoặc cần bổ sung...",
      reasonError: "Bắt buộc nhập lý do trước khi trả lại hồ sơ.",
      onConfirm: async (reason) => {
        await rejectEvidence({
          evidenceId: ev.id,
          versionId: latest.id,
          reason,
          actorName: currentRole.userName,
        });
        bumpDataVersion();
        addToast({
          type: "info",
          title: "Đã trả lại hồ sơ",
          message: `Đã gửi lý do trả lại cho mã ${ev.code} và ghi nhật ký.`,
        });
      },
    });
  };

  const handleReplace = (ev) => {
    const candidate =
      ev.versions.find((v) => v.id !== ev.currentVersionId) || ev.versions[0];
    if (!candidate) return;
    openConfirm({
      title: `Thay thế hồ sơ hiện hành cho ${ev.code}?`,
      description: `Phiên bản v${candidate.versionNo} sẽ thay thế phiên bản Đã duyệt hiện tại. Bản cũ sẽ được giữ nguyên lịch sử với trạng thái Đã thay thế.`,
      confirmLabel: "Xác nhận thay thế",
      tone: "danger",
      requireReason: true,
      reasonLabel: "Lý do thay thế hồ sơ",
      reasonPlaceholder: "Nhập căn cứ thay thế hồ sơ minh chứng...",
      onConfirm: async (reason) => {
        await replaceEvidence({
          evidenceId: ev.id,
          newVersionId: candidate.id,
          reason,
          actorName: currentRole.userName,
        });
        bumpDataVersion();
        addToast({
          type: "success",
          title: "Đã thay thế hồ sơ hiện hành",
          message: `Mã ${ev.code} đã cập nhật sang phiên bản v${candidate.versionNo}.`,
        });
      },
    });
  };

  const handleDownloadPreview = async (version, format = "docx") => {
    if (!previewTarget?.evidence || !version) return;
    const ext = format === "pdf" ? "pdf" : "docx";
    const fileName = `${previewTarget.evidence.code}_v${version.versionNo}.${ext}`;
    try {
      const blob = await buildExportBlob({
        format: ext,
        draft: version.nd30Draft || null,
        contentText: version.contentPreview,
        title: previewTarget.evidence.title,
        evidenceCode: previewTarget.evidence.code,
        versionNo: version.versionNo,
        languageCode: version.languageCode || "vi",
        sha256: version.sha256,
      });
      triggerBlobDownload(fileName, blob);
      addToast({
        type: "success",
        title: "Đã tải tập tin xuống",
        message: `Tệp ${fileName} đã được tải về thiết bị.`,
      });
    } catch (err) {
      addToast({
        type: "error",
        title: "Tải tệp thất bại",
        message: err?.message || "Không thể tạo tập tin.",
      });
    }
  };

  return (
    <div className="space-y-4">
      {/* Sub-tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E5E9F0]">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setSubTab("approvals")}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-semibold border-b-2 transition-colors ${
              subTab === "approvals"
                ? "border-[#2563EB] text-[#2563EB]"
                : "border-transparent text-[#6B7280] hover:text-[#1F2937]"
            }`}
          >
            <ClipboardCheck className="w-3.5 h-3.5" />
            Danh sách phê duyệt ({evidences.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab("logs")}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-semibold border-b-2 transition-colors ${
              subTab === "logs"
                ? "border-[#2563EB] text-[#2563EB]"
                : "border-transparent text-[#6B7280] hover:text-[#1F2937]"
            }`}
          >
            <History className="w-3.5 h-3.5" />
            Nhật ký kiểm toán ({logs.length})
          </button>
        </div>

        <button
          type="button"
          onClick={loadWorkspace}
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 mb-1 text-xs font-medium text-[#6B7280] hover:text-[#1F2937] rounded-lg hover:bg-[#F5F7FA]"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          Làm mới
        </button>
      </div>

      {subTab === "approvals" && (
        <div className="space-y-3">
          {/* Bộ lọc trạng thái & tìm kiếm */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-1.5 flex-wrap">
              {STATUS_FILTERS.map((f) => (
                <button
                  key={f.key}
                  type="button"
                  onClick={() => setStatusFilter(f.key)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                    statusFilter === f.key
                      ? "bg-[#EAF1FF] text-[#2563EB] border-[#BFDBFE]"
                      : "bg-white text-[#6B7280] border-[#E5E9F0] hover:bg-[#F5F7FA] hover:text-[#1F2937]"
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            <div className="relative w-full sm:w-64">
              <Search className="w-3.5 h-3.5 text-[#9CA3AF] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
                placeholder="Tìm mã MC, tên hoặc người phụ trách..."
                className="w-full h-8 pl-8 pr-3 text-xs bg-[#F5F7FA] border border-[#E5E9F0] rounded-lg focus:outline-none focus:bg-white focus:border-[#2563EB]"
              />
            </div>
          </div>

          {loading ? (
            <SkeletonRows rows={6} />
          ) : error ? (
            <ErrorState message={error} onRetry={loadWorkspace} />
          ) : evidences.length === 0 ? (
            <EmptyState
              title="Không có hồ sơ minh chứng phù hợp"
              description="Thử thay đổi bộ lọc trạng thái hoặc từ khóa tìm kiếm để xem các minh chứng khác."
              actionLabel="Đặt lại bộ lọc"
              onAction={() => {
                setStatusFilter("ALL");
                setSearchText("");
              }}
            />
          ) : (
            <div className="overflow-x-auto border border-[#E5E9F0] rounded-xl">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-[#F5F7FA] border-b border-[#E5E9F0] text-xs font-semibold text-[#6B7280]">
                    <th className="py-2.5 px-3">Mã MC</th>
                    <th className="py-2.5 px-3">Tên minh chứng</th>
                    <th className="py-2.5 px-3">Phụ trách</th>
                    <th className="py-2.5 px-3">Phiên bản</th>
                    <th className="py-2.5 px-3">Trạng thái</th>
                    <th className="py-2.5 px-3 text-right">Thao tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E9F0] text-xs">
                  {evidences.map((ev) => {
                    const latest = ev.versions[0];
                    return (
                      <tr key={ev.id} className="hover:bg-[#F5F7FA]/60 transition-colors">
                        <td className="py-3 px-3 whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => handleOpenInEditor(ev.id)}
                            className="font-mono font-bold text-[#2563EB] hover:underline"
                          >
                            {ev.code}
                          </button>
                        </td>
                        <td className="py-3 px-3 max-w-md">
                          <p className="font-medium text-[#1F2937] line-clamp-2">
                            {ev.title}
                          </p>
                          {ev.status === "REJECTED" && ev.rejectReason && (
                            <p className="text-[11px] text-[#DC2626] mt-0.5 line-clamp-1">
                              Lý do trả lại: {ev.rejectReason}
                            </p>
                          )}
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap text-[#374151]">
                          {ev.assigneeName}
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap font-mono text-[#374151]">
                          {latest ? `v${latest.versionNo}` : "—"}
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap">
                          <StatusBadge status={ev.status} />
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap">
                          <div className="flex items-center justify-end gap-1.5">
                            {latest && (
                              <button
                                type="button"
                                onClick={() =>
                                  setPreviewTarget({ evidence: ev, version: latest })
                                }
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[#1F2937] bg-white border border-[#E5E9F0] hover:bg-[#F5F7FA]"
                              >
                                <Eye className="w-3 h-3" />
                                Xem
                              </button>
                            )}
                            {canSubmit && ev.status === "DRAFT" && latest && (
                              <button
                                type="button"
                                onClick={() => handleSubmit(ev)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8]"
                              >
                                <Send className="w-3 h-3" />
                                Gửi duyệt
                              </button>
                            )}
                            {ev.status === "SUBMITTED" && (
                              <>
                                {canApprove && (
                                  <button
                                    type="button"
                                    onClick={() => handleApprove(ev)}
                                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md font-semibold text-white bg-[#16A34A] hover:bg-[#15803D]"
                                  >
                                    <CheckCircle2 className="w-3 h-3" />
                                    Phê duyệt
                                  </button>
                                )}
                                {canReject && (
                                  <button
                                    type="button"
                                    onClick={() => handleReject(ev)}
                                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md font-medium text-[#DC2626] bg-white border border-[#FECACA] hover:bg-[#FEF2F2]"
                                  >
                                    <XCircle className="w-3 h-3" />
                                    Trả lại
                                  </button>
                                )}
                              </>
                            )}
                            {canReplace && ev.status === "APPROVED" && ev.versions.length > 0 && (
                              <button
                                type="button"
                                onClick={() => handleReplace(ev)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md font-medium text-[#DC2626] bg-white border border-[#FECACA] hover:bg-[#FEF2F2]"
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

      {subTab === "logs" && (
        <div>
          {loading ? (
            <SkeletonRows rows={5} />
          ) : error ? (
            <ErrorState message={error} onRetry={loadWorkspace} />
          ) : logs.length === 0 ? (
            <EmptyState
              title="Chưa có nhật ký kiểm toán"
              description="Mọi thao tác tạo từ mẫu, biên tập, tải lên, gửi duyệt, phê duyệt, trả lại và thay thế sẽ được ghi nhận tại đây."
            />
          ) : (
            <div className="overflow-x-auto border border-[#E5E9F0] rounded-xl">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-[#F5F7FA] border-b border-[#E5E9F0] text-xs font-semibold text-[#6B7280]">
                    <th className="py-2.5 px-3">Thời điểm</th>
                    <th className="py-2.5 px-3">Mã MC</th>
                    <th className="py-2.5 px-3">Thao tác</th>
                    <th className="py-2.5 px-3">Người thực hiện</th>
                    <th className="py-2.5 px-3">Chi tiết thay đổi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E9F0] text-xs">
                  {logs.map((item) => (
                    <tr key={item.id} className="hover:bg-[#F5F7FA]/60">
                      <td className="py-3 px-3 text-[#6B7280] tabular-nums whitespace-nowrap">
                        {formatDateTime(item.createdAt)}
                      </td>
                      <td className="py-3 px-3 font-mono font-semibold text-[#2563EB] whitespace-nowrap">
                        {item.evidenceCode}
                      </td>
                      <td className="py-3 px-3 font-medium text-[#1F2937] whitespace-nowrap">
                        {item.actionLabel}
                      </td>
                      <td className="py-3 px-3 text-[#374151] whitespace-nowrap">
                        {item.actorName}
                      </td>
                      <td className="py-3 px-3 font-mono text-[11px] text-[#6B7280] max-w-md truncate">
                        {JSON.stringify(item.newValues)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      <PreviewDrawer
        open={Boolean(previewTarget)}
        evidence={previewTarget?.evidence}
        version={previewTarget?.version}
        onClose={() => setPreviewTarget(null)}
        onDownload={handleDownloadPreview}
      />
    </div>
  );
}

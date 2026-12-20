import { apiClient, isMockApiEnabled, isRequestCanceled } from "./client";
import { CONTEXT_DATA } from "../mock/context";
import { INITIAL_EVIDENCES, MOCK_TEMPLATES } from "../mock/evidenceData";
import {
  findTreeEvidenceById,
  findTreeLocationByEvidenceId,
  getEvidenceTreeForSet,
} from "../mock/evidenceTree";
import { buildExportBlob } from "../utils/documentExport";
import {
  buildEvidenceMetaPayload,
  buildFolderContextFromEvidence,
  persistGeneratedVersionToPhysicalStorage,
  saveFileToPhysicalStorage,
  saveMetadataToPhysicalStorage,
} from "./physicalStorageApi";

// Lưu trữ nhị phân thực tế của các tệp người dùng tải lên từ máy (chế độ mock/static)
const uploadedFileBlobs = new Map();
// Các mã minh chứng tạo mới từ giao diện Tải lên để hiển thị trực tiếp trong cấu trúc cây thư mục
let customTreeEvidences = [];

async function computeRealSha256(file, fallbackSeed) {
  if (
    file instanceof Blob &&
    typeof crypto !== "undefined" &&
    crypto.subtle &&
    typeof file.arrayBuffer === "function"
  ) {
    try {
      const buf = await file.arrayBuffer();
      const digest = await crypto.subtle.digest("SHA-256", buf);
      return Array.from(new Uint8Array(digest))
        .map((b) => b.toString(16).padStart(2, "0"))
        .join("");
    } catch {
      // Fallback sang pseudo hash khi môi trường không hỗ trợ Web Crypto
    }
  }
  return computePseudoSha256(fallbackSeed);
}

export function hasUploadedBlob(versionId) {
  return Boolean(versionId && uploadedFileBlobs.has(versionId));
}

export function getUploadedBlob(versionId) {
  return versionId ? uploadedFileBlobs.get(versionId) || null : null;
}

export function findEvidenceTreeLocation(evidenceId) {
  const custom = customTreeEvidences.find((item) => item.node.id === evidenceId);
  if (custom) {
    const standards = getEvidenceTreeForSet(custom.standardSetId);
    const std = standards.find((s) => s.id === custom.standardId);
    const crit = std?.criteria.find((c) => c.id === custom.criterionId);
    return {
      standardSetId: custom.standardSetId,
      standard: std || { id: custom.standardId, code: custom.standardCode || "", name: "" },
      criterion: crit || { id: custom.criterionId, code: custom.node.criterion_code || "", name: "" },
      evidence: custom.node,
    };
  }
  return findTreeLocationByEvidenceId(evidenceId);
}

/**
 * Tạo một thư mục mã minh chứng mới trong Tiêu chí được chọn để tải tệp từ ngoài vào.
 */
export function createEvidenceNodeInMock({
  standardSetId = "ssv-moet-2025",
  programId = "prg-cntt-ud",
  criterionId,
  code,
  title,
  assigneeName = "Nguyễn Minh Anh",
}) {
  const standards = getEvidenceTreeForSet(standardSetId);
  let targetStd = null;
  let targetCrit = null;
  for (const std of standards) {
    const foundCrit = std.criteria.find((c) => c.id === criterionId);
    if (foundCrit) {
      targetStd = std;
      targetCrit = foundCrit;
      break;
    }
  }
  if (!targetStd || !targetCrit) {
    throw new Error("Không tìm thấy Tiêu chí đích trong cây thư mục.");
  }

  const cleanCode = String(code || "").trim();
  const cleanTitle = String(title || "").trim();
  if (!cleanCode) throw new Error("Vui lòng nhập mã minh chứng.");
  if (!cleanTitle) throw new Error("Vui lòng nhập tên minh chứng.");

  const existingCustom = customTreeEvidences.find(
    (item) =>
      item.standardSetId === standardSetId &&
      item.node.code.toLowerCase() === cleanCode.toLowerCase()
  );
  const existingTree = targetCrit.evidences.find(
    (e) => e.code.toLowerCase() === cleanCode.toLowerCase()
  );
  if (existingCustom || existingTree) {
    throw new Error(`Mã minh chứng "${cleanCode}" đã tồn tại trong bộ chuẩn.`);
  }

  const id = `ev-custom-${Date.now()}-${Math.random().toString(16).slice(2, 6)}`;
  const nowIso = new Date().toISOString();
  const node = {
    id,
    code: cleanCode,
    title: cleanTitle,
    assignee_name: assigneeName,
    status: "EMPTY",
    criterion_code: targetCrit.code,
    isCustom: true,
  };

  customTreeEvidences = [
    ...customTreeEvidences,
    {
      standardSetId,
      standardId: targetStd.id,
      standardCode: targetStd.code,
      criterionId: targetCrit.id,
      node,
    },
  ];

  const base = {
    id,
    code: cleanCode,
    title: cleanTitle,
    programId,
    standardSetId,
    standardId: targetStd.id,
    standardCode: targetStd.code,
    criterionId: targetCrit.id,
    criterionCode: targetCrit.code,
    requirementCode: `YC-${targetCrit.code}`,
    isMandatory: true,
    assigneeName,
    orgUnitName: "Khoa Công nghệ Thông tin",
    status: "EMPTY",
    updatedAt: nowIso,
    currentVersionId: null,
    rejectReason: null,
    versions: [],
  };
  const created = {
    ...base,
    ...buildDefaultMetadata(base),
  };
  mockEvidences = [created, ...mockEvidences];

  appendAudit({
    action: "CREATE_EVIDENCE",
    actionLabel: "Tạo mã minh chứng mới trong cây",
    evidenceCode: cleanCode,
    actorName: assigneeName,
    oldValues: {},
    newValues: {
      standard: targetStd.code,
      criterion: targetCrit.code,
      title: cleanTitle,
    },
  });

  void saveMetadataToPhysicalStorage(created, {
    standardSetId,
    standard: targetStd,
    criterion: targetCrit,
    evidence: node,
  });

  return {
    evidence: structuredClone(created),
    standard: targetStd,
    criterion: targetCrit,
    node,
  };
}

/**
 * @typedef {"EMPTY" | "DRAFT" | "SUBMITTED" | "APPROVED" | "REJECTED" | "SUPERSEDED"} EvidenceStatus
 */

/**
 * @typedef {Object} EvidenceTreeNode
 * @property {string} id
 * @property {string} code
 * @property {string} title
 * @property {EvidenceStatus} status
 * @property {string} [criterion_code]
 * @property {string} [assignee_name]
 * @property {string} [assigneeName]
 */

/**
 * @typedef {Object} CriterionTreeNode
 * @property {string} id
 * @property {string} code
 * @property {string} name
 * @property {EvidenceTreeNode[]} evidences
 */

/**
 * @typedef {Object} StandardTreeNode
 * @property {string} id
 * @property {string} code
 * @property {string} name
 * @property {CriterionTreeNode[]} criteria
 */

/**
 * @typedef {Object} EvidenceVersionItem
 * @property {string} id
 * @property {number} versionNo
 * @property {string} languageCode
 * @property {EvidenceStatus} status
 * @property {string} [statusLabel]
 * @property {"TEMPLATE" | "UPLOAD" | "EDITOR" | "RESTORE" | string} source
 * @property {boolean} [isCurrent]
 * @property {string} fileName
 * @property {string} [mimeType]
 * @property {number} sizeBytes
 * @property {string} sha256
 * @property {string} createdBy
 * @property {string} createdAt
 * @property {string} [changeNote]
 * @property {string} [contentPreview]
 * @property {string | null} [docxDownloadUrl]
 * @property {string | null} [pdfDownloadUrl]
 * @property {string | null} [previewUrl]
 * @property {number | null} [formatScore]
 * @property {string | null} [formatGrade]
 * @property {string | null} [ruleSetVersion]
 * @property {string | null} [currentRuleSetVersion]
 * @property {Record<string, any> | null} [formatCheck]
 * @property {Array<Record<string, any>>} [duplicates]
 */

/**
 * @typedef {Object} EvidenceItem
 * @property {string} id
 * @property {string} code
 * @property {string} title
 * @property {string} [programId]
 * @property {string} [standardSetId]
 * @property {string} [standardId]
 * @property {string} [standardCode]
 * @property {string} [criterionId]
 * @property {string} criterionCode
 * @property {string} [requirementCode]
 * @property {string} [requirementId]
 * @property {boolean} [isMandatory]
 * @property {boolean} [hasPrimaryLink]
 * @property {string} assigneeName
 * @property {string} [orgUnitName]
 * @property {EvidenceStatus} status
 * @property {string} [updatedAt]
 * @property {string | null} [submittedAt]
 * @property {string | null} [currentVersionId]
 * @property {string | null} [approvalEventId]
 * @property {string | null} [rejectReason]
 * @property {string | null} [dueDate]
 * @property {{ code: string, description: string, isMandatory: boolean }} [requirement]
 * @property {Array<{ id: string, requirementCode: string, targetLabel: string, isPrimary: boolean }>} [links]
 * @property {{ code: string, title: string, level: string }} [aunMapping]
 * @property {{ editorName: string, startedAt: string } | null} [remoteLock]
 * @property {EvidenceVersionItem[]} versions
 * @property {Array<Record<string, any>>} [approvalHistory]
 */

/**
 * @typedef {Object} TemplateItem
 * @property {string} id
 * @property {string} code
 * @property {string} name
 * @property {string} status
 * @property {string} requirementCode
 * @property {string} [updatedAt]
 * @property {string} [templateBody]
 */

/**
 * @typedef {Object} EditorConfigResponse
 * @property {Record<string, any>} document
 * @property {Record<string, any>} editorConfig
 * @property {string} [documentServerUrl]
 * @property {string} [token]
 * @property {string} [session_id]
 */

/**
 * @typedef {Object} AuditLogItem
 * @property {string} id
 * @property {string} action
 * @property {string} actionLabel
 * @property {string} evidenceCode
 * @property {number} [versionNo]
 * @property {string} actorName
 * @property {string} createdAt
 * @property {Record<string, any>} oldValues
 * @property {Record<string, any>} newValues
 */

/**
 * @typedef {Object} SignerProfileItem
 * @property {string} ho_ten
 * @property {string} chuc_vu
 * @property {string | null} [quyen_han_mac_dinh]
 */

/**
 * @typedef {Object} DraftingUnitItem
 * @property {string} ma_vt
 * @property {string} ten
 */

/**
 * @typedef {Object} InstitutionProfileData
 * @property {string} ten_co_quan_chu_quan
 * @property {string} ten_co_quan
 * @property {string} ky_hieu_co_quan
 * @property {string} dia_danh
 * @property {string} dia_chi
 * @property {string} email
 * @property {string} website
 * @property {string} dien_thoai
 * @property {string} fax
 * @property {SignerProfileItem[]} danh_sach_nguoi_ky
 * @property {DraftingUnitItem[]} danh_sach_don_vi_soan
 * @property {Record<string, string[]>} noi_nhan_mac_dinh
 * @property {string} [source]
 * @property {string | null} [program_id]
 */

/**
 * @typedef {Object} NextNumberSuggestion
 * @property {string} doc_type
 * @property {number} year
 * @property {number} suggested_number
 * @property {string} so
 * @property {string} ky_hieu
 * @property {string} so_ky_hieu
 * @property {string} ky_hieu_co_quan
 * @property {string} rule_set_version
 */

/**
 * @typedef {Object} ApiCallOptions
 * @property {AbortSignal} [signal]
 */

const ENRICHED_TEMPLATES = MOCK_TEMPLATES.map((tpl, idx) => ({
  ...tpl,
  updatedAt: [
    "2026-12-01T09:00:00+07:00",
    "2026-11-24T14:30:00+07:00",
    "2026-12-05T10:15:00+07:00",
    "2026-11-18T16:00:00+07:00",
  ][idx % 4],
  extraFields: [
    { key: "decisionNo", label: "Số quyết định / văn bản", defaultValue: `10${idx + 1}/QĐ-ĐHCNTT` },
    { key: "signerName", label: "Người ký ban hành", defaultValue: "GS.TS Nguyễn Văn Hiệu" },
  ],
  templateBody:
    "CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM\nĐộc lập - Tự do - Hạnh phúc\n\nSố: {{ decision_no }}\nMã minh chứng: {{ evidence_code }}\n\n{{ title }}\n\nChương trình đào tạo: {{ program_name }}\nTiêu chí đánh giá: Tiêu chí {{ criterion_code }}\nNgày ban hành: {{ issued_date }}\nNgười phụ trách tổng hợp: {{ assignee_name }}\nNgười ký ban hành: {{ signer_name }}\n\nNội dung chính: Hồ sơ minh chứng phục vụ đánh giá chất lượng chương trình đào tạo theo Thông tư 04/2025/TT-BGDĐT và tiêu chuẩn AUN-QA v4.0.",
}));

function buildDefaultMetadata(ev) {
  const stdNum = String(ev.criterionCode || "1.1").split(".")[0] || "1";
  const isOverdue = ev.id === "ev-1" || ev.id === "ev-4" || ev.status === "REJECTED";
  const missingPrimary = ev.id === "ev-8" || ev.id === "ev-5";
  return {
    standardId: `std-H-${stdNum}`,
    standardCode: `TC ${stdNum}`,
    criterionId: `crit-H-${stdNum}-${String(ev.criterionCode || "1.1").split(".")[1] || "1"}`,
    dueDate: isOverdue ? "2026-12-10" : "2026-12-30",
    hasPrimaryLink: !missingPrimary,
    requirement: {
      code: ev.requirementCode || `YC-${ev.criterionCode || "1.1"}`,
      description: `Cung cấp văn bản ban hành chính thức, biên bản rà soát và minh chứng thực thi cho Tiêu chí ${ev.criterionCode || "1.1"} theo Thông tư 04/2025.`,
      isMandatory: ev.isMandatory !== false,
    },
    links: [
      {
        id: `lnk-${ev.id}-1`,
        requirementCode: ev.requirementCode || `YC-${ev.criterionCode || "1.1"}`,
        targetLabel: `Tiêu chí ${ev.criterionCode || "1.1"} — Yêu cầu chính`,
        isPrimary: !missingPrimary,
      },
      {
        id: `lnk-${ev.id}-2`,
        requirementCode: `YC-TH-${stdNum}`,
        targetLabel: `Hồ sơ dùng chung Tiêu chuẩn ${stdNum}`,
        isPrimary: false,
      },
    ],
    aunMapping: {
      code: `AUN ${ev.criterionCode || "1.1"}`,
      title: `AUN-QA v4.0 Criterion ${ev.criterionCode || "1.1"} — Quality Assurance Alignment`,
      level: "Tương thích trực tiếp",
    },
    remoteLock:
      ev.id === "ev-2"
        ? {
            editorName: "Trần Quốc Bảo",
            startedAt: "2026-12-17T09:42:00+07:00",
          }
        : null,
    submittedAt: ev.updatedAt || "2026-12-16T10:30:00+07:00",
    approvalHistory: [
      {
        id: `ah-${ev.id}-1`,
        action: "SUBMIT",
        actionLabel: "Gửi phê duyệt",
        actorName: ev.assigneeName,
        createdAt: ev.updatedAt || "2026-12-15T09:00:00+07:00",
        versionNo: ev.versions?.[0]?.versionNo || 1,
        note: "Hoàn thiện hồ sơ minh chứng và gửi tổ kiểm định xem xét.",
      },
      ...(ev.status === "APPROVED"
        ? [
            {
              id: `ah-${ev.id}-2`,
              action: "APPROVE",
              actionLabel: "Phê duyệt phiên bản",
              actorName: "PGS.TS Lê Minh Hoàng",
              createdAt: ev.updatedAt || "2026-12-16T14:20:00+07:00",
              versionNo: ev.versions?.[0]?.versionNo || 1,
              note: "Hồ sơ đầy đủ chữ ký, thống nhất đặt làm bản hiện hành.",
            },
          ]
        : []),
      ...(ev.status === "REJECTED"
        ? [
            {
              id: `ah-${ev.id}-2`,
              action: "REJECT",
              actionLabel: "Trả lại hồ sơ",
              actorName: "PGS.TS Lê Minh Hoàng",
              createdAt: ev.updatedAt || "2026-12-15T15:22:00+07:00",
              versionNo: ev.versions?.[0]?.versionNo || 1,
              note: ev.rejectReason || "Cần bổ sung bảng đối chiếu tín chỉ tự chọn.",
            },
          ]
        : []),
    ],
  };
}

let mockEvidences = structuredClone(INITIAL_EVIDENCES).map((ev) => ({
  ...ev,
  ...buildDefaultMetadata(ev),
}));

const EXTRA_INITIAL_LOGS = [
  {
    id: "log-seed-1",
    action: "APPROVE",
    actionLabel: "Phê duyệt phiên bản",
    evidenceCode: "H1.01.02.01",
    versionNo: 1,
    actorName: "PGS.TS Lê Minh Hoàng",
    createdAt: "2026-12-14T11:20:00+07:00",
    oldValues: { status: "SUBMITTED", version_no: 1, current_version_id: null },
    newValues: { status: "APPROVED", version_no: 1, current_version_id: "ver-3-1" },
  },
  {
    id: "log-seed-2",
    action: "REJECT",
    actionLabel: "Trả lại hồ sơ",
    evidenceCode: "H2.02.01.01",
    versionNo: 1,
    actorName: "PGS.TS Lê Minh Hoàng",
    createdAt: "2026-12-15T15:22:00+07:00",
    oldValues: { status: "SUBMITTED", version_no: 1 },
    newValues: {
      status: "REJECTED",
      version_no: 1,
      reason: "Thiếu bảng đối chiếu tín chỉ tự chọn ở trang 14 và chưa cập nhật bản dịch tiếng Anh.",
    },
  },
  {
    id: "log-seed-3",
    action: "SUBMIT",
    actionLabel: "Gửi phê duyệt",
    evidenceCode: "H1.01.01.02",
    versionNo: 1,
    actorName: "Trần Quốc Bảo",
    createdAt: "2026-12-16T16:45:00+07:00",
    oldValues: { status: "DRAFT", version_no: 1 },
    newValues: { status: "SUBMITTED", version_no: 1 },
  },
  {
    id: "log-seed-4",
    action: "EDIT_SAVE",
    actionLabel: "Lưu phiên bản từ biên tập",
    evidenceCode: "H1.01.01.01",
    versionNo: 2,
    actorName: "Nguyễn Minh Anh",
    createdAt: "2026-12-17T09:15:00+07:00",
    oldValues: { base_version_no: 1, status: "APPROVED" },
    newValues: { version_no: 2, status: "DRAFT", source: "EDITOR" },
  },
  {
    id: "log-seed-5",
    action: "GENERATE_FROM_TEMPLATE",
    actionLabel: "Tạo Word + PDF từ mẫu",
    evidenceCode: "H5.05.01.01",
    versionNo: 1,
    actorName: "Lê Thị Kim Ngân",
    createdAt: "2026-12-17T08:10:00+07:00",
    oldValues: { previous_version_no: null },
    newValues: { version_no: 1, template_code: "BM-MC-04", status: "DRAFT" },
  },
  {
    id: "log-seed-6",
    action: "UPLOAD_EVIDENCE",
    actionLabel: "Tải lên tập tin ngoài",
    evidenceCode: "H8.08.01.01",
    versionNo: 1,
    actorName: "Vũ Hoàng Nam",
    createdAt: "2026-12-17T07:45:00+07:00",
    oldValues: { previous_version_no: null },
    newValues: { version_no: 1, file_name: "H8.08.01.01_v1.docx", language_code: "vi" },
  },
  {
    id: "log-seed-7",
    action: "DOWNLOAD",
    actionLabel: "Tải xuống tập tin",
    evidenceCode: "H4.04.01.01",
    versionNo: 1,
    actorName: "ThS. Trần Thu Trang",
    createdAt: "2026-12-16T13:10:00+07:00",
    oldValues: {},
    newValues: { version_no: 1, format: "pdf", file_name: "H4.04.01.01_v1.pdf" },
  },
  {
    id: "log-seed-8",
    action: "REPLACE",
    actionLabel: "Thay thế hồ sơ hiện hành",
    evidenceCode: "H6.06.01.01",
    versionNo: 1,
    actorName: "Quản trị hệ thống",
    createdAt: "2026-12-12T10:35:00+07:00",
    oldValues: { old_version_no: 0, status: "SUPERSEDED" },
    newValues: {
      new_version_no: 1,
      status: "APPROVED",
      reason: "Cập nhật danh sách giảng viên HK1 2026-2027",
    },
  },
];

let mockAuditLogs = structuredClone(EXTRA_INITIAL_LOGS);
let mockActiveSessions = {};

function createAbortError() {
  const err = new Error("Request aborted");
  err.name = "AbortError";
  return err;
}

function throwIfAborted(signal) {
  if (signal?.aborted) {
    throw createAbortError();
  }
}

function delay(ms = 160, signal) {
  if (signal?.aborted) return Promise.reject(createAbortError());
  return new Promise((resolve, reject) => {
    const timer = window.setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    function onAbort() {
      window.clearTimeout(timer);
      reject(createAbortError());
    }
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

export function computePseudoSha256(seed) {
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return hash.toString(16).padStart(8, "0").repeat(8).slice(0, 64);
}

function appendAudit(entry) {
  mockAuditLogs = [
    {
      id: `log-${Date.now()}-${Math.random().toString(16).slice(2, 6)}`,
      createdAt: new Date().toISOString(),
      ...entry,
    },
    ...mockAuditLogs,
  ];
}

/**
 * Chuẩn hóa 1 dòng phiên bản từ API Django REST sang cấu trúc UI.
 * @param {Record<string, any>} row
 * @returns {EvidenceVersionItem}
 */
export function normalizeVersionRow(row) {
  const report = row.formatCheck ?? row.format_check_json ?? null;
  const rawScore =
    row.formatScore ??
    row.format_score ??
    report?.total_score ??
    report?.score ??
    null;
  const formatScore =
    rawScore !== null && rawScore !== undefined && !Number.isNaN(Number(rawScore))
      ? Number(rawScore)
      : null;
  return {
    id: row.id || row.version_id,
    versionNo: row.versionNo ?? row.version_no ?? 1,
    languageCode: row.languageCode ?? row.language_code ?? "vi",
    status: row.status || "DRAFT",
    statusLabel: row.statusLabel ?? row.status_label,
    source: row.source || "UPLOAD",
    isCurrent: Boolean(row.isCurrent ?? row.is_current),
    fileName: row.fileName ?? row.original_name ?? `version_v${row.version_no ?? 1}.docx`,
    mimeType: row.mimeType ?? row.mime_type,
    sizeBytes: row.sizeBytes ?? row.size_bytes ?? 0,
    sha256: row.sha256 ?? row.file_sha256 ?? "",
    createdBy: row.createdBy ?? row.created_by_name ?? "Hệ thống",
    createdAt: row.createdAt ?? row.created_at ?? new Date().toISOString(),
    changeNote: row.changeNote ?? row.change_note ?? "",
    contentPreview: row.contentPreview ?? row.content_preview ?? "",
    docxDownloadUrl: row.docxDownloadUrl ?? row.docx_download_url ?? null,
    pdfDownloadUrl: row.pdfDownloadUrl ?? row.pdf_download_url ?? null,
    previewUrl: row.previewUrl ?? row.preview_url ?? null,
    formatScore,
    formatGrade: row.formatGrade ?? row.format_grade ?? report?.grade ?? null,
    ruleSetVersion:
      row.ruleSetVersion ?? row.rule_set_version ?? report?.rule_set_version ?? null,
    currentRuleSetVersion:
      row.currentRuleSetVersion ?? row.current_rule_set_version ?? null,
    formatCheck: report,
    nd30Draft: row.nd30Draft ?? row.nd30_draft ?? null,
    duplicates: row.duplicates || [],
  };
}

/**
 * Chuẩn hóa 1 đối tượng minh chứng từ API Django REST sang cấu trúc UI.
 * @param {Record<string, any>} row
 * @returns {EvidenceItem}
 */
export function normalizeEvidenceItem(row) {
  let versions = Array.isArray(row.versions) ? row.versions.map(normalizeVersionRow) : [];
  if (versions.length === 0 && (row.latest_version_id || row.current_version_id)) {
    const fallbackVerId = row.latest_version_id || row.current_version_id;
    versions = [
      normalizeVersionRow({
        id: fallbackVerId,
        version_no: row.latest_version_no ?? 1,
        language_code: "vi",
        status: row.status || "DRAFT",
        original_name: `${row.code || "evidence"}_v${row.latest_version_no ?? 1}.docx`,
        created_by_name: row.assignee_name || "",
        created_at: row.updated_at || new Date().toISOString(),
        format_score: row.format_score ?? null,
        format_check_json: row.format_check_json ?? null,
      }),
    ];
  }
  const currentVersion = versions.find((v) => v.isCurrent);
  const base = {
    id: row.id,
    code: row.code,
    title: row.title,
    programId: row.programId ?? row.program_id,
    standardSetId: row.standardSetId ?? row.standard_set_version_id,
    standardId: row.standardId ?? row.standard_id,
    standardCode: row.standardCode ?? row.standard_code,
    criterionId: row.criterionId ?? row.criterion_id,
    criterionCode: row.criterionCode ?? row.criterion_code ?? "1.1",
    requirementCode: row.requirementCode ?? row.requirement_code,
    requirementId: row.requirementId ?? row.requirement_id,
    isMandatory: row.isMandatory ?? row.is_mandatory ?? true,
    hasPrimaryLink: row.hasPrimaryLink ?? row.has_primary_link ?? true,
    assigneeName: row.assigneeName ?? row.assignee_name ?? "Chưa phân công",
    orgUnitName: row.orgUnitName ?? row.org_unit_name ?? "",
    status: row.status || versions[0]?.status || "EMPTY",
    updatedAt: row.updatedAt ?? row.updated_at ?? versions[0]?.createdAt ?? null,
    submittedAt: row.submittedAt ?? row.submitted_at ?? row.updatedAt ?? row.updated_at ?? null,
    currentVersionId: row.currentVersionId ?? row.current_version_id ?? currentVersion?.id ?? null,
    approvalEventId: row.approvalEventId ?? row.approval_event_id ?? null,
    rejectReason: row.rejectReason ?? row.reject_reason ?? null,
    dueDate: row.dueDate ?? row.due_date ?? null,
    requirement: row.requirement,
    links: row.links,
    aunMapping: row.aunMapping ?? row.aun_mapping,
    remoteLock: row.remoteLock ?? row.remote_lock ?? null,
    formatScore: row.formatScore ?? row.format_score ?? versions[0]?.formatScore ?? null,
    formatCheck: row.formatCheck ?? row.format_check_json ?? versions[0]?.formatCheck ?? null,
    versions,
    approvalHistory: row.approvalHistory ?? row.approval_history ?? [],
  };
  return {
    ...buildDefaultMetadata(base),
    ...base,
    versions,
  };
}

function triggerFileBlobDownload(filename, blobOrText) {
  const blob =
    blobOrText instanceof Blob
      ? blobOrText
      : new Blob([blobOrText], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

export { isRequestCanceled };

/**
 * Lấy cây phân cấp ngữ cảnh (Cấp → Ngành → Chương trình → Bộ tiêu chuẩn).
 * @param {ApiCallOptions} [options]
 * @returns {Promise<typeof CONTEXT_DATA>}
 */
export async function fetchContextHierarchy(options = {}) {
  if (!isMockApiEnabled()) {
    const { data } = await apiClient.get("/api/context/hierarchy/", {
      signal: options.signal,
    });
    return data;
  }
  await delay(60, options.signal);
  return CONTEXT_DATA;
}

function ensureMockEvidence(
  treeNode,
  standardSetId = "ssv-moet-2025",
  programId = "prg-cntt-ud"
) {
  const existing = mockEvidences.find((ev) => ev.id === treeNode.id);
  if (existing) return existing;

  const hasInitialFile = treeNode.status !== "EMPTY";
  const nowIso = new Date().toISOString();
  const verId = `ver-${treeNode.id}-1`;
  const base = {
    id: treeNode.id,
    code: treeNode.code,
    title: treeNode.title,
    programId,
    standardSetId,
    criterionCode: treeNode.criterion_code || "1.1",
    requirementCode: `YC-${treeNode.criterion_code || "1.1"}`,
    isMandatory: true,
    assigneeName: treeNode.assignee_name,
    orgUnitName: "Khoa Công nghệ Thông tin",
    status: treeNode.status,
    updatedAt: nowIso,
    currentVersionId: treeNode.status === "APPROVED" ? verId : null,
    rejectReason:
      treeNode.status === "REJECTED"
        ? "Cần bổ sung minh chứng đối chiếu theo yêu cầu Tiêu chí kiểm định."
        : null,
    versions: hasInitialFile
      ? [
          {
            id: verId,
            versionNo: 1,
            languageCode: "vi",
            status: treeNode.status,
            source: "TEMPLATE",
            fileName: `${treeNode.code}_v1.docx`,
            mimeType:
              "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            sizeBytes: 184320,
            sha256: computePseudoSha256(`${treeNode.id}:1`),
            createdBy: treeNode.assignee_name,
            createdAt: nowIso,
            changeNote: "Khởi tạo hồ sơ minh chứng",
            contentPreview: `MINH CHỨNG KIỂM ĐỊNH — ${treeNode.code}\nTên minh chứng: ${treeNode.title}\nTiêu chí: ${treeNode.criterion_code || "1.1"}\nNgười phụ trách: ${treeNode.assignee_name}\n\nĐiều 1. Nội dung minh chứng ban hành kèm hồ sơ tự đánh giá.\nĐiều 2. Lưu trữ bản điện tử và bản giấy tại kho Khoa.`,
          },
        ]
      : [],
  };

  const created = {
    ...base,
    ...buildDefaultMetadata(base),
  };
  mockEvidences = [...mockEvidences, created];
  return created;
}

/**
 * GET /api/evidences/tree/?standard_set_version_id=&program_id=
 * Lấy cây minh chứng theo Tiêu chuẩn -> Tiêu chí -> Minh chứng.
 * @param {Object} params
 * @param {string} [params.standardSetId]
 * @param {string} [params.programId]
 * @param {string} [params.status]
 * @param {string} [params.q]
 * @param {boolean} [params.simulateError]
 * @param {ApiCallOptions} [options]
 * @returns {Promise<StandardTreeNode[]>}
 */
export async function fetchEvidenceTree(
  { standardSetId, programId, status, q, simulateError = false } = {},
  options = {}
) {
  if (!isMockApiEnabled()) {
    const { data } = await apiClient.get("/api/evidences/tree/", {
      params: {
        standard_set_version_id: standardSetId || undefined,
        program_id: programId || undefined,
        status: status && status !== "ALL" ? status : undefined,
        q: q || undefined,
      },
      signal: options.signal,
    });
    return Array.isArray(data) ? data : data?.standards || [];
  }

  await delay(120, options.signal);
  throwIfAborted(options.signal);
  if (simulateError) {
    throw new Error("Không thể kết nối máy chủ QEMS để tải cây minh chứng.");
  }
  const resolvedSetId = standardSetId || "ssv-moet-2025";
  const standards = getEvidenceTreeForSet(resolvedSetId);
  return standards.map((std) => ({
    ...std,
    criteria: std.criteria.map((crit) => {
      const addedNodes = customTreeEvidences
        .filter(
          (entry) =>
            entry.standardSetId === resolvedSetId && entry.criterionId === crit.id
        )
        .map((entry) => entry.node);
      const mergedEvidences = [...crit.evidences, ...addedNodes];
      return {
        ...crit,
        evidences: mergedEvidences.map((item) => {
          const live = mockEvidences.find((ev) => ev.id === item.id);
          if (!live) {
            return {
              ...item,
              versions: [],
              fileCount: 0,
              uploadedCount: 0,
              hasUploaded: false,
            };
          }
          const lightVersions = (live.versions || []).map((v) => ({
            id: v.id,
            versionNo: v.versionNo,
            fileName: v.fileName,
            mimeType: v.mimeType,
            sizeBytes: v.sizeBytes,
            source: v.source,
            status: v.status,
            languageCode: v.languageCode,
            createdAt: v.createdAt,
            createdBy: v.createdBy,
            isUploadedBinary: uploadedFileBlobs.has(v.id),
          }));
          const uploadedCount = lightVersions.filter((v) => v.source === "UPLOAD").length;
          return {
            ...item,
            title: live.title,
            assignee_name: live.assigneeName,
            status: live.status,
            versions: lightVersions,
            fileCount: lightVersions.length,
            uploadedCount,
            hasUploaded: uploadedCount > 0,
          };
        }),
      };
    }),
  }));
}

/**
 * GET /api/evidences/?program_id=&major_id=&standard_set_version_id=&q=
 * Lấy danh sách minh chứng phẳng cho bảng Phê duyệt & Log và tìm kiếm nhanh.
 * @param {Object} [params]
 * @param {string} [params.programId]
 * @param {string} [params.majorId]
 * @param {string} [params.standardSetId]
 * @param {string} [params.q]
 * @param {string} [params.status]
 * @param {boolean} [params.simulateError]
 * @param {ApiCallOptions} [options]
 * @returns {Promise<EvidenceItem[]>}
 */
export async function fetchEvidences(
  { programId, majorId, standardSetId, status, q, simulateError = false } = {},
  options = {}
) {
  if (!isMockApiEnabled()) {
    const { data } = await apiClient.get("/api/evidences/", {
      params: {
        program_id: programId || undefined,
        major_id: majorId || undefined,
        standard_set_version_id: standardSetId || undefined,
        status: status && status !== "ALL" ? status : undefined,
        q: q || undefined,
      },
      signal: options.signal,
    });
    const list = Array.isArray(data) ? data : data?.results || [];
    return list.map(normalizeEvidenceItem);
  }

  await delay(140, options.signal);
  throwIfAborted(options.signal);
  if (simulateError) {
    throw new Error("Không thể tải danh sách minh chứng. Vui lòng thử lại.");
  }
  const treeNodes = getEvidenceTreeForSet(standardSetId).flatMap((s) =>
    s.criteria.flatMap((c) => c.evidences)
  );
  let rows = treeNodes.map((node) => ensureMockEvidence(node, standardSetId, programId));
  if (status && status !== "ALL") {
    rows = rows.filter((ev) => ev.status === status);
  }
  if (q && q.trim()) {
    const term = q.trim().toLowerCase();
    rows = rows.filter(
      (ev) =>
        ev.code.toLowerCase().includes(term) ||
        ev.title.toLowerCase().includes(term) ||
        ev.assigneeName.toLowerCase().includes(term)
    );
  }
  return structuredClone(rows);
}

/**
 * GET /api/evidences/<id>/versions/
 * Lấy danh sách phiên bản của một minh chứng.
 * @param {string} evidenceId
 * @param {Object} [params]
 * @param {string} [params.languageCode]
 * @param {ApiCallOptions} [options]
 * @returns {Promise<EvidenceVersionItem[]>}
 */
export async function fetchEvidenceVersions(evidenceId, params = {}, options = {}) {
  if (!isMockApiEnabled()) {
    const { data } = await apiClient.get(`/api/evidences/${evidenceId}/versions/`, {
      params: {
        language_code: params.languageCode || undefined,
      },
      signal: options.signal,
    });
    const list = Array.isArray(data) ? data : data?.versions || [];
    return list.map(normalizeVersionRow);
  }

  await delay(90, options.signal);
  throwIfAborted(options.signal);
  const found =
    mockEvidences.find((ev) => ev.id === evidenceId) ||
    (() => {
      const node = findTreeEvidenceById(evidenceId);
      return node ? ensureMockEvidence(node) : null;
    })();
  if (!found) return [];
  const versions = found.versions || [];
  return structuredClone(
    params.languageCode
      ? versions.filter((v) => v.languageCode === params.languageCode)
      : versions
  );
}

/**
 * Lấy chi tiết minh chứng kèm danh sách phiên bản từ `GET /api/evidences/<id>/versions/`.
 * @param {string} evidenceId
 * @param {ApiCallOptions} [options]
 * @returns {Promise<EvidenceItem | null>}
 */
export async function fetchEvidenceById(evidenceId, options = {}) {
  if (!isMockApiEnabled()) {
    const versions = await fetchEvidenceVersions(evidenceId, {}, options);
    const { data } = await apiClient.get("/api/evidences/", {
      params: { q: undefined },
      signal: options.signal,
    });
    const list = Array.isArray(data) ? data : data?.results || [];
    const matched = list.find((item) => String(item.id) === String(evidenceId));
    const currentVer = versions.find((v) => v.isCurrent);
    if (matched) {
      return normalizeEvidenceItem({
        ...matched,
        versions,
        current_version_id: matched.current_version_id ?? currentVer?.id ?? null,
      });
    }
    return normalizeEvidenceItem({
      id: evidenceId,
      code: evidenceId,
      title: "Hồ sơ minh chứng",
      versions,
      current_version_id: currentVer?.id ?? null,
    });
  }

  await delay(90, options.signal);
  throwIfAborted(options.signal);
  let found = mockEvidences.find((ev) => ev.id === evidenceId);
  if (!found) {
    const node = findTreeEvidenceById(evidenceId);
    if (node) {
      found = ensureMockEvidence(node);
    }
  }
  return found ? structuredClone(found) : null;
}

/**
 * Lấy danh sách biểu mẫu Word (APPROVED).
 * @param {ApiCallOptions} [options]
 * @returns {Promise<TemplateItem[]>}
 */
export async function fetchTemplates(options = {}) {
  if (!isMockApiEnabled()) {
    const { data } = await apiClient.get("/templates/", {
      signal: options.signal,
    });
    return data;
  }
  await delay(80, options.signal);
  return structuredClone(ENRICHED_TEMPLATES);
}

/**
 * Gắn liên kết chính (`is_primary`) cho yêu cầu minh chứng bắt buộc.
 * @param {Object} params
 * @param {string} params.evidenceId
 * @param {string} [params.linkId]
 * @param {string} [params.actorName]
 * @param {ApiCallOptions} [options]
 * @returns {Promise<EvidenceItem>}
 */
export async function setPrimaryLink({ evidenceId, linkId, actorName }, options = {}) {
  if (!isMockApiEnabled()) {
    const { data } = await apiClient.post(
      `/api/evidences/${evidenceId}/primary-link/`,
      { link_id: linkId },
      { signal: options.signal }
    );
    return normalizeEvidenceItem(data);
  }
  await delay(180, options.signal);
  const ev = mockEvidences.find((item) => item.id === evidenceId);
  if (!ev) throw new Error("Không tìm thấy minh chứng.");
  ev.hasPrimaryLink = true;
  ev.links = (ev.links || []).map((lnk, idx) => ({
    ...lnk,
    isPrimary: linkId ? lnk.id === linkId : idx === 0,
  }));
  appendAudit({
    action: "SET_PRIMARY_LINK",
    actionLabel: "Gắn liên kết chính (is_primary)",
    evidenceCode: ev.code,
    actorName,
    oldValues: { has_primary_link: false },
    newValues: { has_primary_link: true },
  });
  return structuredClone(ev);
}

/**
 * POST /api/evidences/generate/
 * Tạo cặp tệp Word + PDF từ biểu mẫu đã duyệt và ngữ cảnh nhập liệu.
 * @param {Object} params
 * @param {string} params.evidenceId
 * @param {string} [params.requirementId]
 * @param {string} [params.templateId]
 * @param {Record<string, any>} params.context
 * @param {string} [params.actorName]
 * @param {boolean} [params.simulatePdfError]
 * @param {(stage: "DOCX" | "PDF") => void} [params.onStage]
 * @param {ApiCallOptions} [options]
 * @returns {Promise<{ evidence?: EvidenceItem, version: EvidenceVersionItem }>}
 */
export async function generateFromTemplate(
  {
    evidenceId,
    requirementId,
    templateId,
    context,
    actorName,
    simulatePdfError = false,
    onStage,
  },
  options = {}
) {
  if (!isMockApiEnabled()) {
    onStage?.("DOCX");
    const { data } = await apiClient.post(
      "/api/evidences/generate/",
      {
        evidence_id: evidenceId,
        requirement_id: requirementId || context?.requirementId || evidenceId,
        template_id: templateId,
        context,
      },
      { signal: options.signal }
    );
    onStage?.("PDF");
    return {
      version: normalizeVersionRow({
        id: data.version_id,
        version_no: data.version_no,
        language_code: data.language_code,
        status: data.status,
        source: "TEMPLATE",
        original_name: `${data.evidence_code || "evidence"}_v${data.version_no}.docx`,
        docx_download_url: data.docx_download_url,
        pdf_download_url: data.pdf_download_url,
      }),
    };
  }

  const ev = mockEvidences.find((item) => item.id === evidenceId);
  if (!ev) throw new Error("Không tìm thấy minh chứng để sinh từ mẫu.");
  const tpl = ENRICHED_TEMPLATES.find((t) => t.id === templateId) || ENRICHED_TEMPLATES[0];

  onStage?.("DOCX");
  await delay(650, options.signal);

  onStage?.("PDF");
  await delay(700, options.signal);
  if (simulatePdfError) {
    appendAudit({
      action: "GENERATE_PDF_FAILED",
      actionLabel: "Lỗi chuyển PDF (LibreOffice)",
      evidenceCode: ev.code,
      actorName,
      oldValues: { template_code: tpl.code },
      newValues: { error: "LibreOffice headless conversion failed", version_created: false },
    });
    throw new Error(
      "Chuyển đổi PDF thất bại (LibreOffice headless gặp lỗi). Không tạo phiên bản mới."
    );
  }

  const nextNo = (ev.versions[0]?.versionNo || 0) + 1;
  const nowIso = new Date().toISOString();
  const renderedText = tpl.templateBody
    .replaceAll("{{ decision_no }}", context.decisionNo || "101/QĐ-ĐHCNTT")
    .replaceAll("{{ evidence_code }}", context.evidenceCode || ev.code)
    .replaceAll("{{ title }}", context.title || ev.title)
    .replaceAll("{{ program_name }}", context.programName || "CNTT Ứng dụng")
    .replaceAll("{{ criterion_code }}", context.criterionCode || ev.criterionCode)
    .replaceAll("{{ issued_date }}", context.issuedDate || nowIso.slice(0, 10))
    .replaceAll("{{ assignee_name }}", context.assigneeName || ev.assigneeName)
    .replaceAll("{{ signer_name }}", context.signerName || "GS.TS Nguyễn Văn Hiệu");

  const newVer = {
    id: `ver-${ev.id}-${nextNo}-${Date.now()}`,
    versionNo: nextNo,
    languageCode: "vi",
    status: "DRAFT",
    source: "TEMPLATE",
    fileName: `${context.evidenceCode || ev.code}_v${nextNo}.docx`,
    mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    sizeBytes: 174200 + nextNo * 4096,
    sha256: computePseudoSha256(`${ev.id}:${nextNo}:${renderedText}`),
    createdBy: actorName,
    createdAt: nowIso,
    changeNote: `Sinh DOCX + PDF từ mẫu ${tpl.code}`,
    contentPreview: renderedText,
  };
  ev.versions = [newVer, ...ev.versions];
  ev.status = "DRAFT";
  ev.updatedAt = nowIso;

  appendAudit({
    action: "GENERATE_FROM_TEMPLATE",
    actionLabel: "Tạo Word + PDF từ mẫu",
    evidenceCode: ev.code,
    actorName,
    oldValues: { previous_version_no: nextNo > 1 ? nextNo - 1 : null },
    newValues: { version_no: nextNo, template_code: tpl.code, status: "DRAFT" },
  });
  void persistGeneratedVersionToPhysicalStorage({
    evidence: ev,
    version: newVer,
    includePdf: true,
  });

  return { evidence: structuredClone(ev), version: newVer };
}

/**
 * POST /api/evidences/<id>/upload/
 * Tải lên tập tin ngoài (.docx hoặc .pdf) qua multipart/form-data.
 * @param {Object} params
 * @param {string} params.evidenceId
 * @param {File} [params.file]
 * @param {string} params.fileName
 * @param {number} [params.fileSize]
 * @param {string | null} [params.forcedSha256]
 * @param {string} [params.languageCode]
 * @param {string} [params.changeNote]
 * @param {string} [params.actorName]
 * @param {ApiCallOptions} [options]
 * @returns {Promise<{ evidence?: EvidenceItem, version: EvidenceVersionItem, duplicateOfVersionNo: number | null }>}
 */
export async function uploadExternalFile(
  {
    evidenceId,
    file,
    fileName,
    fileSize,
    forcedSha256,
    languageCode = "vi",
    changeNote = "",
    actorName,
  },
  options = {}
) {
  if (!isMockApiEnabled()) {
    const form = new FormData();
    if (file instanceof File || file instanceof Blob) {
      form.append("file", file, fileName || file.name);
    }
    form.append("language_code", languageCode);
    form.append("change_note", changeNote);
    const { data } = await apiClient.post(`/api/evidences/${evidenceId}/upload/`, form, {
      headers: { "Content-Type": "multipart/form-data" },
      signal: options.signal,
    });
    return {
      version: normalizeVersionRow(data),
      duplicateOfVersionNo: data.duplicate_of_version_no ?? null,
    };
  }

  await delay(420, options.signal);
  const lower = (fileName || "").toLowerCase();
  if (lower.endsWith(".docm")) {
    throw new Error("Hệ thống từ chối tập tin chứa macro (.docm) theo chính sách bảo mật.");
  }
  if (!lower.endsWith(".docx") && !lower.endsWith(".pdf")) {
    throw new Error("Chỉ chấp nhận định dạng tập tin .docx hoặc .pdf.");
  }
  if ((fileSize || 0) > 50 * 1024 * 1024) {
    throw new Error("Dung lượng tập tin vượt quá giới hạn tối đa 50 MB.");
  }
  let ev = mockEvidences.find((item) => item.id === evidenceId);
  const loc = findEvidenceTreeLocation(evidenceId);
  if (!ev && loc?.evidence) {
    ev = ensureMockEvidence(loc.evidence, loc.standardSetId);
  }
  if (!ev) throw new Error("Không tìm thấy minh chứng đích.");

  const sha256 =
    forcedSha256 ||
    (await computeRealSha256(file, `${fileName}:${fileSize}:${Date.now()}`));
  const duplicateVer = (ev.versions || []).find((v) => v.sha256 === sha256) || null;

  const nextNo = (ev.versions?.[0]?.versionNo || 0) + 1;
  const nowIso = new Date().toISOString();
  const isPdf = lower.endsWith(".pdf");
  const verId = `ver-${ev.id}-${nextNo}-${Date.now()}`;
  const actualSize =
    file instanceof Blob && file.size > 0 ? file.size : fileSize || 204800;

  if (file instanceof Blob) {
    uploadedFileBlobs.set(verId, file);
  }

  const newVer = {
    id: verId,
    versionNo: nextNo,
    languageCode: languageCode || "vi",
    status: "DRAFT",
    source: "UPLOAD",
    fileName,
    mimeType: isPdf
      ? "application/pdf"
      : "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    sizeBytes: actualSize,
    sha256,
    createdBy: actorName,
    createdAt: nowIso,
    changeNote: changeNote || `Tải lên tập tin ngoài (${fileName})`,
    contentPreview: `Tập tin tải lên ngoài: ${fileName}\nNgôn ngữ: ${(languageCode || "vi").toUpperCase()}\nSHA-256: ${sha256}\nGhi chú: ${changeNote || "Không có"}`,
    isUploadedBinary: file instanceof Blob,
  };
  ev.versions = [newVer, ...(ev.versions || [])];
  if (ev.status === "EMPTY" || ev.status === "REJECTED") {
    ev.status = "DRAFT";
  }
  ev.updatedAt = nowIso;

  appendAudit({
    action: "UPLOAD_EVIDENCE",
    actionLabel: "Tải lên tập tin ngoài",
    evidenceCode: ev.code,
    actorName,
    oldValues: { previous_version_no: nextNo > 1 ? nextNo - 1 : null },
    newValues: {
      version_no: nextNo,
      file_name: fileName,
      language_code: newVer.languageCode,
      duplicate_of: duplicateVer ? `v${duplicateVer.versionNo}` : null,
    },
  });
  if (file instanceof Blob) {
    void saveFileToPhysicalStorage({
      evidence: ev,
      version: newVer,
      fileName,
      blob: file,
      treeLoc: loc,
    });
  } else {
    void saveMetadataToPhysicalStorage(ev, loc);
  }

  return {
    evidence: structuredClone(ev),
    version: newVer,
    duplicateOfVersionNo: duplicateVer ? duplicateVer.versionNo : null,
    standardId: loc?.standard?.id || ev.standardId || null,
    criterionId: loc?.criterion?.id || ev.criterionId || null,
  };
}

/**
 * GET /api/evidence-versions/<id>/editor-config/
 * Lấy cấu hình phiên biên tập OnlyOffice kèm JWT và document.key.
 * Trả HTTP 409 nếu có người khác đang giữ khóa phiên biên tập.
 * @param {string} versionId
 * @param {ApiCallOptions} [options]
 * @returns {Promise<EditorConfigResponse>}
 */
export async function fetchEditorConfig(versionId, options = {}) {
  if (!isMockApiEnabled()) {
    const { data } = await apiClient.get(
      `/api/evidence-versions/${versionId}/editor-config/`,
      { signal: options.signal }
    );
    return data;
  }

  await delay(120, options.signal);
  throwIfAborted(options.signal);
  return {
    document: {
      fileType: "docx",
      key: `mock-${versionId}`,
      title: `${versionId}.docx`,
    },
    editorConfig: {
      mode: "edit",
      lang: "vi",
    },
  };
}

/**
 * GET /api/evidence-versions/<id>/download/?format=docx|pdf
 * Tải xuống tệp DOCX hoặc PDF của phiên bản minh chứng.
 * @param {Object} params
 * @param {string} params.versionId
 * @param {"docx" | "pdf"} [params.format]
 * @param {string} [params.fileName]
 * @param {string} [params.evidenceCode]
 * @param {number} [params.versionNo]
 * @param {string} [params.contentPreview]
 * @param {string} [params.sha256]
 * @param {string} [params.title]
 * @param {string} [params.languageCode]
 * @param {string} [params.actorName]
 * @param {Record<string, any> | null} [params.nd30Draft]
 * @param {ApiCallOptions} [options]
 * @returns {Promise<{ fileName: string, blob: Blob }>}
 */
export async function downloadEvidenceVersion(
  {
    versionId,
    format = "docx",
    fileName,
    evidenceCode,
    versionNo,
    contentPreview,
    sha256,
    title,
    languageCode = "vi",
    actorName,
    nd30Draft = null,
  },
  options = {}
) {
  const ext = format === "pdf" ? "pdf" : "docx";
  const resolvedName =
    fileName || `${evidenceCode || "minh_chung"}_v${versionNo || 1}.${ext}`;

  if (!isMockApiEnabled()) {
    const { data } = await apiClient.get(`/api/evidence-versions/${versionId}/download/`, {
      params: { format: ext },
      responseType: "blob",
      signal: options.signal,
    });
    const blob = data instanceof Blob ? data : new Blob([data]);
    triggerFileBlobDownload(resolvedName, blob);
    return { fileName: resolvedName, blob };
  }

  await delay(100, options.signal);
  // Nếu phiên bản là tệp gốc do người dùng tải lên từ máy, trả về đúng nhị phân gốc
  const rawUploaded = versionId ? uploadedFileBlobs.get(versionId) : null;
  let blob;
  if (rawUploaded instanceof Blob) {
    blob = rawUploaded;
  } else {
    let resolvedDraft = nd30Draft;
    if (!resolvedDraft && versionId) {
      for (const ev of mockEvidences) {
        const matched = ev.versions?.find((v) => v.id === versionId);
        if (matched?.nd30Draft) {
          resolvedDraft = matched.nd30Draft;
          break;
        }
      }
    }
    blob = await buildExportBlob({
      format: ext,
      draft: resolvedDraft,
      contentText: contentPreview,
      title,
      evidenceCode,
      versionNo,
      languageCode,
      sha256,
    });
  }
  triggerFileBlobDownload(resolvedName, blob);
  if (evidenceCode) {
    appendAudit({
      action: "DOWNLOAD",
      actionLabel: "Tải xuống tập tin",
      evidenceCode,
      versionNo,
      actorName,
      oldValues: {},
      newValues: { version_no: versionNo, format: ext, file_name: resolvedName },
    });
  }
  return { fileName: resolvedName, blob };
}

/**
 * GET /api/evidence-versions/<id>/preview/
 * Lấy luồng PDF xem trước inline cho ngăn Drawer xem trước.
 * @param {string} versionId
 * @param {ApiCallOptions} [options]
 * @returns {Promise<{ blobUrl: string | null, contentText?: string }>}
 */
export async function previewEvidenceVersion(versionId, options = {}) {
  if (!isMockApiEnabled()) {
    const { data } = await apiClient.get(`/api/evidence-versions/${versionId}/preview/`, {
      responseType: "blob",
      signal: options.signal,
    });
    const blob = data instanceof Blob ? data : new Blob([data], { type: "application/pdf" });
    return { blobUrl: URL.createObjectURL(blob) };
  }

  await delay(80, options.signal);
  const uploadedBlob = versionId ? uploadedFileBlobs.get(versionId) : null;
  if (uploadedBlob instanceof Blob) {
    const isPdf =
      uploadedBlob.type === "application/pdf" ||
      (uploadedBlob.name || "").toLowerCase().endsWith(".pdf");
    if (isPdf) {
      const pdfBlob =
        uploadedBlob.type === "application/pdf"
          ? uploadedBlob
          : new Blob([uploadedBlob], { type: "application/pdf" });
      return {
        blobUrl: URL.createObjectURL(pdfBlob),
        mimeType: "application/pdf",
        isUploadedBinary: true,
      };
    }
    return {
      blobUrl: null,
      mimeType:
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      isUploadedBinary: true,
    };
  }
  for (const ev of mockEvidences) {
    const ver = ev.versions?.find((v) => v.id === versionId);
    if (ver) {
      return {
        blobUrl: null,
        contentText: ver.contentPreview || `${ev.code} — ${ev.title}`,
      };
    }
  }
  return { blobUrl: null, contentText: "" };
}

export async function toggleRemoteEditLock(
  { evidenceId, editorName = "Trần Quốc Bảo" },
  options = {}
) {
  await delay(120, options.signal);
  const ev = mockEvidences.find((item) => item.id === evidenceId);
  if (!ev) throw new Error("Không tìm thấy minh chứng.");
  ev.remoteLock = ev.remoteLock
    ? null
    : {
        editorName,
        startedAt: new Date().toISOString(),
      };
  return structuredClone(ev);
}

/**
 * Mở phiên biên tập (edit session) cho phiên bản DOCX.
 * @param {Object} params
 * @param {string} params.evidenceId
 * @param {string} params.versionId
 * @param {string} [params.actorName]
 * @param {ApiCallOptions} [options]
 */
export async function openEditSession(
  { evidenceId, versionId, actorName },
  options = {}
) {
  if (!isMockApiEnabled()) {
    const { data } = await apiClient.post(
      `/api/evidence-versions/${versionId}/edit-sessions/`,
      {},
      { signal: options.signal }
    );
    return data;
  }
  await delay(160, options.signal);
  const ev = mockEvidences.find((item) => item.id === evidenceId);
  if (ev?.remoteLock && ev.remoteLock.editorName !== actorName) {
    throw new Error(`Đang được ${ev.remoteLock.editorName} chỉnh sửa (HTTP 409).`);
  }
  const existing = mockActiveSessions[versionId];
  if (existing && existing.editorName !== actorName) {
    throw new Error(`Đang được ${existing.editorName} chỉnh sửa (HTTP 409).`);
  }
  const session = {
    id: `sess-${Date.now()}`,
    evidenceId,
    versionId,
    editorName: actorName,
    status: "OPENED",
    startedAt: new Date().toISOString(),
  };
  mockActiveSessions[versionId] = session;
  appendAudit({
    action: "OPEN_EDIT_SESSION",
    actionLabel: "Mở phiên biên tập OnlyOffice",
    evidenceCode: ev?.code || evidenceId,
    actorName,
    oldValues: {},
    newValues: { session_status: "OPENED", version_id: versionId },
  });
  return session;
}

/**
 * Lưu phiên bản mới từ trình biên tập OnlyOffice.
 * @param {Object} params
 * @param {string} params.evidenceId
 * @param {string} params.baseVersionId
 * @param {string} params.contentText
 * @param {string} [params.changeNote]
 * @param {string} [params.actorName]
 * @param {boolean} [params.simulateError]
 * @param {ApiCallOptions} [options]
 */
export async function saveEditorVersion(
  {
    evidenceId,
    baseVersionId,
    contentText,
    changeNote,
    actorName,
    simulateError = false,
  },
  options = {}
) {
  if (!isMockApiEnabled()) {
    const { data } = await apiClient.post(
      `/onlyoffice/callback/${baseVersionId}/`,
      {
        status: 2,
        contentText,
      },
      { signal: options.signal }
    );
    return data;
  }
  // Độ trễ xác nhận kho lưu trữ 1,5 giây theo yêu cầu
  await delay(1500, options.signal);

  if (simulateError) {
    throw new Error(
      "Máy chủ lưu trữ không phản hồi xác nhận SHA-256 (HTTP 502). Dữ liệu chưa được lưu vào kho."
    );
  }

  const ev = mockEvidences.find((item) => item.id === evidenceId);
  if (!ev) throw new Error("Không tìm thấy minh chứng.");
  const nextNo = (ev.versions[0]?.versionNo || 0) + 1;
  const nowIso = new Date().toISOString();
  const newVer = {
    id: `ver-${ev.id}-${nextNo}-${Date.now()}`,
    versionNo: nextNo,
    languageCode: "vi",
    status: "DRAFT",
    source: "EDITOR",
    fileName: `${ev.code}_v${nextNo}.docx`,
    mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    sizeBytes: Math.max(120000, contentText.length * 420),
    sha256: computePseudoSha256(`${contentText}:${nowIso}`),
    createdBy: actorName,
    createdAt: nowIso,
    changeNote: changeNote || "Lưu phiên bản mới từ trình biên tập OnlyOffice",
    contentPreview: contentText,
  };
  ev.versions = [newVer, ...ev.versions];
  ev.status = "DRAFT";
  ev.updatedAt = nowIso;
  delete mockActiveSessions[baseVersionId];

  appendAudit({
    action: "EDIT_SAVE",
    actionLabel: "Lưu phiên bản từ biên tập",
    evidenceCode: ev.code,
    versionNo: nextNo,
    actorName,
    oldValues: { base_version_id: baseVersionId },
    newValues: { version_no: nextNo, status: "DRAFT" },
  });
  void persistGeneratedVersionToPhysicalStorage({
    evidence: ev,
    version: newVer,
    includePdf: false,
  });

  return { evidence: structuredClone(ev), version: newVer };
}

/**
 * Hủy phiên biên tập không lưu (ABORTED).
 * @param {Object} params
 * @param {string} [params.evidenceCode]
 * @param {string} [params.sessionId]
 * @param {string} params.versionId
 * @param {string} [params.actorName]
 * @param {ApiCallOptions} [options]
 */
export async function abortEditSession(
  { evidenceCode, sessionId, versionId, actorName },
  options = {}
) {
  if (!isMockApiEnabled()) {
    const { data } = await apiClient.post(
      `/api/edit-sessions/${sessionId || versionId}/abort/`,
      {},
      { signal: options.signal }
    );
    return data;
  }
  await delay(150, options.signal);
  delete mockActiveSessions[versionId];
  appendAudit({
    action: "ABORT_EDIT_SESSION",
    actionLabel: "Đóng không lưu (ABORTED)",
    evidenceCode,
    actorName,
    oldValues: { session_status: "OPENED" },
    newValues: { session_status: "ABORTED" },
  });
  return { status: "ABORTED" };
}

/**
 * Khôi phục từ phiên bản cũ thành bản nháp mới.
 * @param {Object} params
 * @param {string} params.evidenceId
 * @param {string} params.sourceVersionId
 * @param {string} [params.actorName]
 * @param {ApiCallOptions} [options]
 */
export async function restoreVersion(
  { evidenceId, sourceVersionId, actorName },
  options = {}
) {
  if (!isMockApiEnabled()) {
    const { data } = await apiClient.post(
      `/api/evidence-versions/${sourceVersionId}/restore/`,
      {},
      { signal: options.signal }
    );
    return { version: normalizeVersionRow(data) };
  }
  await delay(200, options.signal);
  const ev = mockEvidences.find((item) => item.id === evidenceId);
  if (!ev) throw new Error("Không tìm thấy minh chứng.");
  const src = ev.versions.find((v) => v.id === sourceVersionId);
  if (!src) throw new Error("Không tìm thấy phiên bản nguồn.");
  const nextNo = (ev.versions[0]?.versionNo || 0) + 1;
  const nowIso = new Date().toISOString();
  const restored = {
    ...src,
    id: `ver-${ev.id}-${nextNo}-${Date.now()}`,
    versionNo: nextNo,
    status: "DRAFT",
    source: "RESTORE",
    createdBy: actorName,
    createdAt: nowIso,
    changeNote: `Khôi phục từ phiên bản v${src.versionNo}`,
  };
  ev.versions = [restored, ...ev.versions];
  ev.status = "DRAFT";
  ev.updatedAt = nowIso;

  appendAudit({
    action: "RESTORE_VERSION",
    actionLabel: "Khôi phục phiên bản",
    evidenceCode: ev.code,
    actorName,
    oldValues: { source_version_no: src.versionNo },
    newValues: { version_no: nextNo, status: "DRAFT", source: "RESTORE" },
  });
  void persistGeneratedVersionToPhysicalStorage({
    evidence: ev,
    version: restored,
    fileBlob: uploadedFileBlobs.get(src.id) || null,
    includePdf: false,
  });

  return { evidence: structuredClone(ev), version: restored };
}

/**
 * So sánh song song hai phiên bản.
 * @param {Object} params
 * @param {string} params.evidenceId
 * @param {string} params.versionAId
 * @param {string} params.versionBId
 * @param {ApiCallOptions} [options]
 */
export async function compareVersions(
  { evidenceId, versionAId, versionBId },
  options = {}
) {
  if (!isMockApiEnabled()) {
    const { data } = await apiClient.get("/api/evidence-versions/compare/", {
      params: { a: versionAId, b: versionBId },
      signal: options.signal,
    });
    const normA = normalizeVersionRow(data.version_a || {});
    const normB = normalizeVersionRow(data.version_b || {});
    const [older, newer] = normA.versionNo <= normB.versionNo ? [normA, normB] : [normB, normA];
    const diffLines = Array.isArray(data.text_diff?.lines) ? data.text_diff.lines : [];
    const leftRows = [];
    const rightRows = [];
    for (const line of diffLines) {
      if (line.startsWith("---") || line.startsWith("+++") || line.startsWith("@@")) continue;
      if (line.startsWith("-")) {
        leftRows.push({ text: line.slice(1), kind: "removed" });
      } else if (line.startsWith("+")) {
        rightRows.push({ text: line.slice(1), kind: "added" });
      } else {
        const clean = line.startsWith(" ") ? line.slice(1) : line;
        leftRows.push({ text: clean, kind: "same" });
        rightRows.push({ text: clean, kind: "same" });
      }
    }
    const scoreDiff =
      older.formatScore !== null && newer.formatScore !== null
        ? newer.formatScore - older.formatScore
        : data.score_diff ?? null;
    return {
      older,
      newer,
      scoreDiff,
      leftRows,
      rightRows,
      textDiff: data.text_diff || null,
    };
  }
  await delay(140, options.signal);
  const ev = mockEvidences.find((item) => item.id === evidenceId);
  if (!ev) throw new Error("Không tìm thấy minh chứng.");
  const verA = ev.versions.find((v) => v.id === versionAId);
  const verB = ev.versions.find((v) => v.id === versionBId);
  if (!verA || !verB) throw new Error("Cần chọn đủ 2 phiên bản hợp lệ để so sánh.");

  const [older, newer] = verA.versionNo <= verB.versionNo ? [verA, verB] : [verB, verA];
  const oldLines = (older.contentPreview || "")
    .split("\n")
    .filter((l) => l.trim().length > 0);
  const newLines = (newer.contentPreview || "")
    .split("\n")
    .filter((l) => l.trim().length > 0);

  const oldSet = new Set(oldLines);
  const newSet = new Set(newLines);

  const leftRows = oldLines.map((line) => ({
    text: line,
    kind: newSet.has(line) ? "same" : "removed",
  }));
  const rightRows = newLines.map((line) => ({
    text: line,
    kind: oldSet.has(line) ? "same" : "added",
  }));

  const scoreDiff =
    older.formatScore !== null &&
    older.formatScore !== undefined &&
    newer.formatScore !== null &&
    newer.formatScore !== undefined
      ? Number(newer.formatScore) - Number(older.formatScore)
      : null;

  return {
    older: structuredClone(older),
    newer: structuredClone(newer),
    scoreDiff,
    leftRows,
    rightRows,
  };
}

let mockSubmitGateConfig = {
  mode: "warn",
  min_score: 75,
  min_reason_length: 10,
};

export function setMockSubmitGateConfig(nextGate) {
  mockSubmitGateConfig = {
    ...mockSubmitGateConfig,
    ...(nextGate || {}),
  };
}

export function evaluateSubmitGateForVersion(version, submitGateCfg = mockSubmitGateConfig) {
  const mode = String(submitGateCfg?.mode || "warn").toLowerCase();
  const minScore = Number(submitGateCfg?.min_score ?? 75);
  const minReasonLength = Number(submitGateCfg?.min_reason_length ?? 10);
  if (mode === "off" || !version) {
    return {
      mode,
      minScore,
      minReasonLength,
      triggered: false,
      blocked: false,
      score: version?.formatScore ?? null,
      errorCount: 0,
    };
  }
  const report = version.formatCheck ?? version.format_check_json ?? null;
  const rawScore = version.formatScore ?? version.format_score ?? report?.total_score ?? report?.score ?? null;
  const score = rawScore !== null && rawScore !== undefined ? Number(rawScore) : null;
  const errorCount = Number(
    report?.counts?.error ??
      (Array.isArray(report?.issues)
        ? report.issues.filter((i) => i?.severity === "error").length
        : 0)
  );
  const belowThreshold = score !== null && score < minScore;
  const hasErrors = errorCount > 0;
  return {
    mode,
    minScore,
    minReasonLength,
    score,
    errorCount,
    blocked: mode === "block" && hasErrors,
    triggered: mode === "warn" && (belowThreshold || hasErrors),
  };
}

/**
 * POST /api/evidence-versions/<id>/submit/
 * Gửi một phiên bản đang soạn lên hàng chờ phê duyệt.
 * @param {Object} params
 * @param {string} params.evidenceId
 * @param {string} params.versionId
 * @param {string} [params.comment]
 * @param {string} [params.actorName]
 * @param {ApiCallOptions} [options]
 * @returns {Promise<EvidenceItem | Record<string, any>>}
 */
export async function submitForApproval(
  { evidenceId, versionId, comment, actorName },
  options = {}
) {
  if (!isMockApiEnabled()) {
    const { data } = await apiClient.post(
      `/api/evidence-versions/${versionId}/submit/`,
      comment ? { comment } : {},
      { signal: options.signal }
    );
    return data;
  }

  await delay(200, options.signal);
  const ev = mockEvidences.find((item) => item.id === evidenceId);
  if (!ev) throw new Error("Không tìm thấy minh chứng.");
  if (ev.requirement?.isMandatory && !ev.hasPrimaryLink) {
    throw new Error("Yêu cầu bắt buộc chưa có liên kết chính (is_primary).");
  }
  const ver = ev.versions.find((v) => v.id === versionId) || ev.versions[0];
  if (!ver) throw new Error("Minh chứng chưa có tập tin để gửi phê duyệt.");
  if (ver.status !== "DRAFT") {
    throw new Error("Chỉ được gửi duyệt phiên bản ở trạng thái Đang soạn.");
  }

  const gateEval = evaluateSubmitGateForVersion(ver, mockSubmitGateConfig);
  const cleanComment = String(comment || "").trim();
  if (gateEval.blocked) {
    throw new Error(
      `Phiên bản v${ver.versionNo} còn ${gateEval.errorCount} lỗi thể thức mức 'error'; chế độ block không cho phép gửi duyệt (409).`
    );
  }
  if (gateEval.triggered && cleanComment.length < gateEval.minReasonLength) {
    throw new Error(
      `Điểm thể thức chưa đạt ngưỡng (${gateEval.minScore}) hoặc còn lỗi mức error; vui lòng nhập lý do tối thiểu ${gateEval.minReasonLength} ký tự.`
    );
  }

  ver.status = "SUBMITTED";
  ev.status = "SUBMITTED";
  ev.submittedAt = new Date().toISOString();
  ev.updatedAt = ev.submittedAt;
  ev.approvalHistory = [
    {
      id: `ah-${Date.now()}`,
      action: "SUBMIT",
      actionLabel: "Gửi phê duyệt",
      actorName,
      createdAt: ev.submittedAt,
      versionNo: ver.versionNo,
      note: cleanComment || "Gửi phiên bản lên hàng chờ phê duyệt.",
    },
    ...(ev.approvalHistory || []),
  ];

  appendAudit({
    action: "SUBMIT",
    actionLabel: "Gửi phê duyệt",
    evidenceCode: ev.code,
    versionNo: ver.versionNo,
    actorName,
    oldValues: { status: "DRAFT", version_no: ver.versionNo },
    newValues: {
      status: "SUBMITTED",
      version_no: ver.versionNo,
      submit_gate: {
        mode: gateEval.mode,
        triggered: gateEval.triggered,
        format_score: gateEval.score,
        error_count: gateEval.errorCount,
        reason: cleanComment || null,
      },
    },
  });
  void saveMetadataToPhysicalStorage(ev);
  return structuredClone(ev);
}

/**
 * POST /api/approval-events/<id>/approve/
 * Phê duyệt hồ sơ minh chứng đang chờ duyệt.
 * @param {Object} params
 * @param {string} [params.evidenceId]
 * @param {string} [params.approvalEventId]
 * @param {string} [params.versionId]
 * @param {string} [params.comment]
 * @param {string} [params.actorName]
 * @param {ApiCallOptions} [options]
 * @returns {Promise<EvidenceItem | Record<string, any>>}
 */
export async function approveEvidence(
  { evidenceId, approvalEventId, versionId, comment, actorName },
  options = {}
) {
  if (!isMockApiEnabled()) {
    const targetId = approvalEventId || versionId;
    const { data } = await apiClient.post(
      `/api/approval-events/${targetId}/approve/`,
      comment ? { comment } : {},
      { signal: options.signal }
    );
    return data;
  }

  await delay(180, options.signal);
  const ev = mockEvidences.find((item) => item.id === evidenceId);
  if (!ev) throw new Error("Không tìm thấy minh chứng.");
  const ver = ev.versions.find((v) => v.id === versionId) || ev.versions[0];
  if (!ver) throw new Error("Không tìm thấy phiên bản cần duyệt.");
  const prevCurrent = ev.currentVersionId;
  const nowIso = new Date().toISOString();
  ev.versions = ev.versions.map((v) => {
    if (v.id === ver.id) return { ...v, status: "APPROVED" };
    if (v.status === "APPROVED" && v.languageCode === ver.languageCode) {
      return { ...v, status: "SUPERSEDED" };
    }
    return v;
  });
  ev.currentVersionId = ver.id;
  ev.status = "APPROVED";
  ev.rejectReason = null;
  ev.updatedAt = nowIso;
  ev.approvalHistory = [
    {
      id: `ah-${Date.now()}-${Math.random().toString(16).slice(2, 5)}`,
      action: "APPROVE",
      actionLabel: "Phê duyệt phiên bản",
      actorName,
      createdAt: nowIso,
      versionNo: ver.versionNo,
      note: comment || `Đã phê duyệt v${ver.versionNo} làm bản hiện hành.`,
    },
    ...(ev.approvalHistory || []),
  ];

  appendAudit({
    action: "APPROVE",
    actionLabel: "Phê duyệt phiên bản",
    evidenceCode: ev.code,
    versionNo: ver.versionNo,
    actorName,
    oldValues: { status: "SUBMITTED", current_version_id: prevCurrent },
    newValues: { status: "APPROVED", current_version_id: ver.id, version_no: ver.versionNo },
  });
  void saveMetadataToPhysicalStorage(ev);
  return structuredClone(ev);
}

/**
 * Phê duyệt hàng loạt nhiều hồ sơ Chờ duyệt.
 * @param {Object} params
 * @param {Array<{ evidenceId: string, approvalEventId?: string, versionId: string }>} params.items
 * @param {string} [params.actorName]
 * @param {ApiCallOptions} [options]
 */
export async function batchApproveEvidences({ items, actorName }, options = {}) {
  if (!isMockApiEnabled()) {
    const results = [];
    for (const item of items) {
      const res = await approveEvidence(
        {
          evidenceId: item.evidenceId,
          approvalEventId: item.approvalEventId,
          versionId: item.versionId,
          actorName,
        },
        options
      );
      results.push(res);
    }
    return { count: results.length, results };
  }

  await delay(260, options.signal);
  const approved = [];
  for (const item of items) {
    const ev = mockEvidences.find((e) => e.id === item.evidenceId);
    if (!ev || ev.status !== "SUBMITTED") continue;
    const res = await approveEvidence(
      {
        evidenceId: item.evidenceId,
        versionId: item.versionId,
        actorName,
      },
      options
    );
    approved.push(res);
  }
  return { count: approved.length, results: approved };
}

/**
 * POST /api/approval-events/<id>/reject/
 * Trả lại hồ sơ minh chứng với lý do bắt buộc.
 * @param {Object} params
 * @param {string} [params.evidenceId]
 * @param {string} [params.approvalEventId]
 * @param {string} [params.versionId]
 * @param {string} params.reason
 * @param {string} [params.actorName]
 * @param {ApiCallOptions} [options]
 * @returns {Promise<EvidenceItem | Record<string, any>>}
 */
export async function rejectEvidence(
  { evidenceId, approvalEventId, versionId, reason, actorName },
  options = {}
) {
  if (!reason || !String(reason).trim()) {
    throw new Error("Bắt buộc phải nhập lý do trả lại hồ sơ.");
  }

  if (!isMockApiEnabled()) {
    const targetId = approvalEventId || versionId;
    const { data } = await apiClient.post(
      `/api/approval-events/${targetId}/reject/`,
      { reason: String(reason).trim() },
      { signal: options.signal }
    );
    return data;
  }

  await delay(180, options.signal);
  const ev = mockEvidences.find((item) => item.id === evidenceId);
  if (!ev) throw new Error("Không tìm thấy minh chứng.");
  const ver = ev.versions.find((v) => v.id === versionId) || ev.versions[0];
  const nowIso = new Date().toISOString();
  if (ver) ver.status = "REJECTED";
  ev.status = "REJECTED";
  ev.rejectReason = String(reason).trim();
  ev.updatedAt = nowIso;
  ev.approvalHistory = [
    {
      id: `ah-${Date.now()}`,
      action: "REJECT",
      actionLabel: "Trả lại hồ sơ",
      actorName,
      createdAt: nowIso,
      versionNo: ver?.versionNo || 1,
      note: String(reason).trim(),
    },
    ...(ev.approvalHistory || []),
  ];

  appendAudit({
    action: "REJECT",
    actionLabel: "Trả lại hồ sơ",
    evidenceCode: ev.code,
    versionNo: ver?.versionNo || 1,
    actorName,
    oldValues: { status: "SUBMITTED" },
    newValues: { status: "REJECTED", reason: String(reason).trim() },
  });
  void saveMetadataToPhysicalStorage(ev);
  return structuredClone(ev);
}

/**
 * POST /api/evidences/<id>/replace/
 * Thay thế phiên bản hiện hành của minh chứng bằng phiên bản mới.
 * @param {Object} params
 * @param {string} params.evidenceId
 * @param {string | null} [params.oldVersionId]
 * @param {string} params.newVersionId
 * @param {string} [params.reason]
 * @param {string} [params.actorName]
 * @param {ApiCallOptions} [options]
 * @returns {Promise<EvidenceItem | Record<string, any>>}
 */
export async function replaceEvidence(
  { evidenceId, oldVersionId, newVersionId, reason, actorName },
  options = {}
) {
  if (!isMockApiEnabled()) {
    const { data } = await apiClient.post(
      `/api/evidences/${evidenceId}/replace/`,
      {
        old_version_id: oldVersionId,
        new_version_id: newVersionId,
        reason,
      },
      { signal: options.signal }
    );
    return data;
  }

  await delay(200, options.signal);
  const ev = mockEvidences.find((item) => item.id === evidenceId);
  if (!ev) throw new Error("Không tìm thấy minh chứng.");
  const target = ev.versions.find((v) => v.id === newVersionId) || ev.versions[0];
  if (!target) throw new Error("Không tìm thấy phiên bản thay thế.");
  const oldCurrentId = oldVersionId || ev.currentVersionId;
  const nowIso = new Date().toISOString();

  ev.versions = ev.versions.map((v) => {
    if (v.id === target.id) return { ...v, status: "APPROVED" };
    if (v.id === oldCurrentId || v.status === "APPROVED") {
      return { ...v, status: "SUPERSEDED" };
    }
    return v;
  });
  ev.currentVersionId = target.id;
  ev.status = "APPROVED";
  ev.updatedAt = nowIso;
  ev.approvalHistory = [
    {
      id: `ah-${Date.now()}`,
      action: "REPLACE",
      actionLabel: "Thay thế hồ sơ hiện hành",
      actorName,
      createdAt: nowIso,
      versionNo: target.versionNo,
      note: reason || `Thay thế bằng v${target.versionNo}`,
    },
    ...(ev.approvalHistory || []),
  ];

  appendAudit({
    action: "REPLACE",
    actionLabel: "Thay thế hồ sơ hiện hành",
    evidenceCode: ev.code,
    versionNo: target.versionNo,
    actorName,
    oldValues: { old_version_id: oldCurrentId },
    newValues: {
      new_version_id: target.id,
      version_no: target.versionNo,
      reason: reason || "",
    },
  });
  void saveMetadataToPhysicalStorage(ev);
  return structuredClone(ev);
}

/**
 * Ghi nhận audit log tải xuống ở chế độ mock.
 * @param {Object} params
 * @param {string} params.evidenceCode
 * @param {number} params.versionNo
 * @param {string} params.format
 * @param {string} [params.actorName]
 */
export async function recordDownloadAudit({ evidenceCode, versionNo, format, actorName }) {
  appendAudit({
    action: "DOWNLOAD",
    actionLabel: "Tải xuống tập tin",
    evidenceCode,
    versionNo,
    actorName,
    oldValues: {},
    newValues: { version_no: versionNo, format, file_name: `${evidenceCode}_v${versionNo}.${format}` },
  });
  return { ok: true };
}

/**
 * Lấy danh sách nhật ký kiểm toán.
 * @param {Object} [params]
 * @param {string} [params.evidenceCode]
 * @param {number} [params.limit]
 * @param {boolean} [params.simulateError]
 * @param {ApiCallOptions} [options]
 * @returns {Promise<AuditLogItem[]>}
 */
export async function fetchAuditLogs(
  { evidenceCode, limit, simulateError = false } = {},
  options = {}
) {
  if (!isMockApiEnabled()) {
    const { data } = await apiClient.get("/api/audit-logs/", {
      params: { evidence_code: evidenceCode, limit },
      signal: options.signal,
    });
    return data;
  }
  await delay(120, options.signal);
  throwIfAborted(options.signal);
  if (simulateError) {
    throw new Error("Không thể tải nhật ký kiểm toán.");
  }
  let logs = evidenceCode
    ? mockAuditLogs.filter((l) => l.evidenceCode === evidenceCode)
    : mockAuditLogs;
  if (limit) logs = logs.slice(0, limit);
  return structuredClone(logs);
}

/** @type {InstitutionProfileData} */
let mockInstitutionProfile = {
  ten_co_quan_chu_quan: "BỘ GIÁO DỤC VÀ ĐÀO TẠO",
  ten_co_quan: "TRƯỜNG ĐẠI HỌC CÔNG NGHỆ MẪU QEMS",
  ky_hieu_co_quan: "ĐHM",
  dia_danh: "TP. Hồ Chí Minh",
  dia_chi: "Số 01 Đường Mẫu, Phường Trung Tâm, TP. Mẫu",
  email: "vanthu@qems-example.edu.vn",
  website: "https://qems-example.edu.vn",
  dien_thoai: "028-0000-0000",
  fax: "028-0000-0001",
  danh_sach_nguoi_ky: [
    { ho_ten: "Nguyễn Văn An", chuc_vu: "HIỆU TRƯỞNG", quyen_han_mac_dinh: null },
    { ho_ten: "Trần Thị Bình", chuc_vu: "PHÓ HIỆU TRƯỞNG", quyen_han_mac_dinh: "KT." },
    { ho_ten: "Lê Minh Châu", chuc_vu: "TRƯỞNG PHÒNG ĐBCL", quyen_han_mac_dinh: "TL." },
  ],
  danh_sach_don_vi_soan: [
    { ma_vt: "ĐBCL", ten: "Phòng Đảm bảo chất lượng" },
    { ma_vt: "ĐT", ten: "Phòng Đào tạo" },
    { ma_vt: "CNTT", ten: "Khoa Công nghệ Thông tin" },
    { ma_vt: "VP", ten: "Văn phòng Trường" },
  ],
  noi_nhan_mac_dinh: {
    QD: ["Như Điều 3", "Ban Giám hiệu", "Phòng ĐBCL", "Lưu: VT, ĐBCL."],
    CV: ["Như trên", "Ban Giám hiệu (để b/c)", "Lưu: VT, VP."],
    TB: ["Các đơn vị thuộc Trường", "Ban Giám hiệu", "Lưu: VT, ĐT."],
    KH: ["Ban Giám hiệu", "Các Khoa, Phòng liên quan", "Lưu: VT, ĐBCL."],
    BC: ["Hội đồng Tự đánh giá", "Ban Giám hiệu", "Lưu: VT, ĐBCL."],
    BB: ["Thành viên dự họp", "Phòng ĐBCL", "Lưu: VT."],
    TTR: ["Ban Giám hiệu", "Phòng Kế hoạch - Tài chính", "Lưu: VT, VP."],
    HD: ["Các Khoa, Bộ môn", "Phòng ĐBCL", "Lưu: VT, ĐBCL."],
  },
  source: "mock_config",
  program_id: null,
};

const DOC_TYPE_ABBR_FALLBACK = {
  QD: "QĐ",
  CV: "CV",
  TB: "TB",
  KH: "KH",
  BC: "BC",
  BB: "BB",
  TTR: "TTr",
  HD: "HD",
};

const mockNextNumberState = {};

/**
 * GET /api/nd30/institution-profile/?program_id=
 * Lấy hồ sơ cơ quan ban hành văn bản (chỉ đọc từ Phân hệ A / cấu hình).
 * @param {{ programId?: string }} [params]
 * @param {ApiCallOptions} [options]
 * @returns {Promise<InstitutionProfileData>}
 */
export async function fetchInstitutionProfile({ programId } = {}, options = {}) {
  if (!isMockApiEnabled()) {
    const { data } = await apiClient.get("/api/nd30/institution-profile/", {
      params: { program_id: programId || undefined },
      signal: options.signal,
    });
    return data;
  }
  await delay(90, options.signal);
  throwIfAborted(options.signal);
  return structuredClone({
    ...mockInstitutionProfile,
    program_id: programId || null,
  });
}

/**
 * Cập nhật hồ sơ cơ quan trong chế độ giao diện Admin (lưu cục bộ khi dùng mock).
 * @param {Partial<InstitutionProfileData>} patch
 * @returns {Promise<InstitutionProfileData>}
 */
export async function saveInstitutionProfileMock(patch) {
  await delay(80);
  mockInstitutionProfile = {
    ...mockInstitutionProfile,
    ...patch,
  };
  return structuredClone(mockInstitutionProfile);
}

/**
 * GET /api/nd30/next-number/?doc_type=QD&year=2026
 * Gợi ý số và ký hiệu văn bản tiếp theo theo cơ quan / loại văn bản / năm.
 * @param {{ docType: string, year?: number, programId?: string, donViSoan?: string }} params
 * @param {ApiCallOptions} [options]
 * @returns {Promise<NextNumberSuggestion>}
 */
export async function fetchNextDocumentNumber(
  { docType = "QD", year = new Date().getFullYear(), programId, donViSoan } = {},
  options = {}
) {
  const code = String(docType || "QD").trim().toUpperCase();
  if (!isMockApiEnabled()) {
    const { data } = await apiClient.get("/api/nd30/next-number/", {
      params: {
        doc_type: code,
        year,
        program_id: programId || undefined,
        don_vi_soan: donViSoan || undefined,
      },
      signal: options.signal,
    });
    return data;
  }
  await delay(80, options.signal);
  throwIfAborted(options.signal);
  const orgAbbr = (mockInstitutionProfile.ky_hieu_co_quan || "ĐHM").trim().toUpperCase();
  const key = `${orgAbbr}:${code}:${year}`;
  const nextInt = (mockNextNumberState[key] || 0) + 1;
  mockNextNumberState[key] = nextInt;
  const so = nextInt < 10 ? `0${nextInt}` : String(nextInt);
  const abbr = DOC_TYPE_ABBR_FALLBACK[code] || code;
  const unit = (donViSoan || "").trim().toUpperCase();
  const kyHieu =
    code === "CV"
      ? unit
        ? `${orgAbbr}-${unit}`
        : `${abbr}-${orgAbbr}`
      : unit
      ? `${abbr}-${orgAbbr}-${unit}`
      : `${abbr}-${orgAbbr}`;

  return {
    doc_type: code,
    year,
    suggested_number: nextInt,
    so,
    ky_hieu: kyHieu,
    so_ky_hieu: `Số: ${so}/${kyHieu}`,
    ky_hieu_co_quan: orgAbbr,
    rule_set_version: "ND30-2020.1",
  };
}

/**
 * Điền sẵn các trường đang trống trên form soạn thảo từ hồ sơ cơ quan.
 * Không ghi đè các trường người dùng đã nhập giá trị.
 * @param {Record<string, any>} currentForm
 * @param {InstitutionProfileData} profile
 * @param {{ docType?: string, signer?: SignerProfileItem | null, nextNumber?: NextNumberSuggestion | null }} [opts]
 * @returns {{ nextForm: Record<string, any>, appliedFields: string[] }}
 */
export function applyInstitutionProfileToForm(
  currentForm,
  profile,
  { docType = "QD", signer = null, nextNumber = null } = {}
) {
  const nextForm = { ...currentForm };
  const appliedFields = [];
  const isEmpty = (v) => v === undefined || v === null || String(v).trim() === "";

  if (isEmpty(nextForm.coQuanChuQuan) && profile.ten_co_quan_chu_quan) {
    nextForm.coQuanChuQuan = profile.ten_co_quan_chu_quan;
    appliedFields.push("Cơ quan chủ quản");
  }
  if (isEmpty(nextForm.coQuanBanHanh) && profile.ten_co_quan) {
    nextForm.coQuanBanHanh = profile.ten_co_quan;
    appliedFields.push("Cơ quan ban hành");
  }
  if (isEmpty(nextForm.diaDanh) && profile.dia_danh) {
    nextForm.diaDanh = profile.dia_danh;
    appliedFields.push("Địa danh");
  }
  if (isEmpty(nextForm.diaChiCoQuan) && profile.dia_chi) {
    nextForm.diaChiCoQuan = profile.dia_chi;
    appliedFields.push("Địa chỉ cơ quan");
  }

  const chosenSigner = signer || profile.danh_sach_nguoi_ky?.[0] || null;
  if (isEmpty(nextForm.signerName) && chosenSigner?.ho_ten) {
    nextForm.signerName = chosenSigner.ho_ten;
    appliedFields.push("Người ký");
  }
  if (isEmpty(nextForm.chucVuKy) && chosenSigner?.chuc_vu) {
    nextForm.chucVuKy = chosenSigner.chuc_vu;
    appliedFields.push("Chức vụ ký");
  }
  if (isEmpty(nextForm.quyenHanKy) && chosenSigner?.quyen_han_mac_dinh) {
    nextForm.quyenHanKy = chosenSigner.quyen_han_mac_dinh;
    appliedFields.push("Quyền hạn ký");
  }

  const code = String(docType || nextForm.docType || "QD").trim().toUpperCase();
  const recipients = profile.noi_nhan_mac_dinh?.[code] || [];
  if (isEmpty(nextForm.noiNhan) && recipients.length > 0) {
    nextForm.noiNhan = recipients.join("\n");
    appliedFields.push("Nơi nhận mặc định");
  }

  if (isEmpty(nextForm.decisionNo) && nextNumber?.so && nextNumber?.ky_hieu) {
    nextForm.decisionNo = `${nextNumber.so}/${nextNumber.ky_hieu}`;
    appliedFields.push("Số, ký hiệu");
  }

  return { nextForm, appliedFields };
}

/**
 * Đăng ký phiên bản mới từ trình soạn thảo NĐ 30/2020 vào dữ liệu mock của minh chứng.
 * @param {Object} params
 * @param {string} params.evidenceId
 * @param {string} [params.source]
 * @param {string} [params.changeNote]
 * @param {string} [params.contentPreview]
 * @param {string} [params.actorName]
 * @param {number} [params.formatScore]
 * @param {Record<string, any> | null} [params.nd30Draft]
 * @returns {EvidenceVersionItem | null}
 */
export function registerNd30VersionMock({
  evidenceId,
  source = "TEMPLATE",
  changeNote = "Soạn thảo theo NĐ 30/2020/NĐ-CP",
  contentPreview = "",
  actorName = "Chuyên viên ĐBCL",
  formatScore = null,
  formatGrade = null,
  nd30Draft = null,
}) {
  let ev = mockEvidences.find((item) => item.id === evidenceId);
  if (!ev) {
    const loc = findEvidenceTreeLocation(evidenceId);
    if (loc?.evidence) {
      ev = ensureMockEvidence(loc.evidence, loc.standardSetId);
    }
  }
  if (!ev) return null;
  const nextNo = (ev.versions?.[0]?.versionNo || 0) + 1;
  const nowIso = new Date().toISOString();
  const resolvedGrade =
    formatGrade ||
    (typeof formatScore === "number"
      ? formatScore >= 90
        ? "A"
        : formatScore >= 75
          ? "B"
          : formatScore >= 60
            ? "C"
            : "D"
      : null);
  const newVer = {
    id: `ver-${ev.id}-${nextNo}-${Date.now()}`,
    versionNo: nextNo,
    languageCode: "vi",
    status: "DRAFT",
    source,
    fileName: `${ev.code}_v${nextNo}.docx`,
    mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    sizeBytes: 168000 + nextNo * 2048,
    sha256: computePseudoSha256(`${ev.id}:${nextNo}:${contentPreview.slice(0, 120)}`),
    createdBy: actorName,
    createdAt: nowIso,
    changeNote,
    contentPreview,
    formatScore,
    formatGrade: resolvedGrade,
    ruleSetVersion: "ND30-2020.1",
    nd30Draft: nd30Draft ? structuredClone(nd30Draft) : null,
  };
  ev.versions = [newVer, ...(ev.versions || [])];
  if (ev.status === "EMPTY" || ev.status === "REJECTED") {
    ev.status = "DRAFT";
  }
  ev.updatedAt = nowIso;
  appendAudit({
    action: source === "AUTOFIX" ? "ND30_AUTOFIX" : "GENERATE_FROM_TEMPLATE",
    actionLabel: source === "AUTOFIX" ? "Tự sửa lỗi an toàn NĐ 30" : "Soạn thảo văn bản NĐ 30",
    evidenceCode: ev.code,
    versionNo: nextNo,
    actorName,
    oldValues: { previous_version_no: nextNo > 1 ? nextNo - 1 : null },
    newValues: { version_no: nextNo, source, status: "DRAFT", format_score: formatScore },
  });
  void persistGeneratedVersionToPhysicalStorage({
    evidence: ev,
    version: newVer,
    includePdf: true,
  });

  return structuredClone(newVer);
}

/**
 * Thu thập toàn bộ cấu trúc cây minh chứng + phiên bản hiện có để đồng bộ 1 lần xuống kho vật lý.
 */
export function collectEvidencesForPhysicalSync({ standardSetId, programId } = {}) {
  const resolvedSetId = standardSetId || "ssv-moet-2025";
  const resolvedProgramId = programId || "prg-cntt-ud";
  const standards = getEvidenceTreeForSet(resolvedSetId);
  const items = [];
  const fileTasks = [];

  for (const std of standards) {
    for (const crit of std.criteria) {
      const addedNodes = customTreeEvidences
        .filter((e) => e.standardSetId === resolvedSetId && e.criterionId === crit.id)
        .map((e) => e.node);
      for (const node of [...crit.evidences, ...addedNodes]) {
        const live = ensureMockEvidence(node, resolvedSetId, resolvedProgramId);
        const loc = { standardSetId: resolvedSetId, standard: std, criterion: crit, evidence: node };
        const folder = buildFolderContextFromEvidence(
          { ...live, standardSetId: resolvedSetId, programId: resolvedProgramId },
          loc
        );
        const meta = buildEvidenceMetaPayload(live, folder);
        items.push({ folder, meta });
        for (const ver of live.versions || []) {
          fileTasks.push({
            evidence: { ...live, standardSetId: resolvedSetId, programId: resolvedProgramId },
            version: ver,
            fileBlob: uploadedFileBlobs.get(ver.id) || null,
            treeLoc: loc,
          });
        }
      }
    }
  }
  return { items, fileTasks };
}

const DEFAULT_ND30_RULES_CONFIG = {
  rule_set_version: "ND30-2020.1",
  effective_from: "2020-03-05",
  page: {
    size: "A4",
    width_mm: 210,
    height_mm: 297,
    orientation: "portrait",
    margins_mm: {
      top: [20, 25],
      bottom: [20, 25],
      left: [30, 35],
      right: [15, 20],
    },
    default_margins_mm: {
      top: 20,
      bottom: 20,
      left: 30,
      right: 20,
    },
    rule_id: "ND30.PAGE.01",
    description: "Khổ giấy A4 (210 mm x 297 mm), trình bày theo chiều dọc (portrait).",
    reference: "Phụ lục I, Phần I, mục 1 Nghị định 30/2020/NĐ-CP",
  },
  font: {
    name: "Times New Roman",
    color: "000000",
    rule_id: "ND30.FONT.01",
    description: "Phông chữ tiếng Việt Times New Roman theo bộ mã ký tự Unicode (TCVN 6909:2001), màu đen (#000000).",
    reference: "Phụ lục I, Phần I, mục 3 Nghị định 30/2020/NĐ-CP",
  },
  elements: {
    quoc_hieu: {
      rule_id: "ND30.ELEM.01",
      size_pt: { min: 12, max: 13, default: 12 },
      bold: true,
      italic: false,
      uppercase: true,
      align: "center",
      description: "Quốc hiệu 'CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM': in hoa, cỡ 12–13, đứng, đậm.",
      reference: "Phụ lục I, Phần II, mục 1a NĐ 30/2020/NĐ-CP",
    },
    tieu_ngu: {
      rule_id: "ND30.ELEM.02",
      size_pt: { min: 13, max: 14, default: 13 },
      bold: true,
      italic: false,
      uppercase: false,
      align: "center",
      description: "Tiêu ngữ 'Độc lập - Tự do - Hạnh phúc': in thường, cỡ 13–14, đứng, đậm, có đường kẻ ngang dưới.",
      reference: "Phụ lục I, Phần II, mục 1b NĐ 30/2020/NĐ-CP",
    },
    co_quan: {
      rule_id: "ND30.ELEM.03",
      size_pt: { min: 12, max: 13, default: 12 },
      bold: true,
      italic: false,
      uppercase: true,
      align: "center",
      description: "Tên cơ quan ban hành: in hoa, cỡ 12–13, đứng, đậm, đường kẻ ngang dài 1/3–1/2 dòng.",
      reference: "Phụ lục I, Phần II, mục 2 NĐ 30/2020/NĐ-CP",
    },
    so_ky_hieu: {
      rule_id: "ND30.ELEM.04",
      size_pt: { min: 13, max: 13, default: 13 },
      bold: false,
      italic: false,
      uppercase: false,
      align: "center",
      description: "Số và ký hiệu ('Số: .../...'): in thường, cỡ 13, đứng, không đậm.",
      reference: "Phụ lục I, Phần II, mục 3 NĐ 30/2020/NĐ-CP",
    },
    dia_danh_ngay: {
      rule_id: "ND30.ELEM.05",
      size_pt: { min: 13, max: 14, default: 13 },
      bold: false,
      italic: true,
      uppercase: false,
      align: "center",
      description: "Địa danh và ngày tháng ban hành: in thường, cỡ 13–14, nghiêng, không đậm.",
      reference: "Phụ lục I, Phần II, mục 4 NĐ 30/2020/NĐ-CP",
    },
    ten_loai: {
      rule_id: "ND30.ELEM.06",
      size_pt: { min: 13, max: 14, default: 14 },
      bold: true,
      italic: false,
      uppercase: true,
      align: "center",
      description: "Tên loại văn bản (mục 5a): in hoa, cỡ 13–14, đứng, đậm, căn giữa.",
      reference: "Phụ lục I, Phần II, mục 5a NĐ 30/2020/NĐ-CP",
    },
    trich_yeu: {
      rule_id: "ND30.ELEM.07",
      size_pt: { min: 13, max: 14, default: 14 },
      bold: true,
      italic: false,
      uppercase: false,
      align: "center",
      description: "Trích yếu nội dung: mục 5a cỡ 13–14 đậm; mục 5b (Công văn) cỡ 12–13 không đậm, bắt đầu 'V/v '.",
      reference: "Phụ lục I, Phần II, mục 5a & 5b NĐ 30/2020/NĐ-CP",
    },
    noi_dung: {
      rule_id: "ND30.ELEM.08",
      size_pt: { min: 13, max: 14, default: 14 },
      bold: false,
      italic: false,
      uppercase: false,
      align: "justify",
      description: "Nội dung văn bản: cỡ 13–14, căn đều (justify), lùi đầu dòng 1–1,27 cm, giãn dòng 1–1,5 lines.",
      reference: "Phụ lục I, Phần II, mục 6 NĐ 30/2020/NĐ-CP",
    },
    chuc_vu_ky: {
      rule_id: "ND30.ELEM.09",
      size_pt: { min: 13, max: 14, default: 14 },
      bold: true,
      italic: false,
      uppercase: true,
      align: "center",
      description: "Quyền hạn, chức vụ người ký: in hoa, cỡ 13–14, đứng, đậm, căn giữa ô phải.",
      reference: "Phụ lục I, Phần II, mục 7a & 7b NĐ 30/2020/NĐ-CP",
    },
    ho_ten_ky: {
      rule_id: "ND30.ELEM.10",
      size_pt: { min: 13, max: 14, default: 14 },
      bold: true,
      italic: false,
      uppercase: false,
      align: "center",
      description: "Họ và tên người ký: in thường, cỡ 13–14, đứng, đậm, căn giữa dưới chức vụ.",
      reference: "Phụ lục I, Phần II, mục 7c NĐ 30/2020/NĐ-CP",
    },
    noi_nhan: {
      rule_id: "ND30.ELEM.11",
      size_pt: { min: 11, max: 12, default: 11 },
      bold: false,
      italic: false,
      uppercase: false,
      align: "left",
      description: "Nơi nhận: tiêu đề 'Nơi nhận:' cỡ 12 nghiêng đậm; danh sách nơi nhận cỡ 11 đứng.",
      reference: "Phụ lục I, Phần II, mục 9 NĐ 30/2020/NĐ-CP",
    },
    so_trang: {
      rule_id: "ND30.ELEM.12",
      size_pt: { min: 13, max: 14, default: 13 },
      bold: false,
      italic: false,
      uppercase: false,
      align: "center",
      description: "Số trang: chữ số Ả-rập, cỡ 13–14, đặt căn giữa đầu trang, ẩn ở trang thứ nhất.",
      reference: "Phụ lục I, Phần I, mục 4 NĐ 30/2020/NĐ-CP",
    },
  },
  doc_types: {
    QD: { code: "QD", abbreviation: "QĐ", name: "Quyết định", ten_loai_text: "QUYẾT ĐỊNH", trich_yeu_style: "5a", rule_id: "ND30.DOCTYPE.01" },
    CV: { code: "CV", abbreviation: "CV", name: "Công văn", ten_loai_text: "", trich_yeu_style: "5b", rule_id: "ND30.DOCTYPE.02" },
    TB: { code: "TB", abbreviation: "TB", name: "Thông báo", ten_loai_text: "THÔNG BÁO", trich_yeu_style: "5a", rule_id: "ND30.DOCTYPE.03" },
    KH: { code: "KH", abbreviation: "KH", name: "Kế hoạch", ten_loai_text: "KẾ HOẠCH", trich_yeu_style: "5a", rule_id: "ND30.DOCTYPE.04" },
    BC: { code: "BC", abbreviation: "BC", name: "Báo cáo", ten_loai_text: "BÁO CÁO", trich_yeu_style: "5a", rule_id: "ND30.DOCTYPE.05" },
    BB: { code: "BB", abbreviation: "BB", name: "Biên bản", ten_loai_text: "BIÊN BẢN", trich_yeu_style: "5a", rule_id: "ND30.DOCTYPE.06" },
    TTR: { code: "TTR", abbreviation: "TTr", name: "Tờ trình", ten_loai_text: "TỜ TRÌNH", trich_yeu_style: "5a", rule_id: "ND30.DOCTYPE.07" },
    HD: { code: "HD", abbreviation: "HD", name: "Hướng dẫn", ten_loai_text: "HƯỚNG DẪN", trich_yeu_style: "5a", rule_id: "ND30.DOCTYPE.08" },
  },
  severity_weights: { error: 10, warning: 4, info: 1 },
  layout: {
    checker: {
      max_score: 100,
      min_score: 0,
      grade_thresholds: { A: 90, B: 75, C: 60 },
    },
    proofread: {
      score_weights: { format: 0.7, text: 0.3 },
      rules: {
        whitespace: { rule_id: "ND30.TEXT.01", severity: "warning", auto_fixable: true, description: "Kiểm tra khoảng trắng thừa và khoảng trắng quanh dấu câu." },
        punctuation: { rule_id: "ND30.TEXT.02", severity: "warning", auto_fixable: false, description: "Kiểm tra dấu câu lặp, dấu kết thúc đoạn và đóng mở ngoặc." },
        capitalization: { rule_id: "ND30.TEXT.03", severity: "warning", auto_fixable: false, description: "Viết hoa đầu câu và danh từ riêng cơ quan, chức danh theo viet_hoa.json." },
        abbreviations: { rule_id: "ND30.TEXT.04", severity: "warning", auto_fixable: false, description: "Chữ viết tắt ngoài danh sách cho phép cần được chú giải lần đầu." },
        numbers_dates: { rule_id: "ND30.TEXT.05", severity: "warning", auto_fixable: false, description: "Ngày tháng đúng mẫu NĐ 30 và phân cách hàng nghìn bằng dấu chấm." },
        spelling: { rule_id: "ND30.TEXT.06", severity: "info", auto_fixable: false, description: "Đối chiếu âm tiết tiếng Việt với từ điển chuẩn cục bộ." },
        unicode: { rule_id: "ND30.TEXT.07", severity: "warning", auto_fixable: true, description: "Chuẩn hóa Unicode dựng sẵn (NFC) và phát hiện lẫn bảng mã cũ." },
      },
    },
    submit_gate: { mode: "warn", min_score: 75, min_reason_length: 10 },
  },
  limits: {
    max_file_mb: 50,
    max_preview_paragraphs: 200,
    preview_rate_limit_per_minute: 10,
  },
};

/**
 * GET /api/nd30/rules/
 * Lấy cấu hình bộ quy tắc NĐ 30/2020 hiện hành (chỉ đọc).
 * @param {ApiCallOptions} [options]
 */
export async function fetchNd30RulesConfig(options = {}) {
  if (!isMockApiEnabled()) {
    const { data } = await apiClient.get("/api/nd30/rules/", {
      signal: options.signal,
    });
    return data;
  }
  await delay(80, options.signal);
  throwIfAborted(options.signal);
  const res = structuredClone(DEFAULT_ND30_RULES_CONFIG);
  res.layout.submit_gate = { ...mockSubmitGateConfig };
  return res;
}

/**
 * POST /api/evidence-versions/<id>/format-check/
 * Kiểm tra lại thể thức cho một phiên bản cụ thể (không tạo phiên bản mới, không đổi current_version).
 * @param {{ evidenceId?: string, versionId: string, docType?: string, actorName?: string }} params
 * @param {ApiCallOptions} [options]
 */
export async function recheckVersionFormat(
  { evidenceId, versionId, docType, actorName = "Chuyên viên ĐBCL" },
  options = {}
) {
  if (!isMockApiEnabled()) {
    const { data } = await apiClient.post(
      `/api/evidence-versions/${versionId}/format-check/`,
      docType ? { doc_type: docType } : {},
      { signal: options.signal }
    );
    return data;
  }
  await delay(140, options.signal);
  throwIfAborted(options.signal);
  const targetEv =
    mockEvidences.find((ev) => ev.id === evidenceId) ||
    mockEvidences.find((ev) => ev.versions?.some((v) => v.id === versionId));
  if (!targetEv) throw new Error("Không tìm thấy minh chứng chứa phiên bản cần kiểm tra.");
  const targetVer = targetEv.versions?.find((v) => v.id === versionId);
  if (!targetVer) throw new Error("Không tìm thấy phiên bản cần kiểm tra lại thể thức.");

  const currentRuleVersion = DEFAULT_ND30_RULES_CONFIG.rule_set_version;
  const existingIssues = Array.isArray(targetVer.formatCheck?.issues)
    ? targetVer.formatCheck.issues
    : [];
  const nextScore = targetVer.formatScore !== null && targetVer.formatScore !== undefined
    ? Number(targetVer.formatScore)
    : 88;
  const nextGrade =
    nextScore >= 90 ? "A" : nextScore >= 75 ? "B" : nextScore >= 60 ? "C" : "D";
  const nextCounts = {
    error: existingIssues.filter((i) => i?.severity === "error").length,
    warning: existingIssues.filter((i) => i?.severity === "warning").length,
    info: existingIssues.filter((i) => i?.severity === "info").length,
  };
  const updatedReport = {
    rule_set_version: currentRuleVersion,
    detected_doc_type: docType || targetVer.formatCheck?.detected_doc_type || "QD",
    total_score: nextScore,
    grade: nextGrade,
    format_score: targetVer.formatCheck?.format_score ?? nextScore,
    text_score: targetVer.formatCheck?.text_score ?? 92,
    counts: nextCounts,
    issues: existingIssues,
    checked_at: new Date().toISOString(),
  };

  targetVer.ruleSetVersion = currentRuleVersion;
  targetVer.formatScore = nextScore;
  targetVer.formatGrade = nextGrade;
  targetVer.formatCheck = updatedReport;

  appendAudit({
    action: "FORMAT_CHECK",
    actionLabel: "Kiểm tra lại thể thức NĐ 30",
    evidenceCode: targetEv.code,
    versionNo: targetVer.versionNo,
    actorName,
    oldValues: { version_id: targetVer.id },
    newValues: {
      rule_set_version: currentRuleVersion,
      format_score: nextScore,
      format_grade: nextGrade,
    },
  });

  return {
    version_id: targetVer.id,
    rule_set_version: currentRuleVersion,
    total_score: nextScore,
    grade: nextGrade,
    report: structuredClone(updatedReport),
  };
}




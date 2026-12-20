import { CONTEXT_DATA } from "../mock/context";
import { findTreeLocationByEvidenceId } from "../mock/evidenceTree";
import { buildExportBlob } from "../utils/documentExport";

const API_PREFIX = "/api/physical-storage";

function isBrowserFetchAvailable() {
  return typeof window !== "undefined" && typeof fetch === "function";
}

function getStandardSetLabel(standardSetId) {
  const found = (CONTEXT_DATA.standardSets || []).find((s) => s.id === standardSetId);
  if (found?.code) return found.code;
  if (standardSetId === "ssv-aun-v4") return "AUN-QA-V4";
  if (standardSetId === "ssv-moet-ths") return "MOET-THS-2024";
  return "MOET-04-2025";
}

function getProgramCode(programId) {
  const found = (CONTEXT_DATA.programs || []).find((p) => p.id === programId);
  return found?.code || programId || "CNTT-UD";
}

export function buildFolderContextFromEvidence(evidence, treeLoc = null) {
  const loc = treeLoc || (evidence?.id ? findTreeLocationByEvidenceId(evidence.id) : null);
  const standardSetId = evidence?.standardSetId || loc?.standardSetId || "ssv-moet-2025";
  const programId = evidence?.programId || "prg-cntt-ud";
  const criterionCode = evidence?.criterionCode || loc?.criterion?.code || "1.1";
  const stdNum = String(criterionCode).split(".")[0] || "1";
  const standardCode = evidence?.standardCode || loc?.standard?.code || `TC ${stdNum}`;
  return {
    standardSetCode: getStandardSetLabel(standardSetId),
    standardSetName: "",
    programCode: getProgramCode(programId),
    programName: "",
    standardCode,
    standardName: loc?.standard?.name || "",
    criterionCode,
    criterionName: loc?.criterion?.name || "",
    evidenceCode: evidence?.code || loc?.evidence?.code || "MINH-CHUNG",
    evidenceTitle: evidence?.title || loc?.evidence?.title || "",
  };
}

export function buildEvidenceMetaPayload(evidence, folderCtx) {
  return {
    id: evidence.id,
    code: evidence.code,
    title: evidence.title,
    status: evidence.status || "EMPTY",
    assigneeName: evidence.assigneeName || "",
    orgUnitName: evidence.orgUnitName || "",
    standardSetCode: folderCtx.standardSetCode,
    programCode: folderCtx.programCode,
    standardCode: folderCtx.standardCode,
    criterionCode: folderCtx.criterionCode,
    updatedAt: evidence.updatedAt || new Date().toISOString(),
    versions: (evidence.versions || []).map((v) => ({
      id: v.id,
      versionNo: v.versionNo,
      fileName: v.fileName,
      source: v.source,
      status: v.status,
      languageCode: v.languageCode,
      sizeBytes: v.sizeBytes,
      sha256: v.sha256,
      createdBy: v.createdBy,
      createdAt: v.createdAt,
      changeNote: v.changeNote || "",
    })),
  };
}

async function blobToBase64(blob) {
  const arr = new Uint8Array(await blob.arrayBuffer());
  const chunkSize = 0x8000;
  let binary = "";
  for (let i = 0; i < arr.length; i += chunkSize) {
    binary += String.fromCharCode(...arr.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

/**
 * Gửi một tệp nhị phân thực tế xuống thư mục vật lý trên máy tính nội bộ.
 * Không ném lỗi làm gián đoạn luồng Soạn thảo nếu môi trường hiện tại không chạy server Node.
 */
export async function saveFileToPhysicalStorage({
  evidence,
  version,
  fileName,
  blob,
  treeLoc = null,
}) {
  if (!isBrowserFetchAvailable() || !evidence || !blob) return null;
  try {
    const folder = buildFolderContextFromEvidence(evidence, treeLoc);
    const meta = buildEvidenceMetaPayload(evidence, folder);
    const contentBase64 = await blobToBase64(blob);
    const res = await fetch(`${API_PREFIX}/save-file`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        folder,
        meta,
        fileName: fileName || version?.fileName || `${evidence.code}_v${version?.versionNo || 1}.docx`,
        contentBase64,
      }),
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

/**
 * Cập nhật tệp _thong_tin.json của mã minh chứng trong thư mục vật lý.
 */
export async function saveMetadataToPhysicalStorage(evidence, treeLoc = null) {
  if (!isBrowserFetchAvailable() || !evidence) return null;
  try {
    const folder = buildFolderContextFromEvidence(evidence, treeLoc);
    const meta = buildEvidenceMetaPayload(evidence, folder);
    const res = await fetch(`${API_PREFIX}/save-metadata`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ folder, meta }),
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

/**
 * Tạo cặp tệp DOCX (+ tùy chọn PDF) từ nội dung/draft và lưu ngay vào thư mục vật lý.
 */
export async function persistGeneratedVersionToPhysicalStorage({
  evidence,
  version,
  fileBlob = null,
  includePdf = false,
  treeLoc = null,
}) {
  if (!isBrowserFetchAvailable() || !evidence || !version) return null;
  try {
    if (fileBlob instanceof Blob) {
      return await saveFileToPhysicalStorage({
        evidence,
        version,
        fileName: version.fileName,
        blob: fileBlob,
        treeLoc,
      });
    }

    const baseName = `${evidence.code}_v${version.versionNo || 1}`;
    const docxBlob = await buildExportBlob({
      format: "docx",
      draft: version.nd30Draft || null,
      contentText: version.contentPreview || "",
      title: evidence.title,
      evidenceCode: evidence.code,
      versionNo: version.versionNo,
      languageCode: version.languageCode || "vi",
      sha256: version.sha256,
    });
    const docxRes = await saveFileToPhysicalStorage({
      evidence,
      version,
      fileName: version.fileName?.toLowerCase().endsWith(".docx")
        ? version.fileName
        : `${baseName}.docx`,
      blob: docxBlob,
      treeLoc,
    });

    if (includePdf) {
      const pdfBlob = await buildExportBlob({
        format: "pdf",
        draft: version.nd30Draft || null,
        contentText: version.contentPreview || "",
        title: evidence.title,
        evidenceCode: evidence.code,
        versionNo: version.versionNo,
        languageCode: version.languageCode || "vi",
        sha256: version.sha256,
      });
      await saveFileToPhysicalStorage({
        evidence,
        version,
        fileName: `${baseName}.pdf`,
        blob: pdfBlob,
        treeLoc,
      });
    }
    return docxRes;
  } catch {
    return null;
  }
}

export async function fetchPhysicalStorageStatus() {
  const res = await fetch(`${API_PREFIX}/status`);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.detail || "Không thể đọc thông tin kho vật lý trên máy tính.");
  }
  return data;
}

export async function syncTreeToPhysicalStorageApi(items) {
  const res = await fetch(`${API_PREFIX}/sync-tree`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ items }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.detail || "Đồng bộ cây thư mục vật lý thất bại.");
  }
  return data;
}

export async function openPhysicalFolderApi(relativePath = "") {
  const res = await fetch(`${API_PREFIX}/open-folder`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ relativePath }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.detail || "Không thể mở thư mục trên máy tính.");
  }
  return data;
}

export function getPhysicalDownloadUrl(relativePath) {
  return `${API_PREFIX}/download?path=${encodeURIComponent(relativePath)}`;
}

export function getPhysicalBackupZipUrl() {
  return `${API_PREFIX}/backup-zip`;
}

import 'dotenv/config';
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express, { Request, Response, NextFunction } from 'express';
import { createServer as createViteServer } from 'vite';
import { buildDocxBuffer } from './src/server/docxBuilder';
import {
  createPhysicalBackupZipBuffer,
  ensurePhysicalStorageRoot,
  getSafeDownloadTarget,
  getSafeFolderTarget,
  listPhysicalStorageSnapshot,
  savePhysicalFile,
  savePhysicalMetadata,
  syncTreeDirectories,
} from './src/server/physicalStorage';
import { buildPdfBytes } from './src/utils/documentExport';
import {
  AuditLogDTO,
  ConfidentialityLevel,
  DocumentTemplateDTO,
  DuplicateCandidateDTO,
  EditSessionDTO,
  EvidenceDraftDTO,
  EvidenceVersionDTO,
  EvidenceVersionStatus,
  FilterCatalogDTO,
  InstitutionProfileDTO,
  RoleCode,
  STATUS_LABELS_VI,
  StandardNodeDTO,
  StoredFileDTO,
  UserProfileDTO,
  VersionSourceType,
} from './src/shared/types';

const PORT = Number(process.env.PORT) || 3000;
const PRIVATE_STORAGE_ROOT = path.resolve(process.cwd(), '.private_evidence_storage');
fs.mkdirSync(PRIVATE_STORAGE_ROOT, { recursive: true });

const DEFAULT_BUCKET = 'evidence-files';
const ALLOWED_DOC_TYPES = new Set<EvidenceDraftDTO['docType']>([
  'QD',
  'CV',
  'TB',
  'KH',
  'BC',
  'BB',
  'TTR',
  'HD',
]);

const VALID_TRANSITIONS: Record<EvidenceVersionStatus, EvidenceVersionStatus[]> = {
  [EvidenceVersionStatus.EMPTY]: [EvidenceVersionStatus.DRAFT],
  [EvidenceVersionStatus.DRAFT]: [EvidenceVersionStatus.SUBMITTED],
  [EvidenceVersionStatus.SUBMITTED]: [EvidenceVersionStatus.APPROVED, EvidenceVersionStatus.REJECTED],
  [EvidenceVersionStatus.REJECTED]: [EvidenceVersionStatus.DRAFT, EvidenceVersionStatus.SUBMITTED],
  [EvidenceVersionStatus.APPROVED]: [EvidenceVersionStatus.SUPERSEDED],
  [EvidenceVersionStatus.SUPERSEDED]: [],
};

const APPROVER_ROLES = new Set<RoleCode>([RoleCode.ADMIN, RoleCode.QA_MANAGER, RoleCode.APPROVER]);
const ADMIN_ROLES = new Set<RoleCode>([RoleCode.ADMIN, RoleCode.QA_MANAGER]);
const EDITOR_ROLES = new Set<RoleCode>([
  RoleCode.ADMIN,
  RoleCode.QA_MANAGER,
  RoleCode.APPROVER,
  RoleCode.EVIDENCE_OWNER,
]);

interface StoredFileRecord extends StoredFileDTO {
  bucket: string;
  storageKey: string;
  uploadedById: string;
}

interface EvidenceRecord {
  id: string;
  code: string;
  title: string;
  titleEn?: string | null;
  documentNumber?: string | null;
  issuedOn?: string | null;
  issuingAuthority?: string | null;
  confidentiality?: ConfidentialityLevel;
  periodLabel?: string | null;
  keywords?: string[];
  dueDate?: string | null;
  isDeleted?: boolean;
  criterionId: string;
  trainingProgramId: string;
  standardSetVersionId: string;
  ownerId: string;
  ownerName: string;
  orgUnitName: string;
  boxCode: string;
  updatedAt: string;
}

interface EditSessionRecord extends EditSessionDTO {
  editorId: string;
  editorEngine: string;
  lastSeenAt: string;
  endedAt: string | null;
  status: 'OPENED' | 'OPEN' | 'ACTIVE' | 'SAVED' | 'ABORTED' | 'CLOSED';
}

// --- Seeded QEMS v7 In-Memory Store backed by Private Filesystem ---
const profiles: UserProfileDTO[] = [
  {
    id: 'prof-owner-1',
    fullName: 'Nguyễn Minh Anh',
    email: 'minhanh@qems.edu.vn',
    orgUnitName: 'Khoa Công nghệ Thông tin',
    roleCode: RoleCode.EVIDENCE_OWNER,
    roleName: 'Phụ trách minh chứng',
  },
  {
    id: 'prof-approver-1',
    fullName: 'TS. Trần Quốc Bảo',
    email: 'quocbao@qems.edu.vn',
    orgUnitName: 'Phòng Đảm bảo Chất lượng',
    roleCode: RoleCode.APPROVER,
    roleName: 'Người phê duyệt ĐBCL',
  },
  {
    id: 'prof-viewer-1',
    fullName: 'ThS. Phạm Thu Hà',
    email: 'thuha@qems.edu.vn',
    orgUnitName: 'Khoa Công nghệ Thông tin',
    roleCode: RoleCode.VIEWER,
    roleName: 'Chuyên viên tra cứu (Chỉ xem)',
  },
];

const catalog: FilterCatalogDTO = {
  educationLevels: ['Đại học', 'Thạc sĩ'],
  majors: [
    { id: 'maj-cntt', code: '7480201', name: 'Công nghệ thông tin', educationLevel: 'Đại học' },
    { id: 'maj-khdl', code: '7480109', name: 'Khoa học dữ liệu', educationLevel: 'Đại học' },
    { id: 'maj-httt', code: '8480104', name: 'Hệ thống thông tin (ThS)', educationLevel: 'Thạc sĩ' },
  ],
  trainingPrograms: [
    {
      id: 'tp-cntt-2024',
      code: 'CTDT-CNTT-2024',
      ministryCode: '7480201',
      name: 'CTĐT Công nghệ thông tin K2024',
      nameEn: 'BSc in Information Technology (2024)',
      majorId: 'maj-cntt',
    },
    {
      id: 'tp-khdl-2024',
      code: 'CTDT-KHDL-2024',
      ministryCode: '7480109',
      name: 'CTĐT Khoa học dữ liệu K2024',
      nameEn: 'BSc in Data Science (2024)',
      majorId: 'maj-khdl',
    },
    {
      id: 'tp-httt-2025',
      code: 'CTDT-HTTT-2025',
      ministryCode: '8480104',
      name: 'CTĐT Thạc sĩ Hệ thống thông tin 2025',
      nameEn: 'MSc in Information Systems (2025)',
      majorId: 'maj-httt',
    },
  ],
  standardSetVersions: [
    {
      id: 'ssv-moet-04',
      code: 'MOET-04-2016',
      name: 'Thông tư 04/2016/TT-BGDĐT (CTĐT Đại học)',
      versionLabel: 'v2016.1',
      educationLevel: 'Đại học',
    },
    {
      id: 'ssv-aun-v4',
      code: 'AUN-QA-V4',
      name: 'Bộ tiêu chuẩn AUN-QA v4.0 (2020)',
      versionLabel: 'v4.0',
      educationLevel: 'Đại học',
    },
    {
      id: 'ssv-moet-ths',
      code: 'MOET-THS-2024',
      name: 'Bộ tiêu chuẩn kiểm định Thạc sĩ',
      versionLabel: 'v2024.1',
      educationLevel: 'Thạc sĩ',
    },
  ],
};

const standardsSeed = [
  {
    id: 'std-1',
    standardSetVersionId: 'ssv-moet-04',
    code: 'TC 01',
    name: 'Mục tiêu và chuẩn đầu ra của chương trình đào tạo',
    criteria: [
      { id: 'crit-1-1', code: 'Tiêu chí 1.1', name: 'Mục tiêu của CTĐT được xác định rõ ràng, phù hợp sứ mạng' },
      { id: 'crit-1-2', code: 'Tiêu chí 1.2', name: 'Chuẩn đầu ra được rà soát, cập nhật và công bố công khai' },
    ],
  },
  {
    id: 'std-2',
    standardSetVersionId: 'ssv-moet-04',
    code: 'TC 02',
    name: 'Bản mô tả chương trình đào tạo',
    criteria: [
      { id: 'crit-2-1', code: 'Tiêu chí 2.1', name: 'Bản mô tả CTĐT đầy đủ thông tin, cập nhật định kỳ' },
    ],
  },
  {
    id: 'std-aun-1',
    standardSetVersionId: 'ssv-aun-v4',
    code: 'Criterion 1',
    name: 'Expected Learning Outcomes (ELO)',
    criteria: [
      { id: 'crit-aun-1-1', code: '1.1', name: 'Programme aims and ELOs are clearly formulated and aligned' },
    ],
  },
  {
    id: 'std-ths-1',
    standardSetVersionId: 'ssv-moet-ths',
    code: 'TC 01 (ThS)',
    name: 'Mục tiêu và năng lực nghiên cứu sau đại học',
    criteria: [
      { id: 'crit-ths-1-1', code: 'Tiêu chí 1.1', name: 'Chuẩn đầu ra Thạc sĩ đáp ứng Khung trình độ Quốc gia bậc 7' },
    ],
  },
];

const templates: DocumentTemplateDTO[] = [
  {
    id: 'tpl-bm-01',
    code: 'BM-MC-01',
    name: 'Biên bản rà soát & xác nhận minh chứng',
    description: 'Mẫu DOCX chuẩn dùng cho các minh chứng họp Hội đồng Khoa học và Đào tạo.',
    standardSetVersionId: 'ssv-moet-04',
    status: 'APPROVED',
    isActive: true,
    schemaFields: [
      { key: 'document_number', label: 'Số văn bản / Biên bản', placeholder: 'Ví dụ: 14/BB-HĐKHCNTT' },
      { key: 'issued_date', label: 'Ngày ban hành', placeholder: 'Ví dụ: 15/11/2026' },
      { key: 'signer_name', label: 'Người ký xác nhận', placeholder: 'Ví dụ: PGS.TS. Lê Hoàng Nam' },
      {
        key: 'summary_content',
        label: 'Nội dung tóm tắt minh chứng',
        placeholder: 'Tóm tắt kết luận cuộc họp, các chỉ số và minh chứng đính kèm...',
        multiline: true,
      },
    ],
  },
  {
    id: 'tpl-bm-02',
    code: 'BM-MC-02',
    name: 'Phiếu tổng hợp minh chứng phục vụ tự đánh giá',
    description: 'Mẫu bảng tổng hợp nguồn minh chứng, nơi lưu trữ hộp hồ sơ và bản dịch tiếng Anh.',
    standardSetVersionId: 'ssv-moet-04',
    status: 'APPROVED',
    isActive: true,
    schemaFields: [
      { key: 'document_number', label: 'Mã phiếu tổng hợp', placeholder: 'Ví dụ: PT-01.01/2026' },
      { key: 'issued_date', label: 'Ngày lập phiếu', placeholder: 'Ví dụ: 18/12/2026' },
      { key: 'signer_name', label: 'Trưởng nhóm chuyên trách', placeholder: 'Ví dụ: Nguyễn Minh Anh' },
      {
        key: 'summary_content',
        label: 'Phạm vi tổng hợp & ghi chú dịch thuật',
        placeholder: 'Liệt kê các tài liệu gốc và bản dịch đối chiếu...',
        multiline: true,
      },
    ],
  },
  {
    id: 'tpl-bm-03',
    code: 'BM-AUN-01',
    name: 'Evidence Summary Sheet (AUN-QA Bilingual)',
    description: 'Song ngữ Việt - Anh phục vụ đánh giá ngoài AUN-QA v4.0.',
    standardSetVersionId: 'ssv-aun-v4',
    status: 'APPROVED',
    isActive: true,
    schemaFields: [
      { key: 'document_number', label: 'Document Reference No.', placeholder: 'e.g. AUN-ELO-2026-01' },
      { key: 'issued_date', label: 'Issue Date', placeholder: 'e.g. 2026-12-10' },
      { key: 'signer_name', label: 'Prepared / Verified By', placeholder: 'e.g. Dr. Tran Quoc Bao' },
      {
        key: 'summary_content',
        label: 'Bilingual Executive Summary',
        placeholder: 'Summary of alignment between ELOs, curriculum matrix, and stakeholder feedback...',
        multiline: true,
      },
    ],
  },
];

function loadInstitutionProfile(): InstitutionProfileDTO {
  const profilePath = path.resolve(process.cwd(), 'evidence_files', 'nd30', 'config', 'institution_profile.json');
  try {
    const raw = JSON.parse(fs.readFileSync(profilePath, 'utf8')) as InstitutionProfileDTO;
    return { ...raw, source: 'config_file', program_id: null };
  } catch {
    return {
      ten_co_quan_chu_quan: 'BỘ GIÁO DỤC VÀ ĐÀO TẠO',
      ten_co_quan: 'TRƯỜNG ĐẠI HỌC CÔNG NGHỆ MẪU QEMS',
      ky_hieu_co_quan: 'ĐHM',
      dia_danh: 'TP. Hồ Chí Minh',
      dia_chi: 'Số 01 Đường Mẫu, Phường Trung Tâm, TP. Mẫu',
      email: 'vanthu@qems-example.edu.vn',
      website: 'https://qems-example.edu.vn',
      dien_thoai: '028-0000-0000',
      fax: '028-0000-0001',
      danh_sach_nguoi_ky: [],
      danh_sach_don_vi_soan: [],
      noi_nhan_mac_dinh: {},
      source: 'fallback',
      program_id: null,
    };
  }
}

const storedFiles = new Map<string, StoredFileRecord>();
const evidences = new Map<string, EvidenceRecord>();
const versions = new Map<string, EvidenceVersionDTO>();
const currentVersionByEvidence = new Map<string, string>();
const editSessions = new Map<string, EditSessionRecord>();
const drafts = new Map<string, EvidenceDraftDTO>();
const auditLogs: AuditLogDTO[] = [];
let institutionProfile: InstitutionProfileDTO = loadInstitutionProfile();

// Active session tokens held in memory (server-authoritative RBAC)
const activeSessions = new Map<string, string>(); // token -> profileId

function resolveSafePrivatePath(storageKey: string): string {
  const resolved = path.resolve(PRIVATE_STORAGE_ROOT, storageKey);
  if (!resolved.startsWith(PRIVATE_STORAGE_ROOT + path.sep)) {
    throw new Error('Đường dẫn lưu trữ không hợp lệ.');
  }
  return resolved;
}

function savePrivateBinary(
  originalFilename: string,
  mimeType: string,
  buffer: Buffer,
  uploadedById: string,
  subdir: string
): StoredFileRecord {
  const cleanName = path.basename(originalFilename);
  const ext = path.extname(cleanName).toLowerCase();
  if (ext !== '.docx' && ext !== '.pdf') {
    throw new Error('Chỉ chấp nhận tập tin định dạng .docx hoặc .pdf.');
  }
  if (buffer.length === 0 || buffer.length > 50 * 1024 * 1024) {
    throw new Error('Kích thước tập tin không hợp lệ (tối đa 50MB).');
  }

  const sha256Hash = crypto.createHash('sha256').update(buffer).digest('hex');
  const safeSubdir = subdir.replace(/[^a-zA-Z0-9._-]/g, '_');
  const storageKey = path.join(safeSubdir, `${crypto.randomUUID()}${ext}`);
  const fullPath = resolveSafePrivatePath(storageKey);
  fs.mkdirSync(path.dirname(fullPath), { recursive: true });
  fs.writeFileSync(fullPath, buffer);

  const rec: StoredFileRecord = {
    id: crypto.randomUUID(),
    bucket: DEFAULT_BUCKET,
    originalFilename: cleanName,
    mimeType,
    sizeBytes: buffer.length,
    sha256Hash,
    storageKey,
    uploadedById,
    createdAt: new Date().toISOString(),
  };
  storedFiles.set(rec.id, rec);
  return rec;
}

function writeAudit(
  actor: UserProfileDTO,
  action: string,
  tableName: string,
  recordId: string,
  oldValues: Record<string, unknown> | null,
  newValues: Record<string, unknown> | null,
  evidenceId: string | null = null
) {
  auditLogs.unshift({
    id: crypto.randomUUID(),
    actorName: actor.fullName,
    action,
    tableName,
    recordId,
    evidenceId,
    oldValues,
    newValues,
    createdAt: new Date().toISOString(),
  });
}

function computeFormatCheck(contentText: string, docType?: string) {
  const text = (contentText || '').normalize('NFC');
  const issues: Array<Record<string, unknown>> = [];
  let score = 100;

  if (/[ \t]{2,}/.test(text)) {
    score -= 5;
    issues.push({
      rule_id: 'ND30.TEXT.01',
      severity: 'warning',
      location: 'Nội dung',
      message: 'Phát hiện khoảng trắng kép trong văn bản.',
      auto_fixable: true,
    });
  }
  if (/\b\d{1,2}\/\d{1,2}\/\d{4}\b/.test(text)) {
    score -= 4;
    issues.push({
      rule_id: 'ND30.TEXT.05',
      severity: 'warning',
      location: 'Ngày tháng',
      message: 'Nên ghi ngày tháng theo định dạng "ngày dd tháng m năm yyyy".',
      auto_fixable: false,
    });
  }
  if (!/số\s*:|mã/i.test(text)) {
    score -= 8;
    issues.push({
      rule_id: 'ND30.ELEM.04',
      severity: 'error',
      location: 'Phần đầu trang',
      message: 'Chưa nhận diện được số hoặc ký hiệu văn bản.',
      auto_fixable: false,
    });
  }
  const boundedScore = Math.max(0, Math.min(100, score));
  const grade: 'A' | 'B' | 'C' | 'D' =
    boundedScore >= 90 ? 'A' : boundedScore >= 75 ? 'B' : boundedScore >= 60 ? 'C' : 'D';
  const errorCount = issues.filter((i) => i.severity === 'error').length;
  const warningCount = issues.filter((i) => i.severity === 'warning').length;

  return {
    formatScore: boundedScore,
    formatGrade: grade,
    ruleSetVersion: 'ND30-2020.1',
    formatCheckJson: {
      rule_set_version: 'ND30-2020.1',
      detected_doc_type: docType || 'QD',
      total_score: boundedScore,
      format_score: boundedScore,
      text_score: boundedScore,
      grade,
      counts: { error: errorCount, warning: warningCount, info: 0 },
      issues,
    },
  };
}

function detectDuplicates(newVersion: EvidenceVersionDTO, actor: UserProfileDTO): DuplicateCandidateDTO[] {
  const matches: DuplicateCandidateDTO[] = [];
  for (const existing of versions.values()) {
    if (
      existing.evidenceId !== newVersion.evidenceId &&
      existing.storedFile.sha256Hash === newVersion.storedFile.sha256Hash
    ) {
      const ev = evidences.get(existing.evidenceId);
      const cand: DuplicateCandidateDTO = {
        id: crypto.randomUUID(),
        matchedVersionId: existing.id,
        matchedEvidenceCode: ev ? ev.code : existing.evidenceId,
        matchedVersionNo: existing.versionNo,
        sha256Hash: newVersion.storedFile.sha256Hash,
        similarityScore: 1,
        status: 'PENDING',
        detectedAt: new Date().toISOString(),
      };
      newVersion.duplicateCandidates.push(cand);
      matches.push(cand);
      writeAudit(actor, 'EVIDENCE_DETECT_DUPLICATE', 'evidence_duplicate_candidate', cand.id, null, {
        evidence_version_id: newVersion.id,
        matched_version_id: existing.id,
        sha256_hash: cand.sha256Hash,
      });
    }
  }
  return matches;
}

function pointCurrentVersion(ev: EvidenceRecord, newVer: EvidenceVersionDTO, actor: UserProfileDTO) {
  const prevId = currentVersionByEvidence.get(ev.id) ?? null;
  const prevVer = prevId ? versions.get(prevId) ?? null : null;

  if (prevVer && prevVer.status === EvidenceVersionStatus.APPROVED) {
    const oldStatus = prevVer.status;
    prevVer.status = EvidenceVersionStatus.SUPERSEDED;
    prevVer.updatedAt = new Date().toISOString();
    writeAudit(
      actor,
      'EVIDENCE_SUPERSEDE_VERSION',
      'evidence_version',
      prevVer.id,
      { status: oldStatus },
      { status: EvidenceVersionStatus.SUPERSEDED, superseded_by_version_id: newVer.id }
    );
  }

  currentVersionByEvidence.set(ev.id, newVer.id);
  ev.updatedAt = new Date().toISOString();
  writeAudit(
    actor,
    prevVer ? 'EVIDENCE_SUPERSEDE_VERSION' : 'EVIDENCE_CREATE_FROM_TEMPLATE',
    'evidence_current_version',
    ev.id,
    prevVer ? { current_version_id: prevVer.id, current_version_no: prevVer.versionNo } : null,
    { current_version_id: newVer.id, current_version_no: newVer.versionNo, status: newVer.status }
  );
}

// Seed initial realistic QEMS v7 records
function loadServerNotoFontBytes() {
  const fontsDir = path.resolve(process.cwd(), 'public', 'fonts');
  return {
    regular: fs.readFileSync(path.join(fontsDir, 'NotoSerif-Regular.ttf')),
    bold: fs.readFileSync(path.join(fontsDir, 'NotoSerif-Bold.ttf')),
    italic: fs.readFileSync(path.join(fontsDir, 'NotoSerif-Italic.ttf')),
    boldItalic: fs.readFileSync(path.join(fontsDir, 'NotoSerif-BoldItalic.ttf')),
  };
}

async function seedInitialData() {
  const owner = profiles[0];
  const approver = profiles[1];
  const serverFonts = loadServerNotoFontBytes();

  const seedItems: Array<{
    ev: EvidenceRecord;
    initialStatus: EvidenceVersionStatus;
    sourceType: VersionSourceType;
    languageCode: string;
    filename: string;
    content: string;
    note: string;
  }> = [
    {
      ev: {
        id: 'ev-h1-01-01-01',
        code: 'H1.01.01.01',
        title: 'Quyết định ban hành mục tiêu và chuẩn đầu ra CTĐT Công nghệ thông tin K2024',
        titleEn: 'Decision on Objectives and ELOs for BSc in IT (2024)',
        documentNumber: '412/QĐ-ĐHCNTT',
        issuedOn: '2026-09-10',
        issuingAuthority: 'Trường Đại học Công nghệ',
        confidentiality: ConfidentialityLevel.INTERNAL,
        periodLabel: '2025-2026',
        keywords: ['chuẩn đầu ra', 'ELO', 'CNTT', 'K2024'],
        dueDate: '2026-12-30',
        isDeleted: false,
        criterionId: 'crit-1-1',
        trainingProgramId: 'tp-cntt-2024',
        standardSetVersionId: 'ssv-moet-04',
        ownerId: owner.id,
        ownerName: owner.fullName,
        orgUnitName: owner.orgUnitName,
        boxCode: 'HOP-TC01-01',
        updatedAt: '2026-12-16T09:15:00.000Z',
      },
      initialStatus: EvidenceVersionStatus.DRAFT,
      sourceType: VersionSourceType.TEMPLATE,
      languageCode: 'vi',
      filename: 'H1.01.01.01_v1.docx',
      content:
        'QUYẾT ĐỊNH BAN HÀNH MỤC TIÊU VÀ CHUẨN ĐẦU RA CTĐT CNTT K2024\nSố văn bản: 412/QĐ-ĐHCNTT — Ngày ban hành: 10/09/2026\nĐơn vị chủ trì: Khoa Công nghệ Thông tin\nNội dung: Ban hành kèm theo Quyết định bản chuẩn đầu ra gồm 08 ELO, ánh xạ ma trận học phần theo Khung trình độ Quốc gia Việt Nam bậc 6.',
      note: 'Khởi tạo từ mẫu BM-MC-01, đang bổ sung phụ lục ánh xạ ELO',
    },
    {
      ev: {
        id: 'ev-h1-01-01-02',
        code: 'H1.01.01.02',
        title: 'Biên bản họp Hội đồng Khoa học và Đào tạo góp ý chuẩn đầu ra',
        titleEn: 'Minutes of Science & Training Council Review on ELOs',
        documentNumber: '18/BB-HĐKH',
        issuedOn: '2026-10-22',
        issuingAuthority: 'Hội đồng Khoa học và Đào tạo',
        confidentiality: ConfidentialityLevel.INTERNAL,
        periodLabel: '2025-2026',
        keywords: ['biên bản', 'hội đồng', 'chuẩn đầu ra'],
        dueDate: '2026-12-28',
        isDeleted: false,
        criterionId: 'crit-1-1',
        trainingProgramId: 'tp-cntt-2024',
        standardSetVersionId: 'ssv-moet-04',
        ownerId: owner.id,
        ownerName: owner.fullName,
        orgUnitName: owner.orgUnitName,
        boxCode: 'HOP-TC01-01',
        updatedAt: '2026-12-15T14:30:00.000Z',
      },
      initialStatus: EvidenceVersionStatus.SUBMITTED,
      sourceType: VersionSourceType.ONLYOFFICE_EDIT,
      languageCode: 'vi',
      filename: 'H1.01.01.02_v1.docx',
      content:
        'BIÊN BẢN HỌP HỘI ĐỒNG KHOA HỌC VÀ ĐÀO TẠO\nSố: 18/BB-HĐKH — Ngày: 22/10/2026\nThành phần tham dự: 11/12 thành viên Hội đồng cùng đại diện 03 doanh nghiệp CNTT.\nKết luận: Thống nhất thông qua điều chỉnh chuẩn đầu ra ngoại ngữ và năng lực kiến trúc hệ thống.',
      note: 'Đã biên tập hoàn thiện trên OnlyOffice, gửi Phòng ĐBCL duyệt',
    },
    {
      ev: {
        id: 'ev-h1-01-02-01',
        code: 'H1.01.02.01',
        title: 'Báo cáo khảo sát ý kiến nhà tuyển dụng về mức độ phù hợp chuẩn đầu ra',
        titleEn: 'Employer Survey Report on ELO Alignment',
        documentNumber: '09/BC-ĐBCL',
        issuedOn: '2026-12-01',
        issuingAuthority: 'Phòng Đảm bảo Chất lượng',
        confidentiality: ConfidentialityLevel.PUBLIC,
        periodLabel: '2025-2026',
        keywords: ['khảo sát', 'nhà tuyển dụng', 'CĐR'],
        dueDate: '2026-12-20',
        isDeleted: false,
        criterionId: 'crit-1-2',
        trainingProgramId: 'tp-cntt-2024',
        standardSetVersionId: 'ssv-moet-04',
        ownerId: owner.id,
        ownerName: owner.fullName,
        orgUnitName: owner.orgUnitName,
        boxCode: 'HOP-TC01-02',
        updatedAt: '2026-12-12T10:05:00.000Z',
      },
      initialStatus: EvidenceVersionStatus.APPROVED,
      sourceType: VersionSourceType.EXTERNAL_UPLOAD,
      languageCode: 'vi',
      filename: 'H1.01.02.01_KhaoSat_NTD_2026.pdf',
      content:
        'BÁO CÁO TỔNG HỢP KHẢO SÁT NHÀ TUYỂN DỤNG NĂM 2026\nMẫu khảo sát: 48 doanh nghiệp đối tác (tỷ lệ phản hồi 86%).\nĐánh giá mức độ đáp ứng CĐR: 4.35/5.00.',
      note: 'Bản scan PDF có dấu xác nhận của Ban Giám hiệu',
    },
    {
      ev: {
        id: 'ev-h1-02-01-01',
        code: 'H1.02.01.01',
        title: 'Bản mô tả chương trình đào tạo và đề cương chi tiết học phần K2024',
        titleEn: 'Programme Specification and Course Syllabi (2024)',
        documentNumber: '125/BMĐT-CNTT',
        issuedOn: '2026-08-25',
        issuingAuthority: 'Khoa Công nghệ Thông tin',
        confidentiality: ConfidentialityLevel.PUBLIC,
        periodLabel: '2025-2026',
        keywords: ['mô tả CTĐT', 'đề cương học phần'],
        dueDate: '2026-12-25',
        isDeleted: false,
        criterionId: 'crit-2-1',
        trainingProgramId: 'tp-cntt-2024',
        standardSetVersionId: 'ssv-moet-04',
        ownerId: owner.id,
        ownerName: owner.fullName,
        orgUnitName: owner.orgUnitName,
        boxCode: 'HOP-TC02-01',
        updatedAt: '2026-12-14T16:40:00.000Z',
      },
      initialStatus: EvidenceVersionStatus.REJECTED,
      sourceType: VersionSourceType.TEMPLATE,
      languageCode: 'vi',
      filename: 'H1.02.01.01_v1.docx',
      content:
        'BẢN MÔ TẢ CHƯƠNG TRÌNH ĐÀO TẠO CÔNG NGHỆ THÔNG TIN K2024\nTổng số tín chỉ: 132 tín chỉ.\nGhi chú: Cần bổ sung mã học phần tự chọn định hướng Trí tuệ nhân tạo.',
      note: 'Bản thảo v1 bị trả lại để bổ sung bảng quy đổi tín chỉ thực tập',
    },
    {
      ev: {
        id: 'ev-aun-01-01',
        code: 'A1.01.01.01',
        title: 'Programme Specification & ELO Alignment Matrix (Bilingual)',
        titleEn: 'Programme Specification & ELO Alignment Matrix (Bilingual)',
        documentNumber: 'AUN-ELO-2026-01',
        issuedOn: '2026-11-12',
        issuingAuthority: 'Faculty of Information Technology',
        confidentiality: ConfidentialityLevel.INTERNAL,
        periodLabel: '2026',
        keywords: ['AUN-QA', 'ELO', 'bilingual'],
        dueDate: '2027-01-15',
        isDeleted: false,
        criterionId: 'crit-aun-1-1',
        trainingProgramId: 'tp-khdl-2024',
        standardSetVersionId: 'ssv-aun-v4',
        ownerId: owner.id,
        ownerName: owner.fullName,
        orgUnitName: owner.orgUnitName,
        boxCode: 'BOX-AUN-01',
        updatedAt: '2026-12-16T08:20:00.000Z',
      },
      initialStatus: EvidenceVersionStatus.DRAFT,
      sourceType: VersionSourceType.TEMPLATE,
      languageCode: 'en',
      filename: 'A1.01.01.01_v1.docx',
      content:
        'AUN-QA v4.0 EVIDENCE SUMMARY — A1.01.01.01\nProgramme: Data Science BSc K2024\nAlignment between institutional vision, mission, and 7 programme ELOs verified.',
      note: 'Bản dịch song ngữ đang hoàn thiện thuật ngữ AUN-QA',
    },
    {
      ev: {
        id: 'ev-ths-01-01',
        code: 'M1.01.01.01',
        title: 'Quyết định ban hành chuẩn đầu ra trình độ Thạc sĩ Hệ thống thông tin',
        titleEn: 'Decision on MSc Information Systems ELOs',
        documentNumber: '520/QĐ-ĐHCNTT',
        issuedOn: '2026-10-02',
        issuingAuthority: 'Trường Đại học Công nghệ',
        confidentiality: ConfidentialityLevel.INTERNAL,
        periodLabel: '2025-2026',
        keywords: ['thạc sĩ', 'bậc 7', 'chuẩn đầu ra'],
        dueDate: '2026-12-18',
        isDeleted: false,
        criterionId: 'crit-ths-1-1',
        trainingProgramId: 'tp-httt-2025',
        standardSetVersionId: 'ssv-moet-ths',
        ownerId: owner.id,
        ownerName: owner.fullName,
        orgUnitName: owner.orgUnitName,
        boxCode: 'HOP-THS-01',
        updatedAt: '2026-12-11T11:10:00.000Z',
      },
      initialStatus: EvidenceVersionStatus.APPROVED,
      sourceType: VersionSourceType.TEMPLATE,
      languageCode: 'vi',
      filename: 'M1.01.01.01_v1.docx',
      content:
        'QUYẾT ĐỊNH BAN HÀNH CHUẨN ĐẦU RA THẠC SĨ HỆ THỐNG THÔNG TIN\nĐáp ứng Khung trình độ Quốc gia bậc 7, định hướng nghiên cứu ứng dụng.',
      note: 'Đã phê duyệt lưu kho minh chứng sau đại học',
    },
  ];

  for (const item of seedItems) {
    evidences.set(item.ev.id, item.ev);
    const isPdf = item.filename.endsWith('.pdf');
    const buf = isPdf
      ? Buffer.from(
          await buildPdfBytes(
            {
              contentText: item.content,
              title: item.ev.title,
              evidenceCode: item.ev.code,
              versionNo: 1,
              languageCode: item.languageCode,
            },
            { fontBytes: serverFonts }
          )
        )
      : buildDocxBuffer(`${item.ev.code} — ${item.ev.title}`, item.content.split('\n'));
    const mime = isPdf
      ? 'application/pdf'
      : 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

    const stored = savePrivateBinary(item.filename, mime, buf, owner.id, item.ev.code);
    const fmt = computeFormatCheck(item.content, item.ev.code.startsWith('A') ? 'BC' : 'QD');
    const isApproved = item.initialStatus === EvidenceVersionStatus.APPROVED;
    const verId = `ver-${item.ev.id}-1`;
    const ver: EvidenceVersionDTO = {
      id: verId,
      evidenceId: item.ev.id,
      versionNo: 1,
      languageCode: item.languageCode,
      status: item.initialStatus,
      statusLabel: STATUS_LABELS_VI[item.initialStatus],
      sourceType: item.sourceType,
      changeNote: item.note,
      contentText: item.content,
      formatScore: fmt.formatScore,
      formatGrade: fmt.formatGrade,
      ruleSetVersion: fmt.ruleSetVersion,
      formatCheckJson: fmt.formatCheckJson,
      approvedByName: isApproved ? approver.fullName : null,
      approvedAt: isApproved ? item.ev.updatedAt : null,
      createdByName: owner.fullName,
      createdAt: item.ev.updatedAt,
      updatedAt: item.ev.updatedAt,
      storedFile: {
        id: stored.id,
        bucket: stored.bucket,
        originalFilename: stored.originalFilename,
        mimeType: stored.mimeType,
        sizeBytes: stored.sizeBytes,
        sha256Hash: stored.sha256Hash,
        createdAt: stored.createdAt,
      },
      duplicateCandidates: [],
    };
    versions.set(ver.id, ver);
    currentVersionByEvidence.set(item.ev.id, ver.id);

    writeAudit(
      isApproved ? approver : owner,
      isApproved ? 'EVIDENCE_TRANSITION_STATUS' : 'EVIDENCE_CREATE_FROM_TEMPLATE',
      'evidence_version',
      ver.id,
      isApproved ? { status: EvidenceVersionStatus.SUBMITTED } : null,
      {
        evidence_code: item.ev.code,
        version_no: 1,
        status: item.initialStatus,
        stored_file_id: stored.id,
      },
      item.ev.id
    );
  }
}

// seedInitialData() runs asynchronously inside startServer()

// --- Auth Middleware ---
interface AuthedRequest extends Request {
  actor?: UserProfileDTO;
}

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  const profileId = activeSessions.get(token);
  const profile = profiles.find((p) => p.id === profileId);
  if (!profile) {
    res.status(401).json({ detail: 'Chưa xác thực phiên làm việc QEMS.' });
    return;
  }
  req.actor = profile;
  next();
}

async function startServer() {
  await seedInitialData();
  ensurePhysicalStorageRoot();
  const app = express();

  // Dedicated higher JSON limit solely for saving base64-encoded evidence binaries (up to 50 MB)
  app.post('/api/physical-storage/save-file', express.json({ limit: '70mb' }), (req, res) => {
    try {
      const folder = req.body?.folder && typeof req.body.folder === 'object' ? req.body.folder : {};
      const meta = req.body?.meta && typeof req.body.meta === 'object' ? req.body.meta : null;
      const fileName = typeof req.body?.fileName === 'string' ? req.body.fileName : '';
      const contentBase64 = typeof req.body?.contentBase64 === 'string' ? req.body.contentBase64 : '';
      if (!meta || !meta.id || !meta.code || !fileName || !contentBase64) {
        res.status(400).json({ detail: 'Thiếu thông tin tệp hoặc mã minh chứng để lưu vào kho vật lý.' });
        return;
      }
      const buffer = Buffer.from(contentBase64, 'base64');
      const saved = savePhysicalFile({
        folder,
        meta,
        fileName,
        buffer,
      });
      res.status(201).json(saved);
    } catch (err) {
      res.status(400).json({
        detail: err instanceof Error ? err.message : 'Không thể ghi tệp vào kho vật lý.',
      });
    }
  });

  app.use(express.json({ limit: '25mb' }));

  // --- Physical Evidence Folder Storage API (local disk mirror & backup) ---
  app.get('/api/physical-storage/status', (_req, res) => {
    try {
      res.json(listPhysicalStorageSnapshot());
    } catch (err) {
      res.status(500).json({
        detail: err instanceof Error ? err.message : 'Không thể đọc thư mục kho vật lý.',
      });
    }
  });

  app.post('/api/physical-storage/save-metadata', (req, res) => {
    try {
      const folder = req.body?.folder && typeof req.body.folder === 'object' ? req.body.folder : {};
      const meta = req.body?.meta && typeof req.body.meta === 'object' ? req.body.meta : null;
      if (!meta || !meta.id || !meta.code) {
        res.status(400).json({ detail: 'Thiếu thông tin mã minh chứng.' });
        return;
      }
      const saved = savePhysicalMetadata({ folder, meta });
      res.json(saved);
    } catch (err) {
      res.status(400).json({
        detail: err instanceof Error ? err.message : 'Không thể cập nhật thông tin thư mục minh chứng.',
      });
    }
  });

  app.post('/api/physical-storage/sync-tree', (req, res) => {
    try {
      const rawItems = Array.isArray(req.body?.items) ? req.body.items : [];
      if (rawItems.length === 0) {
        res.status(400).json({ detail: 'Danh sách cây minh chứng cần đồng bộ đang trống.' });
        return;
      }
      if (rawItems.length > 5000) {
        res.status(400).json({ detail: 'Số lượng mục đồng bộ vượt giới hạn cho phép.' });
        return;
      }
      const items = rawItems
        .filter((it: any) => it && typeof it === 'object' && it.meta && it.meta.id && it.meta.code)
        .map((it: any) => ({
          folder: it.folder && typeof it.folder === 'object' ? it.folder : {},
          meta: it.meta,
        }));
      const result = syncTreeDirectories({ items });
      res.json(result);
    } catch (err) {
      res.status(400).json({
        detail: err instanceof Error ? err.message : 'Đồng bộ cây thư mục vật lý thất bại.',
      });
    }
  });

  app.get('/api/physical-storage/download', (req, res) => {
    try {
      const relPath = typeof req.query.path === 'string' ? req.query.path : '';
      if (!relPath) {
        res.status(400).json({ detail: 'Thiếu đường dẫn tệp cần tải xuống.' });
        return;
      }
      const target = getSafeDownloadTarget(relPath);
      res.setHeader('Content-Type', target.mimeType);
      res.setHeader('Content-Length', String(target.sizeBytes));
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename*=UTF-8''${encodeURIComponent(target.fileName)}`
      );
      fs.createReadStream(target.fullPath).pipe(res);
    } catch (err) {
      res.status(400).json({
        detail: err instanceof Error ? err.message : 'Không thể tải tệp từ kho vật lý.',
      });
    }
  });

  app.get('/api/physical-storage/backup-zip', (_req, res) => {
    try {
      const { buffer } = createPhysicalBackupZipBuffer();
      const dateTag = new Date().toISOString().slice(0, 10);
      const zipName = `QEMS_kho_minh_chung_${dateTag}.zip`;
      res.setHeader('Content-Type', 'application/zip');
      res.setHeader('Content-Length', String(buffer.length));
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="${zipName}"`
      );
      res.end(buffer);
    } catch (err) {
      res.status(400).json({
        detail: err instanceof Error ? err.message : 'Không thể tạo bản sao lưu ZIP.',
      });
    }
  });

  app.post('/api/physical-storage/open-folder', (req, res) => {
    try {
      const remoteAddr = req.socket.remoteAddress || '';
      const isLoopback =
        remoteAddr === '127.0.0.1' ||
        remoteAddr === '::1' ||
        remoteAddr === '::ffff:127.0.0.1';
      if (!isLoopback) {
        res.status(403).json({
          detail: 'Chức năng mở File Explorer chỉ khả dụng khi chạy trực tiếp trên máy tính cục bộ.',
        });
        return;
      }
      const relPath = typeof req.body?.relativePath === 'string' ? req.body.relativePath : '';
      const targetDir = getSafeFolderTarget(relPath || undefined);
      const cmd =
        process.platform === 'win32'
          ? 'explorer.exe'
          : process.platform === 'darwin'
            ? 'open'
            : 'xdg-open';
      const child = spawn(cmd, [targetDir], { detached: true, stdio: 'ignore' });
      child.on('error', () => {
        // Ignore headless environments lacking GUI file manager
      });
      child.unref();
      res.json({ opened: true, path: targetDir });
    } catch (err) {
      res.status(400).json({
        detail: err instanceof Error ? err.message : 'Không thể mở thư mục trên máy tính.',
      });
    }
  });

  // Role session bootstrap for interactive RBAC testing (in-memory Bearer token, never localStorage)
  app.get('/api/auth/profiles', (_req, res) => {
    res.json({ profiles });
  });

  app.post('/api/auth/session', (req, res) => {
    const profileId = typeof req.body?.profileId === 'string' ? req.body.profileId : profiles[0].id;
    const found = profiles.find((p) => p.id === profileId);
    if (!found) {
      res.status(400).json({ detail: 'Hồ sơ người dùng không tồn tại.' });
      return;
    }
    const token = crypto.randomBytes(24).toString('hex');
    activeSessions.set(token, found.id);
    res.json({ token, profile: found });
  });

  // Catalog for top filter bar
  app.get('/api/evidence-files/catalog', requireAuth, (_req, res) => {
    res.json(catalog);
  });

  // Active DOCX templates (Group D)
  app.get('/api/evidence-files/templates', requireAuth, (req, res) => {
    const ssvId = typeof req.query.standard_set_version_id === 'string' ? req.query.standard_set_version_id : '';
    const filtered = ssvId ? templates.filter((t) => t.standardSetVersionId === ssvId) : templates;
    res.json(filtered.length > 0 ? filtered : templates);
  });

  // Institution profile for NĐ 30/2020 drafting module
  app.get('/api/evidence-files/institution-profile', requireAuth, (_req, res) => {
    res.json(institutionProfile);
  });

  app.put('/api/evidence-files/institution-profile', requireAuth, (req: AuthedRequest, res) => {
    const actor = req.actor!;
    if (!ADMIN_ROLES.has(actor.roleCode)) {
      res.status(403).json({ detail: 'Chỉ Quản trị viên hoặc Quản lý ĐBCL mới được cập nhật hồ sơ cơ quan.' });
      return;
    }
    const body = req.body ?? {};
    const strField = (val: unknown, fallback: string) => (typeof val === 'string' ? val.trim() : fallback);
    const prev = { ...institutionProfile };
    institutionProfile = {
      ten_co_quan_chu_quan: strField(body.ten_co_quan_chu_quan, institutionProfile.ten_co_quan_chu_quan),
      ten_co_quan: strField(body.ten_co_quan, institutionProfile.ten_co_quan),
      ky_hieu_co_quan: strField(body.ky_hieu_co_quan, institutionProfile.ky_hieu_co_quan),
      dia_danh: strField(body.dia_danh, institutionProfile.dia_danh),
      dia_chi: strField(body.dia_chi, institutionProfile.dia_chi),
      email: strField(body.email, institutionProfile.email),
      website: strField(body.website, institutionProfile.website),
      dien_thoai: strField(body.dien_thoai, institutionProfile.dien_thoai),
      fax: strField(body.fax, institutionProfile.fax),
      danh_sach_nguoi_ky: Array.isArray(body.danh_sach_nguoi_ky)
        ? body.danh_sach_nguoi_ky
        : institutionProfile.danh_sach_nguoi_ky,
      danh_sach_don_vi_soan: Array.isArray(body.danh_sach_don_vi_soan)
        ? body.danh_sach_don_vi_soan
        : institutionProfile.danh_sach_don_vi_soan,
      noi_nhan_mac_dinh:
        body.noi_nhan_mac_dinh && typeof body.noi_nhan_mac_dinh === 'object' && !Array.isArray(body.noi_nhan_mac_dinh)
          ? (body.noi_nhan_mac_dinh as Record<string, string[]>)
          : institutionProfile.noi_nhan_mac_dinh,
      source: 'database',
      program_id: typeof body.program_id === 'string' ? body.program_id : null,
    };
    writeAudit(actor, 'INSTITUTION_PROFILE_UPDATE', 'institution_profile', 'default', prev as unknown as Record<string, unknown>, institutionProfile as unknown as Record<string, unknown>);
    res.json(institutionProfile);
  });

  // Tree TC -> Tiêu chí -> Mã MC
  app.get('/api/evidence-files/tree', requireAuth, (req, res) => {
    const ssvId = typeof req.query.standard_set_version_id === 'string' ? req.query.standard_set_version_id : '';
    const tpId = typeof req.query.training_program_id === 'string' ? req.query.training_program_id : '';
    const statusFilter = typeof req.query.status === 'string' ? req.query.status : '';
    const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';

    const matchingStandards = standardsSeed.filter((s) => !ssvId || s.standardSetVersionId === ssvId);
    const result: StandardNodeDTO[] = matchingStandards.map((std) => ({
      id: std.id,
      code: std.code,
      name: std.name,
      criteria: std.criteria.map((crit) => {
        const matchedEvidences = Array.from(evidences.values())
          .filter((ev) => {
            if (ev.isDeleted) return false;
            if (ev.criterionId !== crit.id) return false;
            if (tpId && ev.trainingProgramId !== tpId) return false;
            const curVerId = currentVersionByEvidence.get(ev.id);
            const curVer = curVerId ? versions.get(curVerId) : undefined;
            if (statusFilter && curVer?.status !== statusFilter) return false;
            if (
              search &&
              !ev.code.toLowerCase().includes(search) &&
              !ev.title.toLowerCase().includes(search) &&
              !(ev.documentNumber || '').toLowerCase().includes(search) &&
              !ev.ownerName.toLowerCase().includes(search)
            ) {
              return false;
            }
            return true;
          })
          .sort((a, b) => a.code.localeCompare(b.code))
          .map((ev) => {
            const curVerId = currentVersionByEvidence.get(ev.id) ?? null;
            const curVer = curVerId ? versions.get(curVerId) ?? null : null;
            return {
              id: ev.id,
              code: ev.code,
              title: ev.title,
              titleEn: ev.titleEn ?? null,
              documentNumber: ev.documentNumber ?? null,
              issuedOn: ev.issuedOn ?? null,
              issuingAuthority: ev.issuingAuthority ?? null,
              confidentiality: ev.confidentiality ?? ConfidentialityLevel.INTERNAL,
              periodLabel: ev.periodLabel ?? null,
              keywords: ev.keywords ?? [],
              dueDate: ev.dueDate ?? null,
              ownerName: ev.ownerName,
              orgUnitName: ev.orgUnitName,
              trainingProgramId: ev.trainingProgramId,
              standardSetVersionId: ev.standardSetVersionId,
              boxCode: ev.boxCode,
              currentVersionId: curVer ? curVer.id : null,
              currentVersionNo: curVer ? curVer.versionNo : null,
              status: curVer ? curVer.status : null,
              statusLabel: curVer ? STATUS_LABELS_VI[curVer.status] : 'Chưa có tệp',
              storedFileId: curVer ? curVer.storedFile.id : null,
              originalFilename: curVer ? curVer.storedFile.originalFilename : null,
              formatScore: curVer ? curVer.formatScore ?? null : null,
              formatGrade: curVer ? curVer.formatGrade ?? null : null,
              duplicateCount: curVer ? curVer.duplicateCandidates.length : 0,
              updatedAt: ev.updatedAt,
            };
          });

        return {
          id: crit.id,
          code: crit.code,
          name: crit.name,
          evidences: matchedEvidences,
        };
      }),
    }));

    res.json({ standards: result });
  });

  // Draft persistence for ND30 drafting wizard (evidence_draft)
  app.get('/api/evidence-files/evidences/:evidenceId/draft', requireAuth, (req, res) => {
    const ev = evidences.get(req.params.evidenceId);
    if (!ev) {
      res.status(404).json({ detail: 'Không tìm thấy minh chứng.' });
      return;
    }
    res.json(drafts.get(ev.id) ?? null);
  });

  app.put('/api/evidence-files/evidences/:evidenceId/draft', requireAuth, (req: AuthedRequest, res) => {
    const actor = req.actor!;
    if (!EDITOR_ROLES.has(actor.roleCode)) {
      res.status(403).json({ detail: 'Vai trò hiện tại không có quyền lưu bản nháp soạn thảo.' });
      return;
    }
    const ev = evidences.get(req.params.evidenceId);
    if (!ev) {
      res.status(404).json({ detail: 'Không tìm thấy minh chứng.' });
      return;
    }
    const rawDocType = typeof req.body?.docType === 'string' ? req.body.docType.toUpperCase() : 'QD';
    if (!ALLOWED_DOC_TYPES.has(rawDocType as EvidenceDraftDTO['docType'])) {
      res.status(400).json({ detail: 'Loại văn bản không hợp lệ (chỉ chấp nhận QD, CV, TB, KH, BC, BB, TTR, HD).' });
      return;
    }
    const draftJson =
      req.body?.draftJson && typeof req.body.draftJson === 'object' && !Array.isArray(req.body.draftJson)
        ? (req.body.draftJson as Record<string, unknown>)
        : {};
    const now = new Date().toISOString();
    const existing = drafts.get(ev.id);
    const saved: EvidenceDraftDTO = {
      id: existing ? existing.id : crypto.randomUUID(),
      evidenceId: ev.id,
      docType: rawDocType as EvidenceDraftDTO['docType'],
      draftJson,
      createdByName: actor.fullName,
      createdAt: existing ? existing.createdAt : now,
      updatedAt: now,
    };
    drafts.set(ev.id, saved);
    writeAudit(
      actor,
      'ND30_SAVE_DRAFT',
      'evidence_draft',
      saved.id,
      existing ? { doc_type: existing.docType, updated_at: existing.updatedAt } : null,
      { evidence_id: ev.id, doc_type: saved.docType, updated_at: saved.updatedAt },
      ev.id
    );
    res.json(saved);
  });

  // Format check for ND30 compliance on a specific version
  app.post('/api/evidence-files/versions/:versionId/format-check', requireAuth, (req: AuthedRequest, res) => {
    const actor = req.actor!;
    const ver = versions.get(req.params.versionId);
    if (!ver) {
      res.status(404).json({ detail: 'Không tìm thấy phiên bản minh chứng.' });
      return;
    }
    const docType = typeof req.body?.docType === 'string' ? req.body.docType.toUpperCase() : undefined;
    const result = computeFormatCheck(ver.contentText, docType);
    const prev = {
      format_score: ver.formatScore ?? null,
      format_grade: ver.formatGrade ?? null,
      rule_set_version: ver.ruleSetVersion ?? null,
    };
    ver.formatScore = result.formatScore;
    ver.formatGrade = result.formatGrade;
    ver.ruleSetVersion = result.ruleSetVersion;
    ver.formatCheckJson = result.formatCheckJson;
    ver.updatedAt = new Date().toISOString();

    writeAudit(
      actor,
      'FORMAT_CHECK',
      'evidence_version',
      ver.id,
      prev,
      {
        format_score: ver.formatScore,
        format_grade: ver.formatGrade,
        rule_set_version: ver.ruleSetVersion,
      },
      ver.evidenceId
    );
    res.json({
      versionId: ver.id,
      formatScore: ver.formatScore,
      formatGrade: ver.formatGrade,
      ruleSetVersion: ver.ruleSetVersion,
      formatCheckJson: ver.formatCheckJson,
    });
  });

  // Version history for one evidence
  app.get('/api/evidence-files/evidences/:evidenceId/versions', requireAuth, (req, res) => {
    const list = Array.from(versions.values())
      .filter((v) => v.evidenceId === req.params.evidenceId)
      .sort((a, b) => b.versionNo - a.versionNo);
    res.json(list);
  });

  // Audit logs for one evidence (or all recent)
  app.get('/api/evidence-files/evidences/:evidenceId/audit-logs', requireAuth, (req, res) => {
    const evId = req.params.evidenceId;
    if (evId === 'all') {
      res.json(auditLogs.slice(0, 60));
      return;
    }
    const verIds = new Set(
      Array.from(versions.values())
        .filter((v) => v.evidenceId === evId)
        .map((v) => v.id)
    );
    const filtered = auditLogs.filter(
      (log) => log.evidenceId === evId || log.recordId === evId || verIds.has(log.recordId)
    );
    res.json(filtered);
  });

  // Create DOCX from Jinja2 Template
  app.post('/api/evidence-files/versions/create-from-template', requireAuth, (req: AuthedRequest, res) => {
    const actor = req.actor!;
    if (!EDITOR_ROLES.has(actor.roleCode)) {
      res.status(403).json({ detail: 'Vai trò hiện tại chỉ có quyền xem, không được tạo phiên bản mới.' });
      return;
    }
    const { evidenceId, templateId, contextData, changeNote } = req.body ?? {};
    const ev = evidences.get(evidenceId);
    const tpl = templates.find((t) => t.id === templateId);
    if (!ev || !tpl) {
      res.status(400).json({ detail: 'Không tìm thấy minh chứng hoặc mẫu tài liệu.' });
      return;
    }

    const nextNo =
      Array.from(versions.values())
        .filter((v) => v.evidenceId === ev.id)
        .reduce((max, v) => Math.max(max, v.versionNo), 0) + 1;

    const lines = [
      `Mã minh chứng: ${ev.code}`,
      `Tên minh chứng: ${ev.title}`,
      `Mẫu áp dụng: ${tpl.code} — ${tpl.name}`,
      `Đơn vị phụ trách: ${ev.orgUnitName}`,
      ...Object.entries(contextData || {}).map(([k, v]) => `${k}: ${String(v ?? '')}`),
    ];
    const docxBuffer = buildDocxBuffer(`${ev.code} — ${ev.title}`, lines);
    const filename = `${ev.code}_v${nextNo}.docx`;
    const stored = savePrivateBinary(
      filename,
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      docxBuffer,
      actor.id,
      ev.code
    );

    const now = new Date().toISOString();
    const contentText = lines.join('\n');
    const fmt = computeFormatCheck(contentText, 'QD');
    const ver: EvidenceVersionDTO = {
      id: crypto.randomUUID(),
      evidenceId: ev.id,
      versionNo: nextNo,
      languageCode: 'vi',
      status: EvidenceVersionStatus.DRAFT,
      statusLabel: STATUS_LABELS_VI[EvidenceVersionStatus.DRAFT],
      sourceType: VersionSourceType.TEMPLATE,
      changeNote: String(changeNote || `Khởi tạo từ mẫu ${tpl.code}`),
      contentText,
      formatScore: fmt.formatScore,
      formatGrade: fmt.formatGrade,
      ruleSetVersion: fmt.ruleSetVersion,
      formatCheckJson: fmt.formatCheckJson,
      createdByName: actor.fullName,
      createdAt: now,
      updatedAt: now,
      storedFile: {
        id: stored.id,
        bucket: stored.bucket,
        originalFilename: stored.originalFilename,
        mimeType: stored.mimeType,
        sizeBytes: stored.sizeBytes,
        sha256Hash: stored.sha256Hash,
        createdAt: stored.createdAt,
      },
      duplicateCandidates: [],
    };
    versions.set(ver.id, ver);
    writeAudit(
      actor,
      'EVIDENCE_CREATE_FROM_TEMPLATE',
      'evidence_version',
      ver.id,
      null,
      {
        evidence_id: ev.id,
        version_no: ver.versionNo,
        status: ver.status,
        template_id: tpl.id,
        stored_file_id: stored.id,
        sha256_hash: stored.sha256Hash,
      },
      ev.id
    );
    pointCurrentVersion(ev, ver, actor);
    detectDuplicates(ver, actor);

    res.status(201).json(ver);
  });

  // Upload external Word/PDF file
  app.post('/api/evidence-files/versions/upload', requireAuth, (req: AuthedRequest, res) => {
    const actor = req.actor!;
    if (!EDITOR_ROLES.has(actor.roleCode)) {
      res.status(403).json({ detail: 'Vai trò hiện tại không có quyền tải lên tập tin minh chứng.' });
      return;
    }
    const { evidenceId, filename, mimeType, base64Content, changeNote } = req.body ?? {};
    const ev = evidences.get(evidenceId);
    if (!ev || typeof filename !== 'string' || typeof base64Content !== 'string') {
      res.status(400).json({ detail: 'Dữ liệu tải lên không đầy đủ.' });
      return;
    }

    try {
      const buffer = Buffer.from(base64Content, 'base64');
      const stored = savePrivateBinary(
        filename,
        typeof mimeType === 'string' && mimeType
          ? mimeType
          : filename.toLowerCase().endsWith('.pdf')
          ? 'application/pdf'
          : 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        buffer,
        actor.id,
        ev.code
      );
      const nextNo =
        Array.from(versions.values())
          .filter((v) => v.evidenceId === ev.id)
          .reduce((max, v) => Math.max(max, v.versionNo), 0) + 1;

      const now = new Date().toISOString();
      const ver: EvidenceVersionDTO = {
        id: crypto.randomUUID(),
        evidenceId: ev.id,
        versionNo: nextNo,
        languageCode: 'vi',
        status: EvidenceVersionStatus.DRAFT,
        statusLabel: STATUS_LABELS_VI[EvidenceVersionStatus.DRAFT],
        sourceType: VersionSourceType.EXTERNAL_UPLOAD,
        changeNote: String(changeNote || `Tải lên tập tin ngoài (${stored.originalFilename})`),
        contentText: `Tập tin tải lên ngoài: ${stored.originalFilename}\nDung lượng: ${(stored.sizeBytes / 1024).toFixed(
          1
        )} KB\nSHA-256: ${stored.sha256Hash}`,
        createdByName: actor.fullName,
        createdAt: now,
        updatedAt: now,
        storedFile: {
          id: stored.id,
          bucket: stored.bucket,
          originalFilename: stored.originalFilename,
          mimeType: stored.mimeType,
          sizeBytes: stored.sizeBytes,
          sha256Hash: stored.sha256Hash,
          createdAt: stored.createdAt,
        },
        duplicateCandidates: [],
      };
      versions.set(ver.id, ver);
      writeAudit(
        actor,
        'EVIDENCE_UPLOAD_EXTERNAL',
        'evidence_version',
        ver.id,
        null,
        {
          evidence_id: ev.id,
          version_no: ver.versionNo,
          status: ver.status,
          original_filename: stored.originalFilename,
          sha256_hash: stored.sha256Hash,
        },
        ev.id
      );
      pointCurrentVersion(ev, ver, actor);
      const duplicates = detectDuplicates(ver, actor);

      res.status(201).json({ version: ver, duplicates });
    } catch (err) {
      res.status(400).json({ detail: err instanceof Error ? err.message : 'Lỗi tải tập tin.' });
    }
  });

  // Open OnlyOffice edit session (doc_edit_session)
  app.post('/api/evidence-files/versions/:versionId/edit-session', requireAuth, (req: AuthedRequest, res) => {
    const actor = req.actor!;
    if (!EDITOR_ROLES.has(actor.roleCode)) {
      res.status(403).json({ detail: 'Bạn không có quyền mở phiên biên tập OnlyOffice.' });
      return;
    }
    const ver = versions.get(req.params.versionId);
    if (!ver) {
      res.status(404).json({ detail: 'Không tìm thấy phiên bản minh chứng.' });
      return;
    }
    if (ver.status !== EvidenceVersionStatus.DRAFT && ver.status !== EvidenceVersionStatus.REJECTED) {
      res.status(400).json({
        detail: 'Chỉ được mở biên tập cho phiên bản ở trạng thái Đang soạn (DRAFT) hoặc Từ chối (REJECTED).',
      });
      return;
    }
    const ev = evidences.get(ver.evidenceId)!;
    const documentKey = `${ev.code}-v${ver.versionNo}-${crypto.randomBytes(4).toString('hex')}`;
    const openedAt = new Date().toISOString();
    const session: EditSessionRecord = {
      sessionId: crypto.randomUUID(),
      documentKey,
      evidenceVersionId: ver.id,
      filename: ver.storedFile.originalFilename,
      contentText: ver.contentText,
      editorEngine: 'ONLYOFFICE',
      openedAt,
      lastSeenAt: openedAt,
      endedAt: null,
      editorId: actor.id,
      status: 'OPENED',
    };
    editSessions.set(documentKey, session);
    writeAudit(
      actor,
      'EVIDENCE_OPEN_EDIT_SESSION',
      'doc_edit_session',
      session.sessionId,
      null,
      {
        evidence_version_id: ver.id,
        document_key: documentKey,
        editor_engine: session.editorEngine,
        status: session.status,
      },
      ev.id
    );
    res.status(201).json(session);
  });

  // Save OnlyOffice edit session -> creates new DRAFT version + closes session
  app.post('/api/evidence-files/edit-sessions/:documentKey/save', requireAuth, (req: AuthedRequest, res) => {
    const actor = req.actor!;
    const session = editSessions.get(req.params.documentKey);
    if (!session || (session.status !== 'OPEN' && session.status !== 'OPENED' && session.status !== 'ACTIVE')) {
      res.status(400).json({ detail: 'Phiên biên tập không tồn tại hoặc đã đóng.' });
      return;
    }
    const baseVer = versions.get(session.evidenceVersionId)!;
    const ev = evidences.get(baseVer.evidenceId)!;
    const updatedContent = typeof req.body?.contentText === 'string' ? req.body.contentText : baseVer.contentText;
    const changeNote = typeof req.body?.changeNote === 'string' ? req.body.changeNote : 'Lưu thay đổi từ OnlyOffice';

    const nextNo =
      Array.from(versions.values())
        .filter((v) => v.evidenceId === ev.id)
        .reduce((max, v) => Math.max(max, v.versionNo), 0) + 1;

    const docxBuffer = buildDocxBuffer(`${ev.code} — ${ev.title}`, updatedContent.split('\n'));
    const filename = `${ev.code}_v${nextNo}.docx`;
    const stored = savePrivateBinary(
      filename,
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      docxBuffer,
      actor.id,
      ev.code
    );

    const now = new Date().toISOString();
    const fmt = computeFormatCheck(updatedContent, 'QD');
    const newVer: EvidenceVersionDTO = {
      id: crypto.randomUUID(),
      evidenceId: ev.id,
      versionNo: nextNo,
      languageCode: baseVer.languageCode || 'vi',
      status: EvidenceVersionStatus.DRAFT,
      statusLabel: STATUS_LABELS_VI[EvidenceVersionStatus.DRAFT],
      sourceType: VersionSourceType.ONLYOFFICE_EDIT,
      changeNote,
      contentText: updatedContent,
      formatScore: fmt.formatScore,
      formatGrade: fmt.formatGrade,
      ruleSetVersion: fmt.ruleSetVersion,
      formatCheckJson: fmt.formatCheckJson,
      createdByName: actor.fullName,
      createdAt: now,
      updatedAt: now,
      storedFile: {
        id: stored.id,
        bucket: stored.bucket,
        originalFilename: stored.originalFilename,
        mimeType: stored.mimeType,
        sizeBytes: stored.sizeBytes,
        sha256Hash: stored.sha256Hash,
        createdAt: stored.createdAt,
      },
      duplicateCandidates: [],
    };
    versions.set(newVer.id, newVer);
    const prevSessionStatus = session.status;
    session.status = 'SAVED';
    session.lastSeenAt = now;
    session.endedAt = now;

    writeAudit(
      actor,
      'EVIDENCE_SAVE_EDIT_SESSION',
      'doc_edit_session',
      session.sessionId,
      { status: prevSessionStatus },
      { status: 'SAVED', new_version_id: newVer.id, version_no: nextNo },
      ev.id
    );
    pointCurrentVersion(ev, newVer, actor);
    detectDuplicates(newVer, actor);

    res.status(201).json(newVer);
  });

  // Transition version status (DRAFT -> SUBMITTED -> APPROVED / REJECTED)
  app.post('/api/evidence-files/versions/:versionId/transition', requireAuth, (req: AuthedRequest, res) => {
    const actor = req.actor!;
    const ver = versions.get(req.params.versionId);
    if (!ver) {
      res.status(404).json({ detail: 'Không tìm thấy phiên bản minh chứng.' });
      return;
    }
    const targetStatus = req.body?.targetStatus as EvidenceVersionStatus;
    const comment = typeof req.body?.comment === 'string' ? req.body.comment : '';

    if (!VALID_TRANSITIONS[ver.status]?.includes(targetStatus)) {
      res.status(400).json({
        detail: `Không thể chuyển trạng thái từ ${ver.status} sang ${targetStatus}.`,
      });
      return;
    }
    if (
      (targetStatus === EvidenceVersionStatus.APPROVED || targetStatus === EvidenceVersionStatus.REJECTED) &&
      !APPROVER_ROLES.has(actor.roleCode)
    ) {
      res.status(403).json({
        detail: 'Chỉ vai trò Người phê duyệt ĐBCL (APPROVER/QA_MANAGER) mới được phê duyệt hoặc từ chối.',
      });
      return;
    }
    if (
      (targetStatus === EvidenceVersionStatus.SUBMITTED || targetStatus === EvidenceVersionStatus.DRAFT) &&
      !EDITOR_ROLES.has(actor.roleCode)
    ) {
      res.status(403).json({ detail: 'Bạn không có quyền gửi duyệt hoặc mở lại bản thảo.' });
      return;
    }

    const oldStatus = ver.status;
    ver.status = targetStatus;
    ver.statusLabel = STATUS_LABELS_VI[targetStatus];
    ver.updatedAt = new Date().toISOString();

    const ev = evidences.get(ver.evidenceId)!;
    if (targetStatus === EvidenceVersionStatus.APPROVED) {
      ver.approvedByName = actor.fullName;
      ver.approvedAt = ver.updatedAt;
      for (const sibling of versions.values()) {
        if (sibling.evidenceId === ev.id && sibling.id !== ver.id && sibling.status === EvidenceVersionStatus.APPROVED) {
          sibling.status = EvidenceVersionStatus.SUPERSEDED;
          sibling.statusLabel = STATUS_LABELS_VI[EvidenceVersionStatus.SUPERSEDED];
          sibling.updatedAt = new Date().toISOString();
          writeAudit(
            actor,
            'EVIDENCE_SUPERSEDE_VERSION',
            'evidence_version',
            sibling.id,
            { status: EvidenceVersionStatus.APPROVED },
            { status: EvidenceVersionStatus.SUPERSEDED, superseded_by_version_id: ver.id },
            ev.id
          );
        }
      }
      currentVersionByEvidence.set(ev.id, ver.id);
    }

    ev.updatedAt = ver.updatedAt;
    writeAudit(
      actor,
      'EVIDENCE_TRANSITION_STATUS',
      'evidence_version',
      ver.id,
      { status: oldStatus },
      { status: targetStatus, comment },
      ev.id
    );

    res.json(ver);
  });

  // Permission-checked download endpoint (serves strictly from private directory outside static/public)
  app.get('/api/evidence-files/files/:fileId/download', requireAuth, (req, res) => {
    const fileRec = storedFiles.get(req.params.fileId);
    if (!fileRec) {
      res.status(404).json({ detail: 'Không tìm thấy tập tin yêu cầu.' });
      return;
    }
    try {
      const safePath = resolveSafePrivatePath(fileRec.storageKey);
      if (!fs.existsSync(safePath)) {
        res.status(404).json({ detail: 'Tập tin vật lý không còn tồn tại.' });
        return;
      }
      res.setHeader('Content-Type', fileRec.mimeType);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="${encodeURIComponent(fileRec.originalFilename)}"`
      );
      fs.createReadStream(safePath).pipe(res);
    } catch {
      res.status(400).json({ detail: 'Đường dẫn tập tin không hợp lệ.' });
    }
  });

  // Mount Vite dev middleware or production static assets
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`QEMS v7 Evidence Files server running on http://localhost:${PORT} (http://127.0.0.1:${PORT})`);
  });
}

startServer();

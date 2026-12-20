export enum EvidenceVersionStatus {
  EMPTY = 'EMPTY',
  DRAFT = 'DRAFT',
  SUBMITTED = 'SUBMITTED',
  APPROVED = 'APPROVED',
  SUPERSEDED = 'SUPERSEDED',
  REJECTED = 'REJECTED',
}

export enum VersionSourceType {
  TEMPLATE = 'TEMPLATE',
  EXTERNAL_UPLOAD = 'EXTERNAL_UPLOAD',
  ONLYOFFICE_EDIT = 'ONLYOFFICE_EDIT',
  RESTORE = 'RESTORE',
  AUTOFIX = 'AUTOFIX',
}

export enum ConfidentialityLevel {
  PUBLIC = 'PUBLIC',
  INTERNAL = 'INTERNAL',
  CONFIDENTIAL = 'CONFIDENTIAL',
  RESTRICTED = 'RESTRICTED',
}

export enum RoleCode {
  ADMIN = 'ADMIN',
  QA_MANAGER = 'QA_MANAGER',
  APPROVER = 'APPROVER',
  EVIDENCE_OWNER = 'EVIDENCE_OWNER',
  VIEWER = 'VIEWER',
}

export const STATUS_LABELS_VI: Record<EvidenceVersionStatus, string> = {
  [EvidenceVersionStatus.EMPTY]: 'Chưa có hồ sơ',
  [EvidenceVersionStatus.DRAFT]: 'Đang soạn',
  [EvidenceVersionStatus.SUBMITTED]: 'Chờ phê duyệt',
  [EvidenceVersionStatus.APPROVED]: 'Đã phê duyệt',
  [EvidenceVersionStatus.SUPERSEDED]: 'Đã thay thế',
  [EvidenceVersionStatus.REJECTED]: 'Từ chối',
};

export const SOURCE_LABELS_VI: Record<VersionSourceType, string> = {
  [VersionSourceType.TEMPLATE]: 'Mẫu DOCX',
  [VersionSourceType.EXTERNAL_UPLOAD]: 'Tải Word/PDF ngoài',
  [VersionSourceType.ONLYOFFICE_EDIT]: 'Biên tập OnlyOffice',
  [VersionSourceType.RESTORE]: 'Khôi phục phiên bản cũ',
  [VersionSourceType.AUTOFIX]: 'Tự sửa thể thức NĐ 30/2020',
};

export interface UserProfileDTO {
  id: string;
  username?: string;
  fullName: string;
  email: string;
  orgUnitName: string;
  roleCode: RoleCode;
  roleName: string;
  accountType?: 'INTERNAL' | 'EXTERNAL';
  isActive?: boolean;
}

export interface FilterCatalogDTO {
  educationLevels: string[];
  majors: Array<{ id: string; code: string; name: string; educationLevel: string }>;
  trainingPrograms: Array<{ id: string; code: string; ministryCode?: string; name: string; nameEn?: string; majorId: string }>;
  standardSetVersions: Array<{
    id: string;
    code: string;
    name: string;
    versionLabel: string;
    educationLevel: string;
  }>;
}

export interface DocumentTemplateDTO {
  id: string;
  code: string;
  name: string;
  description: string;
  standardSetVersionId: string;
  requirementId?: string | null;
  status?: 'DRAFT' | 'APPROVED' | 'ARCHIVED';
  isActive?: boolean;
  schemaFields: Array<{ key: string; label: string; placeholder: string; multiline?: boolean }>;
}

export interface StoredFileDTO {
  id: string;
  bucket?: string;
  originalFilename: string;
  mimeType: string;
  sizeBytes: number;
  sha256Hash: string;
  createdAt: string;
}

export interface DuplicateCandidateDTO {
  id: string;
  matchedVersionId: string;
  matchedEvidenceCode: string;
  matchedVersionNo: number;
  sha256Hash: string;
  matchReason?: string;
  similarityScore: number;
  status: 'PENDING' | 'CONFIRMED' | 'DISMISSED';
  detectedAt: string;
  resolvedAt?: string | null;
}

export interface EvidenceVersionDTO {
  id: string;
  evidenceId: string;
  versionNo: number;
  languageCode?: string;
  status: EvidenceVersionStatus;
  statusLabel: string;
  sourceType: VersionSourceType;
  changeNote: string;
  contentText: string;
  formatScore?: number | null;
  formatGrade?: 'A' | 'B' | 'C' | 'D' | null;
  ruleSetVersion?: string | null;
  formatCheckJson?: Record<string, unknown> | null;
  translatedFromVersionId?: string | null;
  approvedByName?: string | null;
  approvedAt?: string | null;
  createdByName: string;
  createdAt: string;
  updatedAt: string;
  storedFile: StoredFileDTO;
  duplicateCandidates: DuplicateCandidateDTO[];
}

export interface EvidenceDraftDTO {
  id: string;
  evidenceId: string;
  docType: 'QD' | 'CV' | 'TB' | 'KH' | 'BC' | 'BB' | 'TTR' | 'HD';
  draftJson: Record<string, unknown>;
  createdByName: string;
  createdAt: string;
  updatedAt: string;
}

export interface InstitutionProfileDTO {
  ten_co_quan_chu_quan: string;
  ten_co_quan: string;
  ky_hieu_co_quan: string;
  dia_danh: string;
  dia_chi: string;
  email: string;
  website: string;
  dien_thoai: string;
  fax: string;
  danh_sach_nguoi_ky: Array<{ ho_ten: string; chuc_vu: string; quyen_han_mac_dinh?: string | null }>;
  danh_sach_don_vi_soan: Array<{ ma_vt: string; ten: string }>;
  noi_nhan_mac_dinh: Record<string, string[]>;
  source?: string;
  program_id?: string | null;
}

export interface EvidenceNodeDTO {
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
  ownerName: string;
  orgUnitName: string;
  trainingProgramId: string;
  standardSetVersionId: string;
  boxCode: string;
  currentVersionId: string | null;
  currentVersionNo: number | null;
  status: EvidenceVersionStatus | null;
  statusLabel: string;
  storedFileId: string | null;
  originalFilename: string | null;
  formatScore?: number | null;
  formatGrade?: 'A' | 'B' | 'C' | 'D' | null;
  duplicateCount: number;
  updatedAt: string;
}

export interface CriterionNodeDTO {
  id: string;
  code: string;
  name: string;
  evidences: EvidenceNodeDTO[];
}

export interface StandardNodeDTO {
  id: string;
  code: string;
  name: string;
  criteria: CriterionNodeDTO[];
}

export interface AuditLogDTO {
  id: string;
  actorName: string;
  action: string;
  tableName: string;
  recordId: string;
  evidenceId?: string | null;
  oldValues: Record<string, unknown> | null;
  newValues: Record<string, unknown> | null;
  createdAt: string;
}

export interface EditSessionDTO {
  sessionId: string;
  documentKey: string;
  evidenceVersionId: string;
  filename: string;
  contentText: string;
  editorEngine?: string;
  openedAt: string;
  lastSeenAt?: string | null;
  endedAt?: string | null;
}

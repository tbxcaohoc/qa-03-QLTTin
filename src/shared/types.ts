export enum EvidenceVersionStatus {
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
}

export enum RoleCode {
  ADMIN = 'ADMIN',
  QA_MANAGER = 'QA_MANAGER',
  APPROVER = 'APPROVER',
  EVIDENCE_OWNER = 'EVIDENCE_OWNER',
  VIEWER = 'VIEWER',
}

export const STATUS_LABELS_VI: Record<EvidenceVersionStatus, string> = {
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
};

export interface UserProfileDTO {
  id: string;
  fullName: string;
  email: string;
  orgUnitName: string;
  roleCode: RoleCode;
  roleName: string;
}

export interface FilterCatalogDTO {
  educationLevels: string[];
  majors: Array<{ id: string; code: string; name: string; educationLevel: string }>;
  trainingPrograms: Array<{ id: string; code: string; name: string; majorId: string }>;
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
  schemaFields: Array<{ key: string; label: string; placeholder: string; multiline?: boolean }>;
}

export interface StoredFileDTO {
  id: string;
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
  similarityScore: number;
  status: 'PENDING' | 'CONFIRMED' | 'DISMISSED';
  detectedAt: string;
}

export interface EvidenceVersionDTO {
  id: string;
  evidenceId: string;
  versionNo: number;
  status: EvidenceVersionStatus;
  statusLabel: string;
  sourceType: VersionSourceType;
  changeNote: string;
  contentText: string;
  createdByName: string;
  createdAt: string;
  updatedAt: string;
  storedFile: StoredFileDTO;
  duplicateCandidates: DuplicateCandidateDTO[];
}

export interface EvidenceNodeDTO {
  id: string;
  code: string;
  title: string;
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
  openedAt: string;
}

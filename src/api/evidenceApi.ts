import {
  AuditLogDTO,
  DocumentTemplateDTO,
  DuplicateCandidateDTO,
  EditSessionDTO,
  EvidenceVersionDTO,
  EvidenceVersionStatus,
  FilterCatalogDTO,
  StandardNodeDTO,
  UserProfileDTO,
} from '../shared/types';

let memoryToken = '';

export function setAuthToken(token: string) {
  memoryToken = token;
}

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(init?.headers as Record<string, string> | undefined),
  };
  if (memoryToken) {
    headers.Authorization = `Bearer ${memoryToken}`;
  }
  const res = await fetch(url, { ...init, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.detail || `Yêu cầu thất bại (${res.status}).`);
  }
  return data as T;
}

export const evidenceApi = {
  listProfiles(): Promise<{ profiles: UserProfileDTO[] }> {
    return requestJson('/api/auth/profiles');
  },

  createSession(profileId?: string): Promise<{ token: string; profile: UserProfileDTO }> {
    return requestJson('/api/auth/session', {
      method: 'POST',
      body: JSON.stringify({ profileId }),
    });
  },

  getCatalog(): Promise<FilterCatalogDTO> {
    return requestJson('/api/evidence-files/catalog');
  },

  listTemplates(standardSetVersionId?: string): Promise<DocumentTemplateDTO[]> {
    const q = standardSetVersionId
      ? `?standard_set_version_id=${encodeURIComponent(standardSetVersionId)}`
      : '';
    return requestJson(`/api/evidence-files/templates${q}`);
  },

  getEvidenceTree(params: {
    standardSetVersionId: string;
    trainingProgramId?: string;
    status?: string;
    search?: string;
  }): Promise<{ standards: StandardNodeDTO[] }> {
    const sp = new URLSearchParams();
    sp.set('standard_set_version_id', params.standardSetVersionId);
    if (params.trainingProgramId) sp.set('training_program_id', params.trainingProgramId);
    if (params.status) sp.set('status', params.status);
    if (params.search) sp.set('search', params.search);
    return requestJson(`/api/evidence-files/tree?${sp.toString()}`);
  },

  listVersions(evidenceId: string): Promise<EvidenceVersionDTO[]> {
    return requestJson(`/api/evidence-files/evidences/${encodeURIComponent(evidenceId)}/versions`);
  },

  listAuditLogs(evidenceId: string): Promise<AuditLogDTO[]> {
    return requestJson(`/api/evidence-files/evidences/${encodeURIComponent(evidenceId)}/audit-logs`);
  },

  createFromTemplate(payload: {
    evidenceId: string;
    templateId: string;
    contextData: Record<string, string>;
    changeNote: string;
  }): Promise<EvidenceVersionDTO> {
    return requestJson('/api/evidence-files/versions/create-from-template', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  uploadExternalFile(payload: {
    evidenceId: string;
    filename: string;
    mimeType: string;
    base64Content: string;
    changeNote: string;
  }): Promise<{ version: EvidenceVersionDTO; duplicates: DuplicateCandidateDTO[] }> {
    return requestJson('/api/evidence-files/versions/upload', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  openEditSession(versionId: string): Promise<EditSessionDTO> {
    return requestJson(`/api/evidence-files/versions/${encodeURIComponent(versionId)}/edit-session`, {
      method: 'POST',
    });
  },

  saveEditSession(
    documentKey: string,
    payload: { contentText: string; changeNote: string }
  ): Promise<EvidenceVersionDTO> {
    return requestJson(`/api/evidence-files/edit-sessions/${encodeURIComponent(documentKey)}/save`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  transitionStatus(
    versionId: string,
    payload: { targetStatus: EvidenceVersionStatus; comment: string }
  ): Promise<EvidenceVersionDTO> {
    return requestJson(`/api/evidence-files/versions/${encodeURIComponent(versionId)}/transition`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async downloadFile(fileId: string, fallbackName: string): Promise<void> {
    const res = await fetch(`/api/evidence-files/files/${encodeURIComponent(fileId)}/download`, {
      headers: memoryToken ? { Authorization: `Bearer ${memoryToken}` } : {},
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.detail || 'Không có quyền tải xuống tập tin.');
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = fallbackName;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  },
};

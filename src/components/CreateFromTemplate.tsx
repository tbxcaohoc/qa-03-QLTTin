import React, { useEffect, useState } from 'react';
import { FilePlus2, Upload } from 'lucide-react';
import {
  DocumentTemplateDTO,
  DuplicateCandidateDTO,
  EvidenceNodeDTO,
  EvidenceVersionDTO,
} from '../shared/types';
import { evidenceApi } from '../api/evidenceApi';

interface CreateFromTemplateProps {
  evidence: EvidenceNodeDTO | null;
  templates: DocumentTemplateDTO[];
  canEdit: boolean;
  onVersionCreated: (version: EvidenceVersionDTO, duplicates?: DuplicateCandidateDTO[]) => void;
}

export function CreateFromTemplate({
  evidence,
  templates,
  canEdit,
  onVersionCreated,
}: CreateFromTemplateProps) {
  const [mode, setMode] = useState<'template' | 'upload'>('template');
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>(templates[0]?.id ?? '');
  const [formValues, setFormValues] = useState<Record<string, string>>({});
  const [changeNote, setChangeNote] = useState('');
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (templates.length > 0 && !templates.some((t) => t.id === selectedTemplateId)) {
      setSelectedTemplateId(templates[0].id);
    }
  }, [templates, selectedTemplateId]);

  const activeTemplate = templates.find((t) => t.id === selectedTemplateId) ?? templates[0];

  const handleFieldChange = (key: string, value: string) => {
    setFormValues((prev) => ({ ...prev, [key]: value }));
  };

  const handleCreateTemplate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!evidence || !activeTemplate) return;
    setErrorMsg(null);
    setSubmitting(true);
    try {
      const version = await evidenceApi.createFromTemplate({
        evidenceId: evidence.id,
        templateId: activeTemplate.id,
        contextData: formValues,
        changeNote: changeNote.trim() || `Tạo DOCX từ mẫu ${activeTemplate.code}`,
      });
      setChangeNote('');
      onVersionCreated(version);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Không thể tạo tệp DOCX từ mẫu.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleExternalUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!evidence || !uploadFile) return;
    setErrorMsg(null);

    const lower = uploadFile.name.toLowerCase();
    if (!lower.endsWith('.docx') && !lower.endsWith('.pdf')) {
      setErrorMsg('Chỉ chấp nhận định dạng tập tin Word (.docx) hoặc PDF (.pdf).');
      return;
    }

    setSubmitting(true);
    try {
      const arrayBuffer = await uploadFile.arrayBuffer();
      const bytes = new Uint8Array(arrayBuffer);
      let binary = '';
      for (let i = 0; i < bytes.byteLength; i++) {
        binary += String.fromCharCode(bytes[i]);
      }
      const base64Content = btoa(binary);

      const { version, duplicates } = await evidenceApi.uploadExternalFile({
        evidenceId: evidence.id,
        filename: uploadFile.name,
        mimeType:
          uploadFile.type ||
          (lower.endsWith('.pdf')
            ? 'application/pdf'
            : 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'),
        base64Content,
        changeNote: changeNote.trim() || `Tải lên tập tin ngoài (${uploadFile.name})`,
      });
      setUploadFile(null);
      setChangeNote('');
      onVersionCreated(version, duplicates);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Không thể tải lên tập tin.');
    } finally {
      setSubmitting(false);
    }
  };

  if (!evidence) {
    return (
      <div className="bg-white border border-slate-200 rounded-lg p-6 text-sm text-slate-500">
        Chọn một mã minh chứng ở danh sách bên trái để khởi tạo tập tin DOCX từ mẫu hoặc tải lên bản Word/PDF ngoài.
      </div>
    );
  }

  return (
    <section className="bg-white border border-slate-200 rounded-lg">
      <div className="flex flex-wrap items-center justify-between gap-4 px-5 py-4 border-b border-slate-200">
        <div>
          <h3 className="text-base font-semibold text-slate-900">Tạo lập &amp; Tải lên tập tin minh chứng</h3>
          <p className="text-xs text-slate-500 mt-0.5">
            <span className="font-mono font-medium text-slate-700">{evidence.code}</span>
            <span className="mx-1.5" aria-hidden="true">·</span>
            <span>{evidence.title}</span>
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'template'}
            onClick={() => {
              setMode('template');
              setErrorMsg(null);
            }}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              mode === 'template'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <FilePlus2 className="w-3.5 h-3.5" />
            Tạo DOCX từ mẫu
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'upload'}
            onClick={() => {
              setMode('upload');
              setErrorMsg(null);
            }}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              mode === 'upload'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Upload className="w-3.5 h-3.5" />
            Tải Word / PDF ngoài
          </button>
        </div>
      </div>

      <div className="p-5">
        {!canEdit && (
          <div className="mb-4 px-3.5 py-2.5 bg-amber-50 border border-amber-200 rounded-md text-xs text-amber-800">
            Vai trò hiện tại chỉ có quyền xem. Hãy chuyển sang vai trò Phụ trách minh chứng hoặc Người phê duyệt để tạo phiên bản mới.
          </div>
        )}

        {errorMsg && (
          <div className="mb-4 px-3.5 py-2.5 bg-red-50 border border-red-200 rounded-md text-xs text-red-700">
            {errorMsg}
          </div>
        )}

        {mode === 'template' ? (
          <form onSubmit={handleCreateTemplate} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Mẫu văn bản Jinja2 (document_template)
              </label>
              <select
                value={selectedTemplateId}
                onChange={(e) => setSelectedTemplateId(e.target.value)}
                disabled={!canEdit}
                className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-md text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 disabled:bg-slate-50"
              >
                {templates.map((tpl) => (
                  <option key={tpl.id} value={tpl.id}>
                    {tpl.code} — {tpl.name}
                  </option>
                ))}
              </select>
              {activeTemplate && (
                <p className="text-xs text-slate-500 mt-1">{activeTemplate.description}</p>
              )}
            </div>

            {activeTemplate && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {activeTemplate.schemaFields.map((field) => (
                  <div key={field.key} className={field.multiline ? 'md:col-span-2' : ''}>
                    <label className="block text-xs font-medium text-slate-700 mb-1.5">
                      {field.label}
                    </label>
                    {field.multiline ? (
                      <textarea
                        rows={3}
                        disabled={!canEdit}
                        value={formValues[field.key] ?? ''}
                        onChange={(e) => handleFieldChange(field.key, e.target.value)}
                        placeholder={field.placeholder}
                        className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 disabled:bg-slate-50"
                      />
                    ) : (
                      <input
                        type="text"
                        disabled={!canEdit}
                        value={formValues[field.key] ?? ''}
                        onChange={(e) => handleFieldChange(field.key, e.target.value)}
                        placeholder={field.placeholder}
                        className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-md text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 disabled:bg-slate-50"
                      />
                    )}
                  </div>
                ))}
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Ghi chú phiên bản (change_note)
              </label>
              <input
                type="text"
                disabled={!canEdit}
                value={changeNote}
                onChange={(e) => setChangeNote(e.target.value)}
                placeholder="Ví dụ: Khởi tạo bản thảo lần 1 theo mẫu chuẩn"
                className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-md text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 disabled:bg-slate-50"
              />
            </div>

            <div className="flex items-center justify-between pt-2 border-t border-slate-100">
              <span className="text-xs text-slate-500">
                Phiên bản mới tạo luôn có trạng thái Đang soạn (DRAFT) và tự động ghi audit_log.
              </span>
              <button
                type="submit"
                disabled={!canEdit || submitting || !activeTemplate}
                className="px-4 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md transition-colors disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
              >
                {submitting ? 'Đang khởi tạo...' : 'Tạo tệp DOCX'}
              </button>
            </div>
          </form>
        ) : (
          <form onSubmit={handleExternalUpload} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Chọn tập tin Word (.docx) hoặc PDF (.pdf)
              </label>
              <input
                type="file"
                accept=".docx,.pdf,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                disabled={!canEdit}
                onChange={(e) => setUploadFile(e.target.files?.[0] ?? null)}
                className="block w-full text-sm text-slate-700 file:mr-3 file:py-2 file:px-4 file:rounded-md file:border file:border-slate-300 file:text-xs file:font-medium file:bg-slate-50 file:text-slate-700 hover:file:bg-slate-100 cursor-pointer"
              />
              <p className="text-xs text-slate-500 mt-1.5">
                Tập tin được lưu vào kho nội bộ ngoài thư mục public, tính mã băm SHA-256 và tự động đối chiếu trùng lặp.
              </p>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Ghi chú cập nhật phiên bản
              </label>
              <input
                type="text"
                disabled={!canEdit}
                value={changeNote}
                onChange={(e) => setChangeNote(e.target.value)}
                placeholder="Ví dụ: Bản scan PDF có chữ ký và dấu xác nhận"
                className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-md text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 disabled:bg-slate-50"
              />
            </div>

            <div className="flex items-center justify-end pt-2 border-t border-slate-100">
              <button
                type="submit"
                disabled={!canEdit || submitting || !uploadFile}
                className="px-4 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md transition-colors disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
              >
                {submitting ? 'Đang tải lên...' : 'Tải lên phiên bản mới'}
              </button>
            </div>
          </form>
        )}
      </div>
    </section>
  );
}

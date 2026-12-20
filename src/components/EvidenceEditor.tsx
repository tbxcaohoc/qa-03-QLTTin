import React, { useEffect, useState } from 'react';
import { Download, FileEdit, Save, X } from 'lucide-react';
import {
  EditSessionDTO,
  EvidenceVersionDTO,
  EvidenceVersionStatus,
} from '../shared/types';
import { evidenceApi } from '../api/evidenceApi';

interface EvidenceEditorProps {
  version: EvidenceVersionDTO | null;
  canEdit: boolean;
  onVersionSaved: (newVersion: EvidenceVersionDTO) => void;
}

export function EvidenceEditor({ version, canEdit, onVersionSaved }: EvidenceEditorProps) {
  const [session, setSession] = useState<EditSessionDTO | null>(null);
  const [draftContent, setDraftContent] = useState('');
  const [changeNote, setChangeNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    setSession(null);
    setDraftContent(version?.contentText ?? '');
    setChangeNote('');
    setErrorMsg(null);
  }, [version?.id]);

  if (!version) {
    return (
      <section className="bg-white border border-slate-200 rounded-lg p-6 text-sm text-slate-500">
        Chưa có phiên bản minh chứng nào được chọn để biên tập.
      </section>
    );
  }

  const isEditableStatus =
    version.status === EvidenceVersionStatus.DRAFT ||
    version.status === EvidenceVersionStatus.REJECTED;

  const handleOpenSession = async () => {
    setErrorMsg(null);
    setBusy(true);
    try {
      const opened = await evidenceApi.openEditSession(version.id);
      setSession(opened);
      setDraftContent(opened.contentText);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Không thể mở phiên biên tập OnlyOffice.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveSession = async () => {
    if (!session) return;
    setErrorMsg(null);
    setBusy(true);
    try {
      const savedVersion = await evidenceApi.saveEditSession(session.documentKey, {
        contentText: draftContent,
        changeNote: changeNote.trim() || `Biên tập trực tuyến từ v${version.versionNo}`,
      });
      setSession(null);
      setChangeNote('');
      onVersionSaved(savedVersion);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Không thể lưu phiên biên tập.');
    } finally {
      setBusy(false);
    }
  };

  const handleDownload = async () => {
    setErrorMsg(null);
    try {
      await evidenceApi.downloadFile(version.storedFile.id, version.storedFile.originalFilename);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Tải xuống thất bại.');
    }
  };

  return (
    <section className="bg-white border border-slate-200 rounded-lg">
      <div className="flex flex-wrap items-center justify-between gap-4 px-5 py-4 border-b border-slate-200">
        <div>
          <h3 className="text-base font-semibold text-slate-900">Biên tập trực tuyến OnlyOffice</h3>
          <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
            <span className="font-mono text-slate-700">{version.storedFile.originalFilename}</span>
            <span className="mx-1.5" aria-hidden="true">·</span>
            <span>Phiên bản v{version.versionNo}</span>
            <span className="mx-1.5" aria-hidden="true">·</span>
            <span>{version.statusLabel}</span>
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleDownload}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Tải xuống tệp
          </button>

          {!session ? (
            <button
              type="button"
              disabled={!canEdit || !isEditableStatus || busy}
              onClick={handleOpenSession}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-md transition-colors disabled:opacity-45 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <FileEdit className="w-3.5 h-3.5" />
              {busy ? 'Đang mở phiên...' : 'Mở phiên biên tập'}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setSession(null)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 border border-slate-200 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
              Đóng phiên
            </button>
          )}
        </div>
      </div>

      <div className="p-5 space-y-4">
        {errorMsg && (
          <div className="px-3.5 py-2.5 bg-red-50 border border-red-200 rounded-md text-xs text-red-700">
            {errorMsg}
          </div>
        )}

        {session ? (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 pb-2 border-b border-slate-100">
              <span>
                Mã phiên tài liệu: <strong className="font-mono text-slate-800">{session.documentKey}</strong>
              </span>
              <span className="tabular-nums">
                Mở lúc {new Date(session.openedAt).toLocaleTimeString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })}
              </span>
            </div>

            <textarea
              rows={9}
              value={draftContent}
              onChange={(e) => setDraftContent(e.target.value)}
              className="w-full p-4 text-sm leading-relaxed font-sans bg-slate-50 border border-slate-300 rounded-md text-slate-900 focus:outline-none focus:bg-white focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
            />

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 pt-2 border-t border-slate-100">
              <input
                type="text"
                value={changeNote}
                onChange={(e) => setChangeNote(e.target.value)}
                placeholder="Ghi chú nội dung chỉnh sửa (tạo thành phiên bản v mới)..."
                className="flex-1 h-10 px-3 text-sm bg-white border border-slate-300 rounded-md text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              />
              <button
                type="button"
                disabled={busy}
                onClick={handleSaveSession}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md transition-colors disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Save className="w-4 h-4" />
                {busy ? 'Đang lưu...' : 'Lưu thành phiên bản mới'}
              </button>
            </div>
          </>
        ) : (
          <div className="space-y-3">
            <div className="p-4 bg-slate-50 border border-slate-200 rounded-md text-sm text-slate-800 whitespace-pre-wrap leading-relaxed">
              {version.contentText}
            </div>
            {!isEditableStatus && (
              <p className="text-xs text-slate-500">
                Phiên bản đang ở trạng thái <strong>{version.statusLabel}</strong> nên không cho phép biên tập trực tiếp. Tạo phiên bản mới từ mẫu hoặc tải tệp ngoài nếu cần cập nhật.
              </p>
            )}
          </div>
        )}
      </div>
    </section>
  );
}

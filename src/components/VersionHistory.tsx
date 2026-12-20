import React, { useState } from 'react';
import { AlertTriangle, Check, Download, RotateCcw, Send, X } from 'lucide-react';
import {
  EvidenceVersionDTO,
  EvidenceVersionStatus,
  SOURCE_LABELS_VI,
} from '../shared/types';
import { evidenceApi } from '../api/evidenceApi';

interface VersionHistoryProps {
  versions: EvidenceVersionDTO[];
  currentVersionId: string | null;
  selectedVersionId: string | null;
  canEdit: boolean;
  canApprove: boolean;
  onSelectVersion: (version: EvidenceVersionDTO) => void;
  onStatusChanged: () => void;
}

const STATUS_TEXT_CLASS: Record<EvidenceVersionStatus, string> = {
  [EvidenceVersionStatus.EMPTY]: 'text-slate-400',
  [EvidenceVersionStatus.DRAFT]: 'text-slate-700 font-medium',
  [EvidenceVersionStatus.SUBMITTED]: 'text-amber-700 font-medium',
  [EvidenceVersionStatus.APPROVED]: 'text-emerald-700 font-semibold',
  [EvidenceVersionStatus.SUPERSEDED]: 'text-slate-400 line-through',
  [EvidenceVersionStatus.REJECTED]: 'text-red-700 font-medium',
};

export function VersionHistory({
  versions,
  currentVersionId,
  selectedVersionId,
  canEdit,
  canApprove,
  onSelectVersion,
  onStatusChanged,
}: VersionHistoryProps) {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [actionComment, setActionComment] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const runTransition = async (versionId: string, targetStatus: EvidenceVersionStatus) => {
    setErrorMsg(null);
    setBusyId(versionId);
    try {
      await evidenceApi.transitionStatus(versionId, {
        targetStatus,
        comment: actionComment.trim(),
      });
      setActionComment('');
      onStatusChanged();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Không thể chuyển trạng thái phiên bản.');
    } finally {
      setBusyId(null);
    }
  };

  const handleDownload = async (v: EvidenceVersionDTO) => {
    setErrorMsg(null);
    try {
      await evidenceApi.downloadFile(v.storedFile.id, v.storedFile.originalFilename);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Không thể tải tệp.');
    }
  };

  return (
    <section className="bg-white border border-slate-200 rounded-lg">
      <div className="flex flex-wrap items-center justify-between gap-4 px-5 py-4 border-b border-slate-200">
        <div>
          <h3 className="text-base font-semibold text-slate-900">Lịch sử phiên bản (evidence_version)</h3>
          <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
            {versions.length} phiên bản · Phiên bản hiện hành được đồng bộ qua evidence_current_version
          </p>
        </div>

        <input
          type="text"
          value={actionComment}
          onChange={(e) => setActionComment(e.target.value)}
          placeholder="Nhận xét khi gửi duyệt / phê duyệt / từ chối..."
          className="w-full sm:w-80 h-9 px-3 text-xs bg-white border border-slate-300 rounded-md text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
        />
      </div>

      {errorMsg && (
        <div className="mx-5 mt-4 px-3.5 py-2.5 bg-red-50 border border-red-200 rounded-md text-xs text-red-700">
          {errorMsg}
        </div>
      )}

      {versions.length === 0 ? (
        <div className="p-6 text-sm text-slate-500">Chưa có phiên bản nào cho minh chứng này.</div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                <th className="py-2.5 px-4 whitespace-nowrap">Phiên bản</th>
                <th className="py-2.5 px-4">Tập tin &amp; Ghi chú</th>
                <th className="py-2.5 px-4 whitespace-nowrap">Nguồn</th>
                <th className="py-2.5 px-4 whitespace-nowrap">Người tạo</th>
                <th className="py-2.5 px-4 whitespace-nowrap">Trạng thái</th>
                <th className="py-2.5 px-4 text-right whitespace-nowrap">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {versions.map((v) => {
                const isCurrent = v.id === currentVersionId;
                const isSelected = v.id === selectedVersionId;
                const isBusy = busyId === v.id;

                return (
                  <tr
                    key={v.id}
                    onClick={() => onSelectVersion(v)}
                    className={`cursor-pointer transition-colors ${
                      isSelected ? 'bg-blue-50/60' : 'hover:bg-slate-50'
                    }`}
                  >
                    <td className="py-3 px-4 align-top whitespace-nowrap font-mono tabular-nums text-xs">
                      <span className="font-semibold text-slate-900">v{v.versionNo}</span>
                      {isCurrent && (
                        <span className="block text-[11px] font-sans text-blue-700 font-medium mt-0.5">
                          Hiện hành
                        </span>
                      )}
                    </td>

                    <td className="py-3 px-4 align-top">
                      <div className="font-mono text-xs text-slate-900 break-all">
                        {v.storedFile.originalFilename}
                      </div>
                      <div className="text-xs text-slate-500 mt-0.5">{v.changeNote}</div>
                      <div className="text-[11px] font-mono text-slate-400 mt-1 tabular-nums">
                        {(v.storedFile.sizeBytes / 1024).toFixed(1)} KB · SHA-256: {v.storedFile.sha256Hash.slice(0, 12)}
                      </div>
                      {v.duplicateCandidates.length > 0 && (
                        <div className="inline-flex items-center gap-1 mt-1.5 text-xs text-amber-700 font-medium">
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                          Trùng SHA-256 với{' '}
                          {v.duplicateCandidates
                            .map((d) => `${d.matchedEvidenceCode} (v${d.matchedVersionNo})`)
                            .join(', ')}
                        </div>
                      )}
                    </td>

                    <td className="py-3 px-4 align-top whitespace-nowrap text-xs text-slate-600">
                      {SOURCE_LABELS_VI[v.sourceType]}
                    </td>

                    <td className="py-3 px-4 align-top whitespace-nowrap text-xs text-slate-600">
                      <div>{v.createdByName}</div>
                      <div className="text-[11px] text-slate-400 tabular-nums mt-0.5">
                        {new Date(v.createdAt).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })}
                      </div>
                    </td>

                    <td className="py-3 px-4 align-top whitespace-nowrap text-xs">
                      <span className={STATUS_TEXT_CLASS[v.status]}>{v.statusLabel}</span>
                      <span className="block text-[11px] font-mono text-slate-400 mt-0.5">{v.status}</span>
                    </td>

                    <td
                      className="py-3 px-4 align-top text-right whitespace-nowrap"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="inline-flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleDownload(v)}
                          title="Tải xuống tập tin"
                          className="p-1.5 text-slate-600 hover:text-slate-900 border border-slate-200 rounded hover:bg-white cursor-pointer"
                        >
                          <Download className="w-3.5 h-3.5" />
                        </button>

                        {v.status === EvidenceVersionStatus.DRAFT && canEdit && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => runTransition(v.id, EvidenceVersionStatus.SUBMITTED)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded disabled:opacity-50 cursor-pointer"
                          >
                            <Send className="w-3 h-3" />
                            Gửi duyệt
                          </button>
                        )}

                        {v.status === EvidenceVersionStatus.REJECTED && canEdit && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => runTransition(v.id, EvidenceVersionStatus.DRAFT)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded disabled:opacity-50 cursor-pointer"
                          >
                            <RotateCcw className="w-3 h-3" />
                            Mở lại
                          </button>
                        )}

                        {v.status === EvidenceVersionStatus.SUBMITTED && canApprove && (
                          <>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => runTransition(v.id, EvidenceVersionStatus.APPROVED)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded disabled:opacity-50 cursor-pointer"
                            >
                              <Check className="w-3 h-3" />
                              Duyệt
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => runTransition(v.id, EvidenceVersionStatus.REJECTED)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-red-700 bg-white border border-red-300 hover:bg-red-50 rounded disabled:opacity-50 cursor-pointer"
                            >
                              <X className="w-3 h-3" />
                              Từ chối
                            </button>
                          </>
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
    </section>
  );
}

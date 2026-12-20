import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Archive,
  ChevronDown,
  ChevronRight,
  Download,
  ExternalLink,
  FileCode2,
  FileText,
  Folder,
  FolderOpen,
  FolderSync,
  HardDrive,
  RefreshCw,
  Search,
  X,
} from "lucide-react";
import { collectEvidencesForPhysicalSync } from "../api/evidenceService";
import {
  fetchPhysicalStorageStatus,
  getPhysicalBackupZipUrl,
  getPhysicalDownloadUrl,
  openPhysicalFolderApi,
  persistGeneratedVersionToPhysicalStorage,
  syncTreeToPhysicalStorageApi,
} from "../api/physicalStorageApi";
import { useContextStore } from "../store/useContextStore";
import { useQemsStore } from "../store/useQemsStore";
import { EmptyState, ErrorState, SkeletonRows } from "../components/common/ListStates";

function formatSize(bytes) {
  if (!bytes || bytes <= 0) return "0 B";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatTime(iso) {
  if (!iso) return "—";
  try {
    return new Date(iso).toLocaleString("vi-VN", {
      timeZone: "Asia/Ho_Chi_Minh",
      hour12: false,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return iso;
  }
}

function collectAllDirPaths(nodes, out = {}) {
  for (const node of nodes || []) {
    if (node.type === "dir") {
      out[node.relativePath] = true;
      collectAllDirPaths(node.children || [], out);
    }
  }
  return out;
}

function filterTree(nodes, query) {
  if (!query) return nodes;
  const q = query.toLowerCase();
  const out = [];
  for (const node of nodes || []) {
    if (node.type === "file") {
      if (node.name.toLowerCase().includes(q) || node.relativePath.toLowerCase().includes(q)) {
        out.push(node);
      }
      continue;
    }
    const matchedChildren = filterTree(node.children || [], query);
    if (node.name.toLowerCase().includes(q) || matchedChildren.length > 0) {
      out.push({
        ...node,
        children: node.name.toLowerCase().includes(q) ? node.children || [] : matchedChildren,
      });
    }
  }
  return out;
}

function collectExistingFiles(nodes, set = new Set()) {
  for (const node of nodes || []) {
    if (node.type === "file") {
      set.add(node.relativePath);
    } else {
      collectExistingFiles(node.children || [], set);
    }
  }
  return set;
}

function FileIcon({ name }) {
  const lower = String(name || "").toLowerCase();
  if (lower.endsWith(".pdf")) {
    return <FileText className="w-4 h-4 text-[#DC2626] shrink-0" />;
  }
  if (lower.endsWith(".json")) {
    return <FileCode2 className="w-4 h-4 text-[#D97706] shrink-0" />;
  }
  if (lower.endsWith(".docx")) {
    return <FileText className="w-4 h-4 text-[#2563EB] shrink-0" />;
  }
  return <FileText className="w-4 h-4 text-[#6B7280] shrink-0" />;
}

function PhysicalTreeRow({
  node,
  depth,
  expanded,
  onToggle,
  selectedPath,
  onSelect,
  onOpenFolder,
  forceExpand,
}) {
  const isDir = node.type === "dir";
  const isOpen = forceExpand || Boolean(expanded[node.relativePath]);
  const isSelected = selectedPath === node.relativePath;

  return (
    <li>
      <div
        className={`flex items-center gap-1.5 pr-2 py-1.5 rounded-lg text-xs transition-colors cursor-pointer group ${
          isSelected
            ? "bg-[var(--qems-accent-soft)] text-[var(--qems-accent)] font-semibold"
            : "text-[var(--qems-text-primary)] hover:bg-[var(--qems-bg-hover)]"
        }`}
        style={{ paddingLeft: `${8 + depth * 18}px` }}
        onClick={() => {
          onSelect(node);
          if (isDir) onToggle(node.relativePath);
        }}
      >
        {isDir ? (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggle(node.relativePath);
            }}
            aria-label={isOpen ? "Thu gọn thư mục" : "Mở rộng thư mục"}
            className="p-0.5 text-[var(--qems-text-muted)] hover:text-[var(--qems-text-primary)] shrink-0"
          >
            {isOpen ? (
              <ChevronDown className="w-3.5 h-3.5" />
            ) : (
              <ChevronRight className="w-3.5 h-3.5" />
            )}
          </button>
        ) : (
          <span className="w-4 shrink-0" />
        )}

        {isDir ? (
          isOpen ? (
            <FolderOpen className="w-4 h-4 text-[#D97706] shrink-0" />
          ) : (
            <Folder className="w-4 h-4 text-[#D97706] shrink-0" />
          )
        ) : (
          <FileIcon name={node.name} />
        )}

        <span className="truncate flex-1" title={node.relativePath}>
          {node.name}
        </span>

        {isDir ? (
          <span className="text-[11px] font-mono tabular-nums text-[var(--qems-text-muted)] shrink-0">
            {node.fileCount || 0} tệp
          </span>
        ) : (
          <span className="text-[11px] font-mono tabular-nums text-[var(--qems-text-muted)] shrink-0">
            {formatSize(node.sizeBytes)}
          </span>
        )}

        {isDir ? (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onOpenFolder(node.relativePath);
            }}
            title="Mở thư mục này trên máy tính"
            className="opacity-0 group-hover:opacity-100 p-1 rounded hover:bg-white/70 text-[var(--qems-text-muted)] hover:text-[var(--qems-accent)] transition-opacity shrink-0"
          >
            <ExternalLink className="w-3.5 h-3.5" />
          </button>
        ) : (
          <a
            href={getPhysicalDownloadUrl(node.relativePath)}
            download={node.name}
            onClick={(e) => e.stopPropagation()}
            title="Tải tệp xuống"
            className="opacity-0 group-hover:opacity-100 p-1 rounded hover:bg-white/70 text-[var(--qems-text-muted)] hover:text-[var(--qems-accent)] transition-opacity shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
          </a>
        )}
      </div>

      {isDir && isOpen && node.children?.length > 0 && (
        <ul className="space-y-0.5">
          {node.children.map((child) => (
            <PhysicalTreeRow
              key={child.relativePath}
              node={child}
              depth={depth + 1}
              expanded={expanded}
              onToggle={onToggle}
              selectedPath={selectedPath}
              onSelect={onSelect}
              onOpenFolder={onOpenFolder}
              forceExpand={forceExpand}
            />
          ))}
        </ul>
      )}
    </li>
  );
}

export default function KhoVatLyPage() {
  const standardSetId = useContextStore((s) => s.standardSetId);
  const programId = useContextStore((s) => s.programId);
  const addToast = useQemsStore((s) => s.addToast);

  const [snapshot, setSnapshot] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [syncing, setSyncing] = useState(false);
  const [syncProgress, setSyncProgress] = useState({ current: 0, total: 0, label: "" });
  const [includePdfSync, setIncludePdfSync] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [expanded, setExpanded] = useState({});
  const [selectedNode, setSelectedNode] = useState(null);

  const loadSnapshot = useCallback(async (expandInitial = false) => {
    setLoading(true);
    setError("");
    try {
      const data = await fetchPhysicalStorageStatus();
      setSnapshot(data);
      if (expandInitial && data?.tree?.length) {
        const init = {};
        for (const top of data.tree) {
          if (top.type === "dir") {
            init[top.relativePath] = true;
            for (const sub of top.children || []) {
              if (sub.type === "dir") init[sub.relativePath] = true;
            }
          }
        }
        setExpanded((prev) => (Object.keys(prev).length > 0 ? prev : init));
      }
    } catch (err) {
      setError(err?.message || "Không thể đọc thông tin thư mục vật lý.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSnapshot(true);
  }, [loadSnapshot]);

  const handleToggle = useCallback((relPath) => {
    setExpanded((prev) => ({ ...prev, [relPath]: !prev[relPath] }));
  }, []);

  const handleExpandAll = () => {
    if (!snapshot?.tree) return;
    setExpanded(collectAllDirPaths(snapshot.tree));
  };

  const handleCollapseAll = () => setExpanded({});

  const handleOpenFolder = async (relativePath = "") => {
    try {
      const res = await openPhysicalFolderApi(relativePath);
      addToast({
        type: "success",
        title: "Đã mở thư mục trên máy tính",
        message: res.path || "kho_minh_chung",
      });
    } catch (err) {
      addToast({
        type: "warning",
        title: "Không mở được File Explorer",
        message:
          err?.message ||
          "Tính năng mở trực tiếp thư mục chỉ khả dụng khi chạy ứng dụng trên máy tính cá nhân.",
      });
    }
  };

  const handleSyncFullTree = async () => {
    if (syncing) return;
    setSyncing(true);
    setSyncProgress({ current: 0, total: 1, label: "Đang khởi tạo cấu trúc thư mục..." });
    try {
      const { items, fileTasks } = collectEvidencesForPhysicalSync({
        standardSetId,
        programId,
      });
      await syncTreeToPhysicalStorageApi(items);

      const latest = await fetchPhysicalStorageStatus();
      const existingFiles = collectExistingFiles(latest?.tree || []);

      // Chỉ xuất/ghi các tệp còn thiếu (hoặc tệp tải lên nhị phân thật) để đồng bộ nhanh
      const pendingTasks = fileTasks.filter((task) => {
        if (task.fileBlob instanceof Blob) return true;
        const verName = task.version.fileName || `${task.evidence.code}_v${task.version.versionNo || 1}.docx`;
        const alreadyExists = Array.from(existingFiles).some(
          (rel) => rel.endsWith(`/${task.evidence.code}/${verName}`)
        );
        return !alreadyExists || includePdfSync;
      });

      const total = Math.max(1, pendingTasks.length);
      let syncedFiles = 0;
      for (const task of pendingTasks) {
        setSyncProgress({
          current: syncedFiles,
          total,
          label: `Đang lưu ${task.version.fileName || task.evidence.code}...`,
        });
        await persistGeneratedVersionToPhysicalStorage({
          evidence: task.evidence,
          version: task.version,
          fileBlob: task.fileBlob,
          includePdf: includePdfSync && !(task.fileBlob instanceof Blob),
          treeLoc: task.treeLoc,
        });
        syncedFiles += 1;
      }

      setSyncProgress({ current: total, total, label: "Hoàn tất đồng bộ." });
      await loadSnapshot(true);
      addToast({
        type: "success",
        title: "Đã đồng bộ kho vật lý",
        message: `Đã cập nhật ${items.length} thư mục mã minh chứng và ${syncedFiles} tệp tài liệu.`,
      });
    } catch (err) {
      addToast({
        type: "error",
        title: "Đồng bộ kho vật lý thất bại",
        message: err?.message || "Không thể ghi dữ liệu xuống thư mục cục bộ.",
      });
    } finally {
      setSyncing(false);
    }
  };

  const filteredTree = useMemo(
    () => filterTree(snapshot?.tree || [], searchQuery.trim()),
    [snapshot?.tree, searchQuery]
  );

  return (
    <div className="flex-1 min-h-0 flex flex-col gap-4">
      {/* Header & actions */}
      <div className="bg-[var(--qems-bg-surface)] border border-[var(--qems-border)] rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1 min-w-0">
            <div className="flex items-center gap-2">
              <Archive className="w-5 h-5 text-[var(--qems-accent)] shrink-0" />
              <h1 className="text-base font-bold text-[var(--qems-text-primary)]">
                Kho vật lý & Sao lưu minh chứng
              </h1>
            </div>
            <p className="text-xs text-[var(--qems-text-secondary)]">
              Tự động lưu trữ cây thư mục và mọi tệp Word/PDF phát sinh trong quá trình soạn thảo,
              biên tập, tải lên và khôi phục phiên bản ngay trên máy tính nội bộ.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleSyncFullTree}
              disabled={syncing}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[var(--qems-accent)] hover:opacity-95 disabled:opacity-60 rounded-lg transition-opacity"
            >
              <FolderSync className={`w-3.5 h-3.5 ${syncing ? "animate-spin" : ""}`} />
              {syncing ? "Đang đồng bộ..." : "Đồng bộ cây & tệp"}
            </button>

            <button
              type="button"
              onClick={() => handleOpenFolder("")}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[var(--qems-text-primary)] bg-[var(--qems-bg-subtle)] hover:bg-[var(--qems-accent-soft)] hover:text-[var(--qems-accent)] border border-[var(--qems-border)] rounded-lg transition-colors"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              Mở thư mục trên máy
            </button>

            <a
              href={getPhysicalBackupZipUrl()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#15803D] bg-[#DCFCE7] hover:bg-[#BBF7D0] border border-[#86EFAC] rounded-lg transition-colors"
            >
              <Download className="w-3.5 h-3.5" />
              Tải sao lưu (.ZIP)
            </a>

            <button
              type="button"
              onClick={() => loadSnapshot(false)}
              disabled={loading || syncing}
              title="Làm mới danh sách"
              className="p-1.5 text-[var(--qems-text-muted)] hover:text-[var(--qems-text-primary)] hover:bg-[var(--qems-bg-hover)] border border-[var(--qems-border)] rounded-lg transition-colors"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
            </button>
          </div>
        </div>

        {/* Summary stats row */}
        <div className="grid grid-cols-1 md:grid-cols-4 gap-2.5 pt-1">
          <div className="md:col-span-2 flex items-center gap-2.5 px-3 py-2 rounded-lg bg-[var(--qems-bg-subtle)] border border-[var(--qems-border)] min-w-0">
            <HardDrive className="w-4 h-4 text-[var(--qems-accent)] shrink-0" />
            <div className="min-w-0">
              <div className="text-[11px] text-[var(--qems-text-muted)]">Đường dẫn vật lý</div>
              <div
                className="text-xs font-mono font-semibold text-[var(--qems-text-primary)] truncate"
                title={snapshot?.rootDir || "kho_minh_chung"}
              >
                {snapshot?.rootDir || "kho_minh_chung"}
              </div>
            </div>
          </div>

          <div className="px-3 py-2 rounded-lg bg-[var(--qems-bg-subtle)] border border-[var(--qems-border)]">
            <div className="text-[11px] text-[var(--qems-text-muted)]">Thư mục / Tệp đã lưu</div>
            <div className="text-xs font-mono font-semibold text-[var(--qems-text-primary)] tabular-nums">
              {snapshot?.totalDirs ?? 0} thư mục • {snapshot?.totalFiles ?? 0} tệp
            </div>
          </div>

          <div className="px-3 py-2 rounded-lg bg-[var(--qems-bg-subtle)] border border-[var(--qems-border)]">
            <div className="text-[11px] text-[var(--qems-text-muted)]">Dung lượng & Cập nhật</div>
            <div className="text-xs font-mono font-semibold text-[var(--qems-text-primary)] tabular-nums">
              {formatSize(snapshot?.totalBytes ?? 0)}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--qems-text-secondary)]">
          <label className="inline-flex items-center gap-2 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={includePdfSync}
              onChange={(e) => setIncludePdfSync(e.target.checked)}
              className="rounded border-[var(--qems-border)]"
            />
            Kèm bản PDF khi đồng bộ hàng loạt (tệp soạn mới từ mẫu NĐ 30 luôn tự lưu cả Word + PDF)
          </label>
          {snapshot?.updatedAt && (
            <span className="text-[11px] text-[var(--qems-text-muted)]">
              Cập nhật lúc: {formatTime(snapshot.updatedAt)}
            </span>
          )}
        </div>

        {syncing && (
          <div className="space-y-1">
            <div className="flex items-center justify-between text-[11px] text-[var(--qems-text-secondary)]">
              <span className="truncate">{syncProgress.label}</span>
              <span className="font-mono tabular-nums shrink-0">
                {syncProgress.current}/{syncProgress.total}
              </span>
            </div>
            <div className="h-1.5 w-full rounded-full bg-[var(--qems-bg-subtle)] overflow-hidden">
              <div
                className="h-full bg-[var(--qems-accent)] transition-all duration-200"
                style={{
                  width: `${Math.min(100, Math.round((syncProgress.current / Math.max(1, syncProgress.total)) * 100))}%`,
                }}
              />
            </div>
          </div>
        )}
      </div>

      {/* Main split pane: Tree browser + Selected node inspector */}
      <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 bg-[var(--qems-bg-surface)] border border-[var(--qems-border)] rounded-xl flex flex-col min-h-[360px]">
          <div className="p-3 border-b border-[var(--qems-border)] flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[180px]">
              <Search className="w-3.5 h-3.5 text-[var(--qems-text-muted)] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Tìm thư mục hoặc tên tệp..."
                className="w-full h-8 pl-8 pr-7 text-xs bg-[var(--qems-bg-subtle)] border border-[var(--qems-border)] rounded-lg focus:outline-none focus:bg-white focus:border-[var(--qems-accent)]"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  aria-label="Xóa tìm kiếm"
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-[var(--qems-text-muted)] hover:text-[var(--qems-text-primary)]"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
            <button
              type="button"
              onClick={handleExpandAll}
              className="px-2.5 py-1.5 text-xs font-medium bg-[var(--qems-bg-subtle)] hover:bg-[var(--qems-accent-soft)] border border-[var(--qems-border)] rounded-lg"
            >
              Mở hết
            </button>
            <button
              type="button"
              onClick={handleCollapseAll}
              className="px-2.5 py-1.5 text-xs font-medium bg-[var(--qems-bg-subtle)] hover:bg-[var(--qems-accent-soft)] border border-[var(--qems-border)] rounded-lg"
            >
              Thu gọn
            </button>
          </div>

          <div className="flex-1 overflow-y-auto qems-scroll p-2">
            {loading && !snapshot ? (
              <SkeletonRows rows={6} />
            ) : error ? (
              <ErrorState message={error} onRetry={() => loadSnapshot(true)} />
            ) : filteredTree.length === 0 ? (
              <EmptyState
                title={searchQuery ? "Không tìm thấy mục phù hợp" : "Kho vật lý chưa có dữ liệu cây"}
                description={
                  searchQuery
                    ? `Không có thư mục hoặc tệp nào khớp với "${searchQuery}".`
                    : "Nhấn nút 'Đồng bộ cây & tệp' để tạo ngay toàn bộ cấu trúc thư mục theo cây minh chứng hiện tại."
                }
                actionLabel={searchQuery ? "Xóa từ khóa" : "Đồng bộ ngay"}
                onAction={searchQuery ? () => setSearchQuery("") : handleSyncFullTree}
              />
            ) : (
              <ul className="space-y-0.5">
                {filteredTree.map((node) => (
                  <PhysicalTreeRow
                    key={node.relativePath}
                    node={node}
                    depth={0}
                    expanded={expanded}
                    onToggle={handleToggle}
                    selectedPath={selectedNode?.relativePath}
                    onSelect={setSelectedNode}
                    onOpenFolder={handleOpenFolder}
                    forceExpand={Boolean(searchQuery.trim())}
                  />
                ))}
              </ul>
            )}
          </div>
        </div>

        {/* Right detail panel */}
        <div className="bg-[var(--qems-bg-surface)] border border-[var(--qems-border)] rounded-xl p-4 flex flex-col gap-3">
          <h2 className="text-sm font-semibold text-[var(--qems-text-primary)]">
            Chi tiết mục đã chọn
          </h2>

          {!selectedNode ? (
            <div className="text-xs text-[var(--qems-text-secondary)] space-y-2 leading-relaxed">
              <p>
                Chọn một thư mục hoặc tệp ở danh sách bên trái để xem đường dẫn, dung lượng,
                tải về hoặc mở trực tiếp bằng File Explorer.
              </p>
              <div className="p-3 rounded-lg bg-[var(--qems-bg-subtle)] border border-[var(--qems-border)] text-[11px] space-y-1">
                <div className="font-semibold text-[var(--qems-text-primary)]">
                  Cấu trúc thư mục chuẩn:
                </div>
                <div className="font-mono break-words text-[var(--qems-text-secondary)]">
                  kho_minh_chung / &lt;Bộ chuẩn&gt; / &lt;CTĐT&gt; / &lt;Tiêu chuẩn&gt; / &lt;Tiêu chí&gt; / &lt;Mã MC&gt; /
                </div>
              </div>
              <p className="text-[11px] text-[var(--qems-text-muted)]">
                Mỗi lần tạo văn bản từ mẫu NĐ 30, biên tập OnlyOffice, tải lên tệp ngoài hoặc
                khôi phục phiên bản, phần mềm sẽ tự lưu tệp và cập nhật <code>_thong_tin.json</code>{" "}
                vào đúng thư mục mã minh chứng tương ứng.
              </p>
            </div>
          ) : (
            <div className="space-y-3 text-xs">
              <div className="flex items-start gap-2.5">
                {selectedNode.type === "dir" ? (
                  <FolderOpen className="w-5 h-5 text-[#D97706] shrink-0 mt-0.5" />
                ) : (
                  <FileIcon name={selectedNode.name} />
                )}
                <div className="min-w-0">
                  <div className="font-semibold text-[var(--qems-text-primary)] break-words">
                    {selectedNode.name}
                  </div>
                  <div className="text-[11px] text-[var(--qems-text-muted)]">
                    {selectedNode.type === "dir" ? "Thư mục" : "Tệp lưu trữ"}
                  </div>
                </div>
              </div>

              <div className="space-y-2 p-3 rounded-lg bg-[var(--qems-bg-subtle)] border border-[var(--qems-border)]">
                <div>
                  <div className="text-[10px] uppercase tracking-wide text-[var(--qems-text-muted)]">
                    Đường dẫn tương đối
                  </div>
                  <div className="font-mono text-[11px] break-all text-[var(--qems-text-primary)] mt-0.5">
                    {snapshot?.rootFolderName || "kho_minh_chung"}/{selectedNode.relativePath}
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2 pt-1 border-t border-[var(--qems-border)]">
                  <div>
                    <div className="text-[10px] uppercase tracking-wide text-[var(--qems-text-muted)]">
                      Dung lượng
                    </div>
                    <div className="font-mono tabular-nums text-[var(--qems-text-primary)]">
                      {formatSize(selectedNode.sizeBytes)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] uppercase tracking-wide text-[var(--qems-text-muted)]">
                      {selectedNode.type === "dir" ? "Số tệp" : "Cập nhật"}
                    </div>
                    <div className="font-mono tabular-nums text-[var(--qems-text-primary)]">
                      {selectedNode.type === "dir"
                        ? `${selectedNode.fileCount || 0} tệp`
                        : formatTime(selectedNode.updatedAt)}
                    </div>
                  </div>
                </div>
              </div>

              <div className="flex flex-col gap-2">
                {selectedNode.type === "dir" ? (
                  <button
                    type="button"
                    onClick={() => handleOpenFolder(selectedNode.relativePath)}
                    className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-[var(--qems-accent)] hover:opacity-95 rounded-lg"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    Mở thư mục trong File Explorer
                  </button>
                ) : (
                  <>
                    <a
                      href={getPhysicalDownloadUrl(selectedNode.relativePath)}
                      download={selectedNode.name}
                      className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-[var(--qems-accent)] hover:opacity-95 rounded-lg"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Tải tệp này xuống
                    </a>
                    <button
                      type="button"
                      onClick={() => {
                        const parent = selectedNode.relativePath.includes("/")
                          ? selectedNode.relativePath.slice(
                              0,
                              selectedNode.relativePath.lastIndexOf("/")
                            )
                          : "";
                        handleOpenFolder(parent);
                      }}
                      className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-[var(--qems-text-primary)] bg-[var(--qems-bg-subtle)] hover:bg-[var(--qems-bg-hover)] border border-[var(--qems-border)] rounded-lg"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      Mở thư mục chứa tệp
                    </button>
                  </>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

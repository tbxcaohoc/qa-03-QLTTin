import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

export interface PhysicalFolderContext {
  standardSetCode?: string;
  standardSetName?: string;
  programCode?: string;
  programName?: string;
  standardCode?: string;
  standardName?: string;
  criterionCode?: string;
  criterionName?: string;
  evidenceCode?: string;
  evidenceTitle?: string;
}

export interface PhysicalEvidenceMeta {
  id: string;
  code: string;
  title: string;
  status: string;
  assigneeName?: string;
  orgUnitName?: string;
  standardSetCode?: string;
  programCode?: string;
  standardCode?: string;
  criterionCode?: string;
  updatedAt?: string;
  versions?: Array<{
    id: string;
    versionNo: number;
    fileName: string;
    source?: string;
    status?: string;
    languageCode?: string;
    sizeBytes?: number;
    sha256?: string;
    createdBy?: string;
    createdAt?: string;
    changeNote?: string;
  }>;
}

export interface PhysicalTreeNode {
  name: string;
  type: 'dir' | 'file';
  relativePath: string;
  sizeBytes: number;
  updatedAt: string;
  fileCount?: number;
  children?: PhysicalTreeNode[];
}

export interface PhysicalStorageSnapshot {
  rootDir: string;
  rootFolderName: string;
  totalDirs: number;
  totalFiles: number;
  totalBytes: number;
  updatedAt: string;
  tree: PhysicalTreeNode[];
}

const ALLOWED_EXTENSIONS = new Set(['.docx', '.pdf', '.json', '.txt', '.md']);
const RESERVED_WIN_NAMES = /^(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(\..*)?$/i;
const MAX_FILE_BYTES = 50 * 1024 * 1024;
const MAX_ZIP_FILES = 2000;
const MAX_ZIP_TOTAL_BYTES = 250 * 1024 * 1024;

export function getPhysicalStorageRoot(): string {
  const configured = (process.env.PHYSICAL_STORAGE_ROOT || '').trim();
  if (!configured) {
    return path.resolve(process.cwd(), 'kho_minh_chung');
  }
  return path.isAbsolute(configured)
    ? path.resolve(configured)
    : path.resolve(process.cwd(), configured);
}

export function sanitizeSegment(raw: string | undefined, fallback: string, maxLen = 60): string {
  const base = String(raw || '')
    .normalize('NFC')
    // Strip control characters and forbidden Windows path characters
    .replace(/[\u0000-\u001F\u007F<>:"/\\|?*]+/g, ' ')
    // Prevent dot-segment traversal
    .replace(/\.{2,}/g, '.')
    .replace(/\s+/g, ' ')
    .trim()
    // Windows rejects trailing spaces or dots
    .replace(/[. ]+$/g, '')
    .slice(0, maxLen)
    .replace(/[. ]+$/g, '');

  if (!base || base === '.' || base === '..') {
    return fallback;
  }
  if (RESERVED_WIN_NAMES.test(base)) {
    return `_${base}`;
  }
  return base;
}

export function validateAllowedFileName(rawFileName: string): string {
  const baseName = path.basename(String(rawFileName || '').trim());
  const sanitized = sanitizeSegment(baseName, 'minh_chung.docx', 120);
  const ext = path.extname(sanitized).toLowerCase();
  if (ext === '.docm') {
    throw new Error('Hệ thống từ chối lưu tệp macro (.docm) theo chính sách bảo mật.');
  }
  if (!ALLOWED_EXTENSIONS.has(ext)) {
    throw new Error(`Định dạng tệp "${ext || '(không rõ)'}" không được phép lưu trong kho vật lý.`);
  }
  return sanitized;
}

export function resolveSafePhysicalPath(...segments: string[]): string {
  const root = getPhysicalStorageRoot();
  const resolved = path.resolve(root, ...segments);
  if (resolved !== root && !resolved.startsWith(root + path.sep)) {
    throw new Error('Đường dẫn lưu trữ vượt ra ngoài thư mục kho vật lý cho phép.');
  }
  return resolved;
}

function resolveRelativePathInsideRoot(relPath: string): string {
  const normalized = String(relPath || '')
    .replace(/\\/g, '/')
    .replace(/^\/+/, '');
  if (!normalized) {
    return getPhysicalStorageRoot();
  }
  const parts = normalized.split('/').filter(Boolean);
  if (parts.some((p) => p === '.' || p === '..')) {
    throw new Error('Đường dẫn tương đối không hợp lệ.');
  }
  return resolveSafePhysicalPath(...parts);
}

function toPosixRelative(fullPath: string): string {
  const root = getPhysicalStorageRoot();
  return path.relative(root, fullPath).split(path.sep).join('/');
}

function writeReadmeIfMissing(root: string) {
  const readmePath = resolveSafePhysicalPath('README.txt');
  if (fs.existsSync(readmePath)) return;
  const content = [
    'QEMS v7 — KHO LƯU TRỮ VẬT LÝ MINH CHỨNG (PHÂN HỆ SOẠN THẢO)',
    '================================================================',
    '',
    'Cấu trúc thư mục được đồng bộ trực tiếp theo cây minh chứng trong phần mềm:',
    '  <Bộ tiêu chuẩn> / <Chương trình đào tạo> / <Tiêu chuẩn> / <Tiêu chí> / <Mã minh chứng>/',
    '',
    'Trong mỗi thư mục mã minh chứng gồm:',
    '  - Các tệp phiên bản (.docx / .pdf) được tạo từ mẫu NĐ 30, biên tập hoặc tải lên',
    '  - _thong_tin.json: thông tin mô tả, trạng thái duyệt, danh sách phiên bản & mã SHA-256',
    '',
    'Tệp chỉ mục toàn kho:',
    '  - danh_muc_minh_chung.json: tổng hợp danh mục cây thư mục & các tệp đã đồng bộ',
    '',
    'Có thể sao chép hoặc nén trực tiếp thư mục này để sao lưu sang ổ cứng ngoài / USB / Cloud.',
    '',
  ].join('\r\n');
  fs.writeFileSync(readmePath, content, 'utf8');
}

export function ensurePhysicalStorageRoot(): string {
  const root = getPhysicalStorageRoot();
  fs.mkdirSync(root, { recursive: true });
  writeReadmeIfMissing(root);
  return root;
}

export function buildEvidenceFolderSegments(ctx: PhysicalFolderContext): string[] {
  const stdSet = sanitizeSegment(ctx.standardSetCode, 'BO-CHUAN', 40);
  const program = sanitizeSegment(ctx.programCode, 'CTDT', 40);
  const std = sanitizeSegment(ctx.standardCode, 'TC', 40);
  const critRaw = ctx.criterionCode ? `Tieu chi ${ctx.criterionCode}` : 'Tieu chi';
  const crit = sanitizeSegment(critRaw, 'Tieu chi', 40);
  const ev = sanitizeSegment(ctx.evidenceCode, 'MINH-CHUNG', 48);
  return [stdSet, program, std, crit, ev];
}

function readJsonIfExists<T>(filePath: string): T | null {
  try {
    if (!fs.existsSync(filePath)) return null;
    const raw = fs.readFileSync(filePath, 'utf8');
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function writeEvidenceMetadataFile(dirPath: string, meta: PhysicalEvidenceMeta, relativeDir: string) {
  const metaPath = path.join(dirPath, '_thong_tin.json');
  const existing = readJsonIfExists<Record<string, unknown>>(metaPath) || {};
  const existingFiles = Array.isArray(existing.storedFiles) ? existing.storedFiles : [];
  let diskFiles: Array<{ name: string; sizeBytes: number; updatedAt: string }> = [];
  try {
    diskFiles = fs
      .readdirSync(dirPath, { withFileTypes: true })
      .filter((entry) => entry.isFile() && !entry.name.startsWith('_'))
      .map((entry) => {
        const stat = fs.statSync(path.join(dirPath, entry.name));
        return {
          name: entry.name,
          sizeBytes: stat.size,
          updatedAt: stat.mtime.toISOString(),
        };
      })
      .sort((a, b) => a.name.localeCompare(b.name));
  } catch {
    diskFiles = [];
  }

  const merged = {
    id: meta.id,
    code: meta.code,
    title: meta.title,
    status: meta.status,
    assigneeName: meta.assigneeName || existing.assigneeName || '',
    orgUnitName: meta.orgUnitName || existing.orgUnitName || '',
    standardSetCode: meta.standardSetCode || existing.standardSetCode || '',
    programCode: meta.programCode || existing.programCode || '',
    standardCode: meta.standardCode || existing.standardCode || '',
    criterionCode: meta.criterionCode || existing.criterionCode || '',
    relativeFolder: relativeDir,
    updatedAt: meta.updatedAt || new Date().toISOString(),
    versions: Array.isArray(meta.versions) && meta.versions.length > 0 ? meta.versions : existing.versions || [],
    storedFiles: diskFiles.length > 0 ? diskFiles : existingFiles,
  };
  fs.writeFileSync(metaPath, JSON.stringify(merged, null, 2), 'utf8');
}

function rebuildManifest() {
  const root = ensurePhysicalStorageRoot();
  const snapshot = listPhysicalStorageSnapshot();
  const manifestPath = resolveSafePhysicalPath('danh_muc_minh_chung.json');
  const manifest = {
    generatedAt: new Date().toISOString(),
    rootFolderName: snapshot.rootFolderName,
    totalDirs: snapshot.totalDirs,
    totalFiles: snapshot.totalFiles,
    totalBytes: snapshot.totalBytes,
    entries: collectFlatEntries(snapshot.tree),
  };
  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2), 'utf8');
  return snapshot;
}

function collectFlatEntries(nodes: PhysicalTreeNode[]): Array<{
  type: 'dir' | 'file';
  relativePath: string;
  sizeBytes: number;
  updatedAt: string;
}> {
  const out: Array<{
    type: 'dir' | 'file';
    relativePath: string;
    sizeBytes: number;
    updatedAt: string;
  }> = [];
  for (const node of nodes) {
    if (node.name === 'danh_muc_minh_chung.json') continue;
    out.push({
      type: node.type,
      relativePath: node.relativePath,
      sizeBytes: node.sizeBytes,
      updatedAt: node.updatedAt,
    });
    if (node.children?.length) {
      out.push(...collectFlatEntries(node.children));
    }
  }
  return out;
}

export function savePhysicalFile(params: {
  folder: PhysicalFolderContext;
  meta: PhysicalEvidenceMeta;
  fileName: string;
  buffer: Buffer;
  expectedSha256?: string;
}): {
  relativePath: string;
  relativeFolder: string;
  fullPath: string;
  sizeBytes: number;
  sha256: string;
  savedAt: string;
} {
  ensurePhysicalStorageRoot();
  if (!Buffer.isBuffer(params.buffer) || params.buffer.length === 0) {
    throw new Error('Nội dung tệp rỗng, không thể ghi vào kho vật lý.');
  }
  if (params.buffer.length > MAX_FILE_BYTES) {
    throw new Error('Dung lượng tệp vượt quá giới hạn 50 MB.');
  }
  const safeFileName = validateAllowedFileName(params.fileName);
  const segments = buildEvidenceFolderSegments(params.folder);
  const folderPath = resolveSafePhysicalPath(...segments);
  fs.mkdirSync(folderPath, { recursive: true });

  const filePath = resolveSafePhysicalPath(...segments, safeFileName);
  fs.writeFileSync(filePath, params.buffer);

  const sha256 = crypto.createHash('sha256').update(params.buffer).digest('hex');
  const relativeFolder = toPosixRelative(folderPath);
  writeEvidenceMetadataFile(folderPath, params.meta, relativeFolder);
  rebuildManifest();

  return {
    relativePath: toPosixRelative(filePath),
    relativeFolder,
    fullPath: filePath,
    sizeBytes: params.buffer.length,
    sha256,
    savedAt: new Date().toISOString(),
  };
}

export function savePhysicalMetadata(params: {
  folder: PhysicalFolderContext;
  meta: PhysicalEvidenceMeta;
}): { relativeFolder: string; fullPath: string } {
  ensurePhysicalStorageRoot();
  const segments = buildEvidenceFolderSegments(params.folder);
  const folderPath = resolveSafePhysicalPath(...segments);
  fs.mkdirSync(folderPath, { recursive: true });
  const relativeFolder = toPosixRelative(folderPath);
  writeEvidenceMetadataFile(folderPath, params.meta, relativeFolder);
  rebuildManifest();
  return { relativeFolder, fullPath: folderPath };
}

export function syncTreeDirectories(params: {
  items: Array<{
    folder: PhysicalFolderContext;
    meta: PhysicalEvidenceMeta;
  }>;
}): { syncedFolders: number; snapshot: PhysicalStorageSnapshot } {
  ensurePhysicalStorageRoot();
  let syncedFolders = 0;
  for (const item of params.items) {
    const segments = buildEvidenceFolderSegments(item.folder);
    const folderPath = resolveSafePhysicalPath(...segments);
    fs.mkdirSync(folderPath, { recursive: true });
    writeEvidenceMetadataFile(folderPath, item.meta, toPosixRelative(folderPath));
    syncedFolders += 1;
  }
  const snapshot = rebuildManifest();
  return { syncedFolders, snapshot };
}

export function listPhysicalStorageSnapshot(): PhysicalStorageSnapshot {
  const root = ensurePhysicalStorageRoot();
  let totalDirs = 0;
  let totalFiles = 0;
  let totalBytes = 0;

  const walk = (dirPath: string): PhysicalTreeNode[] => {
    let entries: fs.Dirent[] = [];
    try {
      entries = fs.readdirSync(dirPath, { withFileTypes: true });
    } catch {
      return [];
    }

    const sorted = entries
      .filter((e) => !e.isSymbolicLink() && !e.name.startsWith('.'))
      .sort((a, b) => {
        if (a.isDirectory() && !b.isDirectory()) return -1;
        if (!a.isDirectory() && b.isDirectory()) return 1;
        return a.name.localeCompare(b.name, 'vi', { numeric: true });
      });

    const nodes: PhysicalTreeNode[] = [];
    for (const entry of sorted) {
      const fullPath = path.join(dirPath, entry.name);
      // Verify confinement inside root
      if (!fullPath.startsWith(root + path.sep)) continue;
      let stat: fs.Stats;
      try {
        stat = fs.lstatSync(fullPath);
        if (stat.isSymbolicLink()) continue;
      } catch {
        continue;
      }

      if (stat.isDirectory()) {
        totalDirs += 1;
        const children = walk(fullPath);
        const dirSize = children.reduce((acc, c) => acc + c.sizeBytes, 0);
        const dirFiles = children.reduce(
          (acc, c) => acc + (c.type === 'file' ? 1 : c.fileCount || 0),
          0
        );
        nodes.push({
          name: entry.name,
          type: 'dir',
          relativePath: toPosixRelative(fullPath),
          sizeBytes: dirSize,
          fileCount: dirFiles,
          updatedAt: stat.mtime.toISOString(),
          children,
        });
      } else if (stat.isFile()) {
        totalFiles += 1;
        totalBytes += stat.size;
        nodes.push({
          name: entry.name,
          type: 'file',
          relativePath: toPosixRelative(fullPath),
          sizeBytes: stat.size,
          updatedAt: stat.mtime.toISOString(),
        });
      }
    }
    return nodes;
  };

  const tree = walk(root);
  return {
    rootDir: root,
    rootFolderName: path.basename(root),
    totalDirs,
    totalFiles,
    totalBytes,
    updatedAt: new Date().toISOString(),
    tree,
  };
}

export function getSafeDownloadTarget(relativePath: string): {
  fullPath: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
} {
  ensurePhysicalStorageRoot();
  const fullPath = resolveRelativePathInsideRoot(relativePath);
  const root = getPhysicalStorageRoot();
  if (fullPath === root) {
    throw new Error('Không thể tải trực tiếp thư mục gốc theo đường dẫn tệp.');
  }
  if (!fs.existsSync(fullPath)) {
    throw new Error('Không tìm thấy tệp trong kho vật lý.');
  }
  const stat = fs.lstatSync(fullPath);
  if (stat.isSymbolicLink() || !stat.isFile()) {
    throw new Error('Đường dẫn không phải là tệp hợp lệ.');
  }
  const fileName = validateAllowedFileName(path.basename(fullPath));
  const ext = path.extname(fileName).toLowerCase();
  const mimeType =
    ext === '.pdf'
      ? 'application/pdf'
      : ext === '.docx'
        ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
        : ext === '.json'
          ? 'application/json; charset=utf-8'
          : 'text/plain; charset=utf-8';
  return { fullPath, fileName, mimeType, sizeBytes: stat.size };
}

export function getSafeFolderTarget(relativePath?: string): string {
  const root = ensurePhysicalStorageRoot();
  if (!relativePath) return root;
  const fullPath = resolveRelativePathInsideRoot(relativePath);
  if (!fs.existsSync(fullPath)) {
    throw new Error('Thư mục không tồn tại trong kho vật lý.');
  }
  const stat = fs.lstatSync(fullPath);
  if (stat.isSymbolicLink() || !stat.isDirectory()) {
    throw new Error('Đường dẫn không phải là thư mục hợp lệ.');
  }
  return fullPath;
}

// --- Pure-Node UTF-8 ZIP generator (zero external dependencies) ---
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i += 1) {
    let c = i;
    for (let j = 0; j < 8; j += 1) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function toDosDateTime(date: Date): { dosTime: number; dosDate: number } {
  const year = Math.max(1980, date.getFullYear());
  const month = date.getMonth() + 1;
  const day = date.getDate();
  const hours = date.getHours();
  const minutes = date.getMinutes();
  const seconds = Math.floor(date.getSeconds() / 2);
  const dosTime = (hours << 11) | (minutes << 5) | seconds;
  const dosDate = ((year - 1980) << 9) | (month << 5) | day;
  return { dosTime, dosDate };
}

export function createPhysicalBackupZipBuffer(): { buffer: Buffer; fileCount: number } {
  const root = ensurePhysicalStorageRoot();
  const rootPrefix = sanitizeSegment(path.basename(root), 'kho_minh_chung', 60);

  const entries: Array<{ entryName: string; fullPath: string | null; mtime: Date }> = [];
  let totalReadBytes = 0;

  const collect = (dirPath: string) => {
    const dirItems = fs.readdirSync(dirPath, { withFileTypes: true }).sort((a, b) =>
      a.name.localeCompare(b.name, 'vi', { numeric: true })
    );
    let hasChild = false;
    for (const item of dirItems) {
      if (item.isSymbolicLink() || item.name.startsWith('.')) continue;
      const fullPath = path.join(dirPath, item.name);
      if (!fullPath.startsWith(root + path.sep)) continue;
      const stat = fs.lstatSync(fullPath);
      if (stat.isSymbolicLink()) continue;
      hasChild = true;
      const relPosix = toPosixRelative(fullPath);
      if (stat.isDirectory()) {
        const before = entries.length;
        collect(fullPath);
        // Include empty directories so tree structure is fully preserved in backup
        if (entries.length === before) {
          entries.push({ entryName: `${rootPrefix}/${relPosix}/`, fullPath: null, mtime: stat.mtime });
        }
      } else if (stat.isFile()) {
        if (entries.length >= MAX_ZIP_FILES) continue;
        totalReadBytes += stat.size;
        if (totalReadBytes > MAX_ZIP_TOTAL_BYTES) {
          throw new Error('Tổng dung lượng kho vượt quá giới hạn nén 250 MB — hãy sao chép trực tiếp thư mục kho_minh_chung trên máy.');
        }
        entries.push({ entryName: `${rootPrefix}/${relPosix}`, fullPath, mtime: stat.mtime });
      }
    }
    if (!hasChild && dirPath === root) {
      entries.push({ entryName: `${rootPrefix}/`, fullPath: null, mtime: new Date() });
    }
  };

  collect(root);

  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let offset = 0;
  let fileCount = 0;

  for (const item of entries) {
    const nameBuf = Buffer.from(item.entryName, 'utf8');
    const rawBuf = item.fullPath ? fs.readFileSync(item.fullPath) : Buffer.alloc(0);
    const isDir = item.fullPath === null;
    if (!isDir) fileCount += 1;
    const compressed = isDir ? Buffer.alloc(0) : zlib.deflateRawSync(rawBuf);
    const method = isDir ? 0 : 8;
    const crc = isDir ? 0 : crc32(rawBuf);
    const { dosTime, dosDate } = toDosDateTime(item.mtime);

    // Local file header (30 bytes + name)
    const lfh = Buffer.alloc(30);
    lfh.writeUInt32LE(0x04034b50, 0);
    lfh.writeUInt16LE(20, 4); // version needed
    lfh.writeUInt16LE(0x0800, 6); // UTF-8 flag
    lfh.writeUInt16LE(method, 8);
    lfh.writeUInt16LE(dosTime, 10);
    lfh.writeUInt16LE(dosDate, 12);
    lfh.writeUInt32LE(crc, 14);
    lfh.writeUInt32LE(compressed.length, 18);
    lfh.writeUInt32LE(rawBuf.length, 22);
    lfh.writeUInt16LE(nameBuf.length, 26);
    lfh.writeUInt16LE(0, 28);

    localParts.push(lfh, nameBuf, compressed);

    // Central directory header (46 bytes + name)
    const cdh = Buffer.alloc(46);
    cdh.writeUInt32LE(0x02014b50, 0);
    cdh.writeUInt16LE(20, 4);
    cdh.writeUInt16LE(20, 6);
    cdh.writeUInt16LE(0x0800, 8); // UTF-8 flag
    cdh.writeUInt16LE(method, 10);
    cdh.writeUInt16LE(dosTime, 12);
    cdh.writeUInt16LE(dosDate, 14);
    cdh.writeUInt32LE(crc, 16);
    cdh.writeUInt32LE(compressed.length, 20);
    cdh.writeUInt32LE(rawBuf.length, 24);
    cdh.writeUInt16LE(nameBuf.length, 28);
    cdh.writeUInt16LE(0, 30);
    cdh.writeUInt16LE(0, 32);
    cdh.writeUInt16LE(0, 34);
    cdh.writeUInt16LE(0, 36);
    cdh.writeUInt32LE(isDir ? 0x10 : 0, 38);
    cdh.writeUInt32LE(offset, 42);

    centralParts.push(cdh, nameBuf);
    offset += lfh.length + nameBuf.length + compressed.length;
  }

  const centralBuf = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return {
    buffer: Buffer.concat([...localParts, centralBuf, eocd]),
    fileCount,
  };
}

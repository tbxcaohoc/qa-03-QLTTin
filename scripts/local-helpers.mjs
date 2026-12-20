import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

export const IS_WIN = process.platform === 'win32';
const HELPERS_DIR = path.dirname(fileURLToPath(import.meta.url));
export function getProjectRoot() {
  return path.resolve(HELPERS_DIR, '..');
}

export function loadEnvFile(envPath) {
  const vars = {};
  if (!fs.existsSync(envPath)) return vars;
  const content = fs.readFileSync(envPath, 'utf8').replace(/^\uFEFF/, '');
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIdx = line.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = line.slice(0, eqIdx).trim();
    let val = line.slice(eqIdx + 1);
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    vars[key] = val;
  }
  return vars;
}

export function writeEnvFile(envPath, vars) {
  const appPort = String(vars.PORT || '8003');
  const lines = [
    '# Cau hinh cuc bo QEMS v7 - Tu dong tao boi setup.bat (khong commit len git)',
    `PORT=${appPort}`,
    `PGHOST=${vars.PGHOST}`,
    `PGPORT=${vars.PGPORT}`,
    `PGUSER=${vars.PGUSER}`,
    `PGDATABASE=${vars.PGDATABASE}`,
    `LOCAL_PG_PASSWORD=${vars.LOCAL_PG_PASSWORD}`,
    `DATABASE_URL=${vars.DATABASE_URL}`,
    `DJANGO_SECRET_KEY=${vars.DJANGO_SECRET_KEY}`,
    'USE_SHARED_SCHEMA=true',
    'STORAGE_ROOT=.private_evidence_storage',
    'PHYSICAL_STORAGE_ROOT=kho_minh_chung',
    'MAX_UPLOAD_MB=50',
    'ALLOW_DOCM=false',
    `VITE_API_BASE_URL=http://127.0.0.1:${appPort}`,
    'VITE_BASE_PATH=/',
    'VITE_STATIC_DEMO=false',
    '# Giu VITE_USE_MOCK=true khi chay doc lap voi server.ts + Vite; doi false chi khi chay backend Django REST rieng.',
    'VITE_USE_MOCK=true',
  ];
  fs.writeFileSync(envPath, lines.join(IS_WIN ? '\r\n' : '\n') + (IS_WIN ? '\r\n' : '\n'), 'utf8');
}

function uniqueExisting(candidates) {
  const seen = new Set();
  for (const raw of candidates) {
    if (!raw) continue;
    const cleaned = raw.trim().replace(/^"(.*)"$/, '$1');
    if (!cleaned || seen.has(cleaned.toLowerCase())) continue;
    seen.add(cleaned.toLowerCase());
    if (fs.existsSync(cleaned)) return cleaned;
  }
  return null;
}

export function findPsqlExecutable() {
  const candidates = [];

  // 1. Check PATH
  try {
    const res = spawnSync(IS_WIN ? 'where' : 'which', ['psql'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    if (res.status === 0 && res.stdout) {
      for (const line of res.stdout.split(/\r?\n/)) {
        if (line.trim()) candidates.push(line.trim());
      }
    }
  } catch {
    // ignore
  }

  if (IS_WIN) {
    const pf = process.env.ProgramFiles || 'C:\\Program Files';
    const pf86 = process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)';
    const localApp = process.env.LOCALAPPDATA || '';
    const pgVersions = ['20', '19', '18', '17', '16', '15', '14', '13', '12'];

    // 2. Standard PostgreSQL installs
    for (const v of pgVersions) {
      candidates.push(path.join(pf, 'PostgreSQL', v, 'bin', 'psql.exe'));
      candidates.push(path.join(pf86, 'PostgreSQL', v, 'bin', 'psql.exe'));
    }

    // 3. pgAdmin 4 bundled psql.exe
    candidates.push(path.join(pf, 'pgAdmin 4', 'runtime', 'psql.exe'));
    candidates.push(path.join(pf86, 'pgAdmin 4', 'runtime', 'psql.exe'));
    for (const v of ['v9', 'v8', 'v7', 'v6']) {
      candidates.push(path.join(pf, 'pgAdmin 4', v, 'runtime', 'psql.exe'));
      if (localApp) {
        candidates.push(path.join(localApp, 'Programs', 'pgAdmin 4', v, 'runtime', 'psql.exe'));
      }
    }
    if (localApp) {
      candidates.push(path.join(localApp, 'Programs', 'pgAdmin 4', 'runtime', 'psql.exe'));
    }

    // 4. Registry lookup for custom PostgreSQL installation directory
    try {
      const reg = spawnSync(
        'reg',
        ['query', 'HKLM\\SOFTWARE\\PostgreSQL\\Installations', '/s', '/v', 'Base Directory'],
        { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }
      );
      if (reg.status === 0 && reg.stdout) {
        for (const line of reg.stdout.split(/\r?\n/)) {
          const m = line.match(/REG_SZ\s+(.+)$/i);
          if (m && m[1]) {
            candidates.push(path.join(m[1].trim(), 'bin', 'psql.exe'));
          }
        }
      }
    } catch {
      // ignore
    }
  }

  return uniqueExisting(candidates);
}

export function runPsql(psqlExe, config, args, options = {}) {
  const env = {
    ...process.env,
    PGPASSWORD: config.password ?? '',
    PGCLIENTENCODING: 'UTF8',
  };
  const fullArgs = [
    '-X',
    '-w',
    '-h', String(config.host),
    '-p', String(config.port),
    '-U', String(config.user),
    ...args,
  ];
  return spawnSync(psqlExe, fullArgs, {
    env,
    encoding: 'utf8',
    input: options.input,
    stdio: options.inheritStdout
      ? [options.input !== undefined ? 'pipe' : 'ignore', 'inherit', 'inherit']
      : ['pipe', 'pipe', 'pipe'],
  });
}

export function formatPsqlErrors(output) {
  const lines = String(output || '')
    .split(/\r?\n/)
    .map((l) => l.trimEnd())
    .filter(Boolean);
  const nonNotice = lines.filter((l) => !/\bNOTICE:/i.test(l));
  return (nonNotice.length > 0 ? nonNotice : lines).join('\n');
}

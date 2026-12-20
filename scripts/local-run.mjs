import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { findPsqlExecutable, getProjectRoot, IS_WIN, loadEnvFile, runPsql } from './local-helpers.mjs';

const ROOT = getProjectRoot();
const DEFAULT_LOCAL_PORT = 8003;
const ENV_PATH = path.join(ROOT, '.env');
const STORAGE_DIR = path.join(ROOT, '.private_evidence_storage');
const PHYSICAL_DIR = path.join(ROOT, 'kho_minh_chung');

function checkBind(port, host) {
  return new Promise((resolve) => {
    const server = net.createServer();
    server.once('error', () => resolve(false));
    server.once('listening', () => {
      server.close(() => resolve(true));
    });
    server.listen(port, host);
  });
}

async function isPortAvailable(port) {
  const anyOk = await checkBind(port, '0.0.0.0');
  if (!anyOk) return false;
  return checkBind(port, '127.0.0.1');
}

function openBrowser(url) {
  if (IS_WIN) {
    spawn('cmd.exe', ['/c', 'start', '', url], { detached: true, stdio: 'ignore' }).unref();
  } else if (process.platform === 'darwin') {
    spawn('open', [url], { detached: true, stdio: 'ignore' }).unref();
  } else {
    spawn('xdg-open', [url], { detached: true, stdio: 'ignore' }).unref();
  }
}

function waitForServerReady(url, timeoutMs = 30000) {
  const started = Date.now();
  return new Promise((resolve) => {
    const probe = () => {
      const req = http.get(url, (res) => {
        res.resume();
        resolve(true);
      });
      req.on('error', () => {
        if (Date.now() - started >= timeoutMs) {
          resolve(false);
          return;
        }
        setTimeout(probe, 500);
      });
      req.setTimeout(1500, () => {
        req.destroy();
      });
    };
    probe();
  });
}

async function main() {
  console.log('============================================================================');
  console.log('  QEMS v7 - KHOI DONG PHAN HE SOAN THAO');
  console.log('============================================================================\n');

  const tsxCli = path.join(ROOT, 'node_modules', 'tsx', 'dist', 'cli.mjs');
  if (!fs.existsSync(path.join(ROOT, 'node_modules')) || !fs.existsSync(tsxCli)) {
    console.error('[LOI] Thu vien node_modules chua duoc cai dat day du (thieu tsx). Vui long chay setup.bat truoc.');
    process.exit(1);
  }

  // Load .env cleanly into child env (never force NODE_ENV=production on local dev)
  const fileEnv = loadEnvFile(ENV_PATH);
  const rawPort = Number(fileEnv.PORT || process.env.PORT || DEFAULT_LOCAL_PORT);
  const PORT = Number.isFinite(rawPort) && rawPort >= 1 && rawPort <= 65535 ? rawPort : DEFAULT_LOCAL_PORT;
  const LOCALHOST_URL = `http://localhost:${PORT}`;
  const LOOPBACK_URL = `http://127.0.0.1:${PORT}`;

  const childEnv = { ...process.env, ...fileEnv, PORT: String(PORT) };
  delete childEnv.DISABLE_HMR;
  if (childEnv.NODE_ENV === 'production') {
    delete childEnv.NODE_ENV;
  }

  // Quick PostgreSQL health check (non-blocking warning)
  const psqlExe = findPsqlExecutable();
  if (psqlExe && fileEnv.PGDATABASE) {
    const pgConfig = {
      host: fileEnv.PGHOST || 'localhost',
      port: fileEnv.PGPORT || '5432',
      user: fileEnv.PGUSER || 'postgres',
      password: fileEnv.LOCAL_PG_PASSWORD ?? '1',
    };
    const ping = runPsql(psqlExe, pgConfig, ['-d', fileEnv.PGDATABASE, '-tAc', 'SELECT 1;']);
    if (ping.status === 0) {
      console.log(`[OK] PostgreSQL san sang: ${pgConfig.host}:${pgConfig.port}/${fileEnv.PGDATABASE}`);
    } else {
      console.warn(`[CANH BAO] Chua ket noi duoc PostgreSQL ${pgConfig.host}:${pgConfig.port}/${fileEnv.PGDATABASE}.`);
      console.warn('           Ung dung van chay duoc bang bo nho cuc bo; hay bat dich vu PostgreSQL neu can mo tren pgAdmin 4.\n');
    }
  } else if (!fileEnv.PGDATABASE) {
    console.log('[THONG BAO] Chua thay file .env — chay ung dung o che do cuc bo (chay setup.bat neu muon ket noi PostgreSQL).');
  }

  // Ensure local private file storage directory exists
  fs.mkdirSync(STORAGE_DIR, { recursive: true });
  fs.mkdirSync(PHYSICAL_DIR, { recursive: true });

  // Verify port is free
  const portFree = await isPortAvailable(PORT);
  if (!portFree) {
    console.error(`[LOI] Cong ${PORT} dang duoc su dung boi mot ung dung khac.`);
    console.error(`      Hay dong cua so terminal cu hoac mo trinh duyet kiem tra ${LOCALHOST_URL} / ${LOOPBACK_URL}.`);
    process.exit(1);
  }

  console.log(`[OK] Dang khoi dong may chu tai:`);
  console.log(`     - ${LOCALHOST_URL}`);
  console.log(`     - ${LOOPBACK_URL}`);
  console.log('     Trinh duyet se tu mo khi may chu san sang. Nhan Ctrl + C de dung.\n');

  const serverEntry = path.join(ROOT, 'server.ts');
  const child = spawn(process.execPath, [tsxCli, serverEntry], {
    cwd: ROOT,
    env: childEnv,
    stdio: 'inherit',
  });

  // Poll until 127.0.0.1:PORT actually responds, then open browser
  waitForServerReady(LOOPBACK_URL).then((ready) => {
    if (ready && !child.killed && child.exitCode === null) {
      openBrowser(LOOPBACK_URL);
    }
  });

  const stopChild = () => {
    if (!child.pid || child.exitCode !== null) return;
    if (IS_WIN) {
      spawnSync('taskkill', ['/pid', String(child.pid), '/t', '/f'], { stdio: 'ignore' });
    } else if (!child.killed) {
      child.kill('SIGTERM');
    }
  };
  process.on('SIGINT', () => {
    stopChild();
    process.exit(0);
  });
  process.on('SIGTERM', () => {
    stopChild();
    process.exit(0);
  });

  child.on('exit', (code) => {
    if (code && code !== 0) {
      console.error(`\n[LOI] May chu da dung voi ma loi ${code}.`);
      process.exit(code);
    }
    process.exit(0);
  });
}

main().catch((err) => {
  console.error('[LOI]', err instanceof Error ? err.message : String(err));
  process.exit(1);
});

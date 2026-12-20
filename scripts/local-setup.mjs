import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { spawnSync } from 'node:child_process';
import { findPsqlExecutable, formatPsqlErrors, getProjectRoot, IS_WIN, loadEnvFile, runPsql, writeEnvFile } from './local-helpers.mjs';

const ROOT = getProjectRoot();
const FULL_SQL = path.join(ROOT, 'docs', 'db', 'QEMS_SOAN_THAO_FULL_POSTGRES.sql');
const PATCH_SQL = path.join(ROOT, 'docs', 'db', 'THUCTAPNGANH_soan_thao_patch.sql');
const ENV_PATH = path.join(ROOT, '.env');
const STORAGE_DIR = path.join(ROOT, '.private_evidence_storage');
const PHYSICAL_DIR = path.join(ROOT, 'kho_minh_chung');

const ARGS = new Set(process.argv.slice(2));
const SKIP_INSTALL = ARGS.has('--skip-install');
const USE_DEFAULTS = ARGS.has('--defaults') || ARGS.has('--yes');
const DEFAULT_APP_PORT = '8003';
const DEFAULT_LOCAL_PG_PASSWORD = '1';

function fail(message, exitCode = 1) {
  console.error(`\n[LOI] ${message}`);
  process.exit(exitCode);
}

function createPrompt() {
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
    terminal: Boolean(process.stdin.isTTY),
  });
  const ask = (question, defaultValue = '') =>
    new Promise((resolve) => {
      const suffix = defaultValue ? ` [${defaultValue}]` : '';
      rl.question(`${question}${suffix}: `, (answer) => {
        const trimmed = answer.trim();
        resolve(trimmed || defaultValue);
      });
    });

  const askPassword = (question, hasExisting) =>
    new Promise((resolve) => {
      if (!process.stdin.isTTY || !process.stdout.isTTY) {
        rl.question(question, (ans) => resolve(ans));
        return;
      }
      // Temporarily pause readline echo and mask characters with '*'
      rl.close();
      process.stdout.write(question);
      const stdin = process.stdin;
      const wasRaw = stdin.isRaw;
      stdin.setRawMode(true);
      stdin.resume();
      stdin.setEncoding('utf8');
      let buf = '';

      const onData = (chunk) => {
        for (const ch of chunk) {
          if (ch === '\r' || ch === '\n') {
            stdin.removeListener('data', onData);
            stdin.setRawMode(Boolean(wasRaw));
            stdin.pause();
            process.stdout.write('\n');
            resolve(buf);
            return;
          }
          if (ch === '\u0003') {
            stdin.removeListener('data', onData);
            stdin.setRawMode(Boolean(wasRaw));
            process.stdout.write('\n');
            process.exit(130);
          }
          if (ch === '\u007f' || ch === '\b') {
            if (buf.length > 0) {
              buf = buf.slice(0, -1);
              process.stdout.write('\b \b');
            }
            continue;
          }
          // Skip ANSI escape sequences
          if (ch === '\u001b') continue;
          buf += ch;
          process.stdout.write('*');
        }
      };
      stdin.on('data', onData);
    });

  return { ask, askPassword, close: () => { try { rl.close(); } catch { /* ignore */ } } };
}

async function promptTextFallback(question, defaultValue = '') {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  return new Promise((resolve) => {
    const suffix = defaultValue ? ` [${defaultValue}]` : '';
    rl.question(`${question}${suffix}: `, (answer) => {
      rl.close();
      resolve(answer.trim() || defaultValue);
    });
  });
}

async function main() {
  console.log('============================================================================');
  console.log('  QEMS v7 - CAI DAT TU DONG CSDL POSTGRESQL VA PHAN HE SOAN THAO');
  console.log('============================================================================\n');

  // 1. Check Node.js version
  const major = Number(process.versions.node.split('.')[0]);
  if (!Number.isFinite(major) || major < 18) {
    fail(`Can Node.js v18 tro len (hien tai: ${process.version}). Tai tai https://nodejs.org`);
  }
  console.log(`[OK] Node.js: v${process.versions.node}`);

  // 2. Check SQL files
  if (!fs.existsSync(FULL_SQL)) fail(`Thieu file SQL: ${FULL_SQL}`);
  if (!fs.existsSync(PATCH_SQL)) fail(`Thieu file SQL: ${PATCH_SQL}`);
  console.log('[OK] Da tim thay day du file SQL khoi tao va ban va Soan thao.');

  // 3. Find psql.exe (PATH, PostgreSQL 12-18, pgAdmin 4 bundle, Registry)
  let psqlExe = findPsqlExecutable();
  const prompt = createPrompt();
  if (!psqlExe) {
    console.log('\n[CANH BAO] Chua tu tim thay psql.exe (PostgreSQL / pgAdmin 4).');
    console.log('           Ban co the keo-tha file psql.exe vao cua so nay hoac nhap duong dan.');
    console.log('           Vi du: C:\\Program Files\\PostgreSQL\\19\\bin\\psql.exe');
    const entered = (await prompt.ask('Duong dan den psql.exe')).replace(/^"(.*)"$/, '$1');
    if (!entered || !fs.existsSync(entered)) {
      prompt.close();
      fail(`Khong tim thay psql.exe tai: ${entered || '(trong)'}. Hay cai PostgreSQL 14-19 truoc.`);
    }
    psqlExe = entered;
  }
  console.log(`[OK] PostgreSQL CLI: ${psqlExe}\n`);

  // 4. Read defaults from existing .env
  const existingEnv = loadEnvFile(ENV_PATH);
  const defHost = existingEnv.PGHOST || 'localhost';
  const defPort = existingEnv.PGPORT || '5432';
  const defUser = existingEnv.PGUSER || 'postgres';
  const defDb = existingEnv.PGDATABASE || 'qa_db';
  const defAppPort = existingEnv.PORT || DEFAULT_APP_PORT;
  const existingPw = existingEnv.LOCAL_PG_PASSWORD || DEFAULT_LOCAL_PG_PASSWORD;

  console.log('--- Cau hinh ket noi PostgreSQL noi bo & cong ung dung ---');
  const host = USE_DEFAULTS ? defHost : await prompt.ask('May chu PostgreSQL', defHost);
  const port = USE_DEFAULTS ? defPort : await prompt.ask('Cong PostgreSQL', defPort);
  if (!/^\d+$/.test(port) || Number(port) < 1 || Number(port) > 65535) {
    prompt.close();
    fail(`Cong PostgreSQL khong hop le: ${port}`);
  }
  const user = USE_DEFAULTS ? defUser : await prompt.ask('Tai khoan PostgreSQL', defUser);
  const database = USE_DEFAULTS ? defDb : await prompt.ask('Ten CSDL', defDb);
  if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(database)) {
    prompt.close();
    fail(`Ten CSDL "${database}" khong hop le. Chi dung chu khong dau, so va dau gach duoi.`);
  }
  const appPort = USE_DEFAULTS ? defAppPort : await prompt.ask('Cong chay ung dung web', defAppPort);
  if (!/^\d+$/.test(appPort) || Number(appPort) < 1 || Number(appPort) > 65535) {
    prompt.close();
    fail(`Cong ung dung khong hop le: ${appPort}`);
  }

  let password = existingPw;
  if (USE_DEFAULTS) {
    console.log(`Su dung thong so mac dinh: ${user}@${host}:${port}/${database} | Web: http://localhost:${appPort}`);
  } else {
    const pwPrompt = `Mat khau cho user ${user} [Enter de dung mac dinh '${existingPw}']: `;
    const typedPw = await prompt.askPassword(pwPrompt, true);
    password = typedPw !== '' ? typedPw : existingPw;
  }
  console.log('');

  const pgConfig = { host, port, user, password };

  // 5. Test PostgreSQL connection
  console.log(`[1/5] Dang kiem tra ket noi toi PostgreSQL ${host}:${port} ...`);
  const testRes = runPsql(psqlExe, pgConfig, ['-d', 'postgres', '-v', 'ON_ERROR_STOP=1', '-tAc', 'SELECT version();']);
  if (testRes.status !== 0) {
    const errText = (testRes.stderr || testRes.stdout || '').trim();
    console.error('\nChi tiet loi tu PostgreSQL:\n' + (errText || 'Khong co phan hoi.'));
    console.error('\nGoi y xu ly:');
    console.error('  - Mo Services (services.msc) kiem tra dich vu postgresql-x64-XX da o trang thai Running.');
    console.error('  - Hoac mo pgAdmin 4 de kiem tra lai Host / Port (5432 hay 5433) / mat khau user ' + user + '.');
    fail('Khong ket noi duoc toi PostgreSQL noi bo.');
  }
  console.log(`[OK] Ket noi thanh cong: ${(testRes.stdout || '').trim().split(',')[0]}`);

  // 6. Create database if missing (with Windows WIN1252 template0 fallback)
  console.log(`[2/5] Dang kiem tra CSDL "${database}" ...`);
  const dbCheck = runPsql(psqlExe, pgConfig, ['-d', 'postgres', '-v', 'ON_ERROR_STOP=1', '-tA'], {
    input: `SELECT 1 FROM pg_database WHERE datname = '${database}';\n`,
  });
  if (dbCheck.status !== 0) {
    console.error('\nChi tiet loi:\n' + formatPsqlErrors(dbCheck.stderr || dbCheck.stdout));
    fail(`Khong kiem tra duoc danh sach CSDL tren PostgreSQL.`);
  }
  const dbExists = (dbCheck.stdout || '').trim().split(/\r?\n/).pop() === '1';

  if (dbExists) {
    console.log(`[OK] CSDL "${database}" da ton tai.`);
  } else {
    console.log(`[...] Dang tao CSDL "${database}" (UTF8)...`);
    let createRes = runPsql(psqlExe, pgConfig, ['-d', 'postgres', '-v', 'ON_ERROR_STOP=1'], {
      input: `CREATE DATABASE "${database}" ENCODING 'UTF8';\n`,
    });
    if (createRes.status !== 0 && /incompatible with the encoding of the template database/i.test(createRes.stderr || '')) {
      console.log('[...] Template mac dinh khong phai UTF8 - thu tao lai bang template0 UTF8...');
      createRes = runPsql(psqlExe, pgConfig, ['-d', 'postgres', '-v', 'ON_ERROR_STOP=1'], {
        input: `CREATE DATABASE "${database}" WITH TEMPLATE template0 ENCODING 'UTF8' LC_COLLATE 'C' LC_CTYPE 'C';\n`,
      });
    }
    if (createRes.status !== 0) {
      console.error(createRes.stderr || createRes.stdout || '');
      fail(`Khong tao duoc CSDL "${database}".`);
    }
    console.log(`[OK] Da tao CSDL "${database}".`);
  }

  // 7. Import full SQL on empty DB, or idempotent patch if public.evidence already exists
  console.log('[3/5] Dang nap schema va du lieu mau phan he Soan thao ...');
  const tblCheck = runPsql(psqlExe, pgConfig, ['-d', database, '-v', 'ON_ERROR_STOP=1', '-tA'], {
    input: "SELECT 1 FROM information_schema.tables WHERE table_schema='public' AND table_name='evidence';\n",
  });
  if (tblCheck.status !== 0) {
    console.error('\nChi tiet loi:\n' + formatPsqlErrors(tblCheck.stderr || tblCheck.stdout));
    fail(`Khong kiem tra duoc bang trong CSDL "${database}".`);
  }
  const hasEvidence = (tblCheck.stdout || '').trim().split(/\r?\n/).pop() === '1';

  const sqlToRun = hasEvidence ? PATCH_SQL : FULL_SQL;
  const relLabel = path.relative(ROOT, sqlToRun);
  if (hasEvidence) {
    console.log(`[OK] Phat hien bang public.evidence da ton tai - chay ban va idempotent: ${relLabel}`);
  } else {
    console.log(`[...] CSDL trong - import day du: ${relLabel}`);
  }

  const importRes = runPsql(psqlExe, pgConfig, ['-d', database, '-v', 'ON_ERROR_STOP=1', '-q', '-f', sqlToRun]);
  if (importRes.status !== 0) {
    const cleaned = formatPsqlErrors(importRes.stderr || importRes.stdout);
    console.error('\nChi tiet loi SQL:\n' + (cleaned || '(Khong co thong bao chi tiet)'));
    fail(`Co loi khi nap file ${relLabel} vao CSDL "${database}".`);
  }
  console.log('[OK] Da nap SQL thanh cong.');

  // Print table count summary
  console.log(`\n--- Thong ke du lieu trong "${database}" ---`);
  const summarySql = [
    "SELECT 'org_unit' AS bang, count(*) AS so_dong FROM public.org_unit",
    "UNION ALL SELECT 'profiles', count(*) FROM public.profiles",
    "UNION ALL SELECT 'training_program', count(*) FROM public.training_program",
    "UNION ALL SELECT 'standard', count(*) FROM public.standard",
    "UNION ALL SELECT 'criterion', count(*) FROM public.criterion",
    "UNION ALL SELECT 'evidence', count(*) FROM public.evidence",
    "UNION ALL SELECT 'evidence_version', count(*) FROM public.evidence_version",
    "UNION ALL SELECT 'evidence_draft', count(*) FROM public.evidence_draft",
    "UNION ALL SELECT 'institution_profile', count(*) FROM public.institution_profile",
    "UNION ALL SELECT 'document_template', count(*) FROM public.document_template",
    'ORDER BY bang;',
  ].join(' ');
  runPsql(psqlExe, pgConfig, ['-d', database, '-c', summarySql], { inheritStdout: true });

  // 8. Create local storage dir & write .env
  console.log('[4/5] Dang cau hinh .env va thu muc luu tru tep noi bo ...');
  fs.mkdirSync(STORAGE_DIR, { recursive: true });
  fs.mkdirSync(PHYSICAL_DIR, { recursive: true });

  let shouldWriteEnv = true;
  if (fs.existsSync(ENV_PATH) && !USE_DEFAULTS) {
    const ans = await promptTextFallback('File .env da ton tai. Ghi de cau hinh PostgreSQL moi? (y/N)', 'N');
    shouldWriteEnv = ans.toLowerCase() === 'y' || ans.toLowerCase() === 'yes';
  }

  if (shouldWriteEnv) {
    const databaseUrl = `postgresql://${encodeURIComponent(user)}:${encodeURIComponent(password)}@${host}:${port}/${database}`;
    writeEnvFile(ENV_PATH, {
      PORT: appPort,
      PGHOST: host,
      PGPORT: port,
      PGUSER: user,
      PGDATABASE: database,
      LOCAL_PG_PASSWORD: password,
      DATABASE_URL: databaseUrl,
      DJANGO_SECRET_KEY: existingEnv.DJANGO_SECRET_KEY || crypto.randomBytes(24).toString('hex'),
    });
    console.log(`[OK] Da ghi file .env (PORT=${appPort}, VITE_USE_MOCK=true, da bao ve trong .gitignore).`);
  } else {
    console.log('[OK] Giu nguyen file .env hien co.');
  }

  // 9. Install Node.js dependencies
  if (SKIP_INSTALL) {
    console.log('\n[5/5] Bo qua npm install (--skip-install).');
  } else {
    console.log('\n[5/5] Dang cai dat thu vien Node.js (npm install)...');
    const runNpmInstall = (extraArgs = '') => {
      if (IS_WIN) {
        return spawnSync(`npm.cmd install --no-audit --no-fund${extraArgs ? ' ' + extraArgs : ''}`, {
          cwd: ROOT,
          stdio: 'inherit',
          shell: true,
        });
      }
      const args = ['install', '--no-audit', '--no-fund'];
      if (extraArgs) args.push(...extraArgs.split(/\s+/).filter(Boolean));
      return spawnSync('npm', args, { cwd: ROOT, stdio: 'inherit' });
    };

    let npmRes = runNpmInstall();
    if (npmRes.status !== 0) {
      console.warn('\n[CANH BAO] npm install gap xung dot peer dependency — thu lai voi --legacy-peer-deps...');
      npmRes = runNpmInstall('--legacy-peer-deps');
    }
    if (npmRes.status !== 0) {
      fail('npm install that bai. Kiem tra ket noi mang (hoac xoa node_modules roi chay lai setup.bat).');
    }
    const requiredPaths = [
      path.join(ROOT, 'node_modules', 'tsx', 'dist', 'cli.mjs'),
      path.join(ROOT, 'node_modules', 'vite', 'package.json'),
      path.join(ROOT, 'node_modules', 'express', 'package.json'),
    ];
    const missing = requiredPaths.filter((p) => !fs.existsSync(p));
    if (missing.length > 0) {
      fail('npm install chua cai du thu vien can thiet. Hay xoa thu muc node_modules va chay lai setup.bat.');
    }
    console.log('[OK] Cai dat thu vien Node.js thanh cong.');
  }

  console.log('\n============================================================================');
  console.log('  HOAN TAT CAI DAT!');
  console.log(`  - CSDL PostgreSQL: ${host}:${port}/${database} (mo bang pgAdmin 4 de kiem tra)`);
  console.log(`  - Dia chi ung dung: http://localhost:${appPort}  hoac  http://127.0.0.1:${appPort}`);
  console.log(`  - Kho thu muc vat ly: ${PHYSICAL_DIR}`);
  console.log(`  - File SQL tron goi: docs${path.sep}db${path.sep}QEMS_SOAN_THAO_FULL_POSTGRES.sql`);
  console.log('  - De khoi dong ung dung, hay chay: run.bat');
  console.log('============================================================================\n');
}

main().catch((err) => {
  fail(err instanceof Error ? err.message : String(err));
});

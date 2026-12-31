// الاتصال بقاعدة المصدر: استعلام عادي، وجلسة واحدة بتصدّر snapshot للـdump
// وللمانيفست مع بعض.
//
// ليه snapshot مشروكة: المانيفست لازم يوصف اللي في النسخة بالظبط. لو حسبناه
// على القاعدة الحية بعد الـdump، أي كتابة بينهم بتخلي المانيفست يوصف حالة
// تانية — وده بالظبط اللي الخطة رفضته (ملحق، بند ٥). مشروع Supabase فيه قاعدة
// واحدة، فمفيش «قاعدة مؤقتة» نستعيد فيها عشان نحسب منها في الإنتاج؛ الحل هو
// snapshot واحدة يشاركها الـdump والاستعلامات (DECISIONS.md).

import { spawn } from 'node:child_process';
import { run } from './exec.mjs';

const F = '\u001f';
const BASE = ['-X', '-q', '-A', '-t', '-F', F, '-v', 'ON_ERROR_STOP=1'];

function parse(stdout) {
  return stdout
    .split('\n')
    .filter((line) => line.length > 0)
    .map((line) => line.split(F));
}

export function openSession(dbUrl, { env = {} } = {}) {
  const child = spawn('psql', [...BASE, '-d', dbUrl], {
    env: { ...process.env, ...env },
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  let buffer = '';
  let stderr = '';
  let pending = null;
  let counter = 0;
  let closed = false;

  child.stdout.setEncoding('utf8');
  child.stderr.setEncoding('utf8');
  child.stderr.on('data', (d) => {
    stderr += d;
  });
  child.stdout.on('data', (d) => {
    buffer += d;
    drain();
  });
  child.on('close', (code) => {
    closed = true;
    if (pending) {
      const p = pending;
      pending = null;
      p.reject(new Error(`psql session closed (${code}): ${stderr.trim().slice(0, 800)}`));
    }
  });

  function drain() {
    if (!pending) return;
    const idx = buffer.indexOf(pending.marker);
    if (idx === -1) return;
    const body = buffer.slice(0, idx);
    buffer = buffer.slice(idx + pending.marker.length);
    const p = pending;
    pending = null;
    p.resolve(parse(body));
  }

  function query(sql) {
    if (closed) return Promise.reject(new Error('psql session closed'));
    counter += 1;
    const marker = `__SNAPSHOT_${process.pid}_${counter}__`;
    return new Promise((resolve, reject) => {
      pending = { marker, resolve, reject };
      child.stdin.write(`${sql};\n\\echo ${marker}\n`);
    });
  }

  return {
    query,
    close() {
      if (!closed) child.stdin.end('\\q\n');
      return new Promise((resolve) => {
        if (closed) return resolve();
        child.on('close', () => resolve());
        // من غير unref() التايمر بيمنع العملية تخرج لو الـpsql علّق (ل-10).
        setTimeout(resolve, 2000).unref?.();
      });
    },
  };
}

export async function openSnapshot(dbUrl, opts = {}) {
  const session = openSession(dbUrl, opts);
  await session.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
  await session.query("SET LOCAL TimeZone = 'UTC'");
  await session.query('SET LOCAL extra_float_digits = 0');
  await session.query('SET LOCAL statement_timeout = 0');
  // الجلسة بتفضل خاملة طول الـpg_dump (المانيفست بيتحسب على نفس الـsnapshot)،
  // و`statement_timeout = 0` لوحده ما بيمنعش قطع الاتصال بـ
  // idle_in_transaction_session_timeout على القاعدة الحية (المراجعة الموحّدة، م-4).
  await session.query('SET LOCAL idle_in_transaction_session_timeout = 0');
  const rows = await session.query('SELECT pg_export_snapshot()');
  const snapshotId = rows[0]?.[0];
  if (!snapshotId) throw new Error('could not export a snapshot');
  return {
    snapshotId,
    query: session.query,
    async finish() {
      await session.query('COMMIT');
      await session.close();
    },
    async abort() {
      await session.close();
    },
  };
}

export async function query(dbUrl, sql, opts = {}) {
  const session = openSession(dbUrl, opts);
  try {
    return await session.query(sql);
  } finally {
    await session.close();
  }
}

// نسخة pg_dump لازم تكون نفس الـmajor بتاع السيرفر: أرشيف 17 فيه
// `SET transaction_timeout` وسيرفر 16 بيرفضه. الـdrill بيختار الصورة من العميل،
// ووظيفة النسخة الإنتاجية ما كانتش بتتحقق من النسخة خالص (المراجعة الموحّدة، م-3).
export function clientMajorFromVersion(text) {
  const m = /(\d+)\.\d+/.exec(String(text));
  return m ? Number(m[1]) : null;
}

export async function assertDumpClientMajor(session) {
  const serverVersion = (await session.query('show server_version'))[0]?.[0] ?? '';
  const serverMajor = clientMajorFromVersion(serverVersion);
  const { stdout } = await run('pg_dump', ['--version'], { quiet: true });
  const clientMajor = clientMajorFromVersion(stdout);
  if (!serverMajor || !clientMajor) {
    throw new Error(`cannot read the Postgres majors (server ${serverVersion}, client ${stdout.trim()})`);
  }
  if (serverMajor !== clientMajor) {
    throw new Error(
      `pg_dump is ${clientMajor}.x but the server is ${serverMajor}.x: install the matching client (a newer archive is rejected by an older server)`,
    );
  }
  return { serverMajor, clientMajor };
}

// الفحص اللي بيحوّل «نسخة بتقرا صفر صفوف من غير ما حد ياخد باله» لفشل صريح
// (مراجعة ميوز، 27 ديسمبر): لو backup_role مش عنده BYPASSRLS، كل جدول عليه RLS
// لازم يكون عليه سياسة قراءة ليه. القايمة بتتطبع بالاسم.
export async function assertBackupRoleCanReadRls(session) {
  const bypass = (await session.query("select rolbypassrls from pg_roles where rolname = 'backup_role'"))[0]?.[0];
  if (bypass === 't') return { bypassrls: true, tables: [] };
  const rows = await session.query(
    `select n.nspname, c.relname
       from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname in ('public', 'auth') and c.relkind in ('r', 'p')
        and (c.relrowsecurity or c.relforcerowsecurity)
        and not exists (
          -- السياسة بتتحسب بس لو فعلاً بتقرا كل حاجة: أمر قراءة، مسموحة (مش
          -- مقيدة)، وشرطها true. سياسة موجودة بشرط زي is_any_shop_owner() أو
          -- سياسة restrictive بتعدّي الفحص وتخلي النسخة تاخد جزء من الصفوف
          -- بصمت — وده بالظبط اللي الفحص موجود عشانه (مراجعة ميوز).
          select 1 from pg_policies p
           where p.schemaname = n.nspname and p.tablename = c.relname
             and ('backup_role' = any(p.roles) or 'public' = any(p.roles))
             and p.cmd in ('SELECT', 'ALL')
             and p.permissive = 'PERMISSIVE'
             and coalesce(p.qual, 'true') = 'true')
      order by 1, 2`,
  );
  const tables = rows.map(([schema, table]) => `${schema}.${table}`);
  if (tables.length) {
    throw new Error(
      `backup_role has no BYPASSRLS and no SELECT policy on ${tables.length} table(s): ${tables.join(', ')} — the backup would dump them empty. Create the role with BYPASSRLS (scripts/backups/docs/launch.md) or add a backup_role_read policy in that table's migration`,
    );
  }
  return { bypassrls: false, tables };
}

export function quoteIdent(name) {
  return `"${String(name).replace(/"/g, '""')}"`;
}

export function quoteLiteral(value) {
  return `'${String(value).replace(/'/g, "''")}'`;
}

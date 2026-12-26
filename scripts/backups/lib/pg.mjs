// الاتصال بقاعدة المصدر: استعلام عادي، وجلسة واحدة بتصدّر snapshot للـdump
// وللمانيفست مع بعض.
//
// ليه snapshot مشروكة: المانيفست لازم يوصف اللي في النسخة بالظبط. لو حسبناه
// على القاعدة الحية بعد الـdump، أي كتابة بينهم بتخلي المانيفست يوصف حالة
// تانية — وده بالظبط اللي الخطة رفضته (ملحق، بند ٥). مشروع Supabase فيه قاعدة
// واحدة، فمفيش «قاعدة مؤقتة» نستعيد فيها عشان نحسب منها في الإنتاج؛ الحل هو
// snapshot واحدة يشاركها الـdump والاستعلامات (DECISIONS.md).

import { spawn } from 'node:child_process';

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
        setTimeout(resolve, 2000);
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

export function quoteIdent(name) {
  return `"${String(name).replace(/"/g, '""')}"`;
}

export function quoteLiteral(value) {
  return `'${String(value).replace(/'/g, "''")}'`;
}

#!/usr/bin/env node
// المسار الاحتياطي للسياسات، مقاس في الـdrill (مراجعة ميوز، 27 ديسمبر). الحاجتين
// اللي بيتثبتوا على نفس القاعدة وعلى نفس بيانات النسخة الحقيقية:
// 1) دور من غير `BYPASSRLS` ومن غير سياسات: النسخة **بتفشل بصوت عالي** وبتسمّي
//    الجداول اللي مش مقروءة — مش بتطلع نسخة ناقصة بصمت،
// 2) نفس الدور بعد ما السياسات تتكتب: الـdump بينجح بـ`--enable-row-security`
//    وبيطلع نفس عدد صفوف كل جدول زي نسخة `BYPASSRLS`.
// السياسات في (2) بتتكتب بنفس جملة 0080، عشان الشكل اللي بيتقاس هو الشكل اللي
// الترحيل بيكتبه.

import { mkdir, readFile, readdir, rm } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { log, run } from '../lib/exec.mjs';
import { query } from '../lib/pg.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));

// عدد صفوف كل جدول من نص الأرشيف: `pg_restore -a` بيكتب `COPY <table> (…)
// FROM stdin;` بعدد صفوفه، وبعدهم سطر `\.`.
export function copyRowCounts(sql) {
  const lines = sql.split('\n');
  const counts = new Map();
  for (let i = 0; i < lines.length; i++) {
    const m = /^COPY ([^\s(]+) \(/.exec(lines[i]);
    if (!m) continue;
    let j = i + 1;
    while (j < lines.length && lines[j] !== '\\.') j++;
    counts.set(m[1], (counts.get(m[1]) ?? 0) + (j - i - 1));
    i = j;
  }
  return counts;
}

export function diffCounts(a, b) {
  const diffs = [];
  for (const table of new Set([...a.keys(), ...b.keys()])) {
    const left = a.get(table) ?? 0;
    const right = b.get(table) ?? 0;
    if (left !== right) diffs.push(`${table}: ${left} vs ${right}`);
  }
  return diffs;
}

async function archiveCounts(dumpPath, side) {
  const { stdout } = await run('pg_restore', ['-a', '-f', '-', dumpPath], { quiet: true });
  const counts = copyRowCounts(stdout);
  if (counts.size === 0) throw new Error(`${side} dump has no COPY blocks`);
  return counts;
}

async function readManifest(workDir) {
  const files = await readdir(workDir);
  const name = files.find((f) => f.endsWith('.manifest.json'));
  if (!name) throw new Error('policy route: no manifest was produced');
  return JSON.parse(await readFile(path.join(workDir, name), 'utf8'));
}

// مقارنة الهاش لكل جدول، مش عدد الصفوف بس: عددين متساويين بصفوف مختلفة كانوا
// بيعدّوا (مراجعة ميوز).
export function diffTableHashes(expected, actual) {
  const key = (t) => `${t.schema}.${t.table}`;
  const a = new Map((expected ?? []).map((t) => [key(t), t]));
  const b = new Map((actual ?? []).map((t) => [key(t), t]));
  const diffs = [];
  for (const k of new Set([...a.keys(), ...b.keys()])) {
    const left = a.get(k);
    const right = b.get(k);
    if (!left || !right) diffs.push(`${k}: missing on one side`);
    else if (Number(left.rows) !== Number(right.rows) || left.sha256 !== right.sha256) {
      diffs.push(`${k}: rows ${left.rows}/${right.rows} hash ${left.sha256 === right.sha256 ? 'same' : 'differs'}`);
    }
  }
  return diffs;
}

async function dumpPolicy({ backupUrl, workDir, ageIdentityFile, env, allowFailure }) {
  await mkdir(workDir, { recursive: true });
  const out = await run('node', [path.join(HERE, '..', 'backup.mjs'), '--skip-upload'], {
    env: { ...env, SUPABASE_DB_URL: backupUrl, WORK_DIR: workDir },
    allowFailure,
  });
  if (allowFailure) return out;
  if (!out.stdout.includes('rls read check ok (bypassrls=false)')) {
    throw new Error('policy route: the backup ran with BYPASSRLS, so the route was not exercised');
  }
  const files = await readdir(workDir);
  const manifestName = files.find((f) => f.endsWith('.manifest.json'));
  if (!manifestName) throw new Error('policy route: no manifest was produced');
  const tag = manifestName.replace(/\.manifest\.json$/, '');
  const plain = path.join(workDir, `${tag}.dump`);
  await run('age', ['--decrypt', '--identity', ageIdentityFile, '--output', plain, path.join(workDir, `${tag}.dump.age`)], {
    quiet: true,
  });
  return plain;
}

// نفس الجملة اللي في 0080 (سياسة select صريحة لـbackup_role على كل جداول public).
const POLICIES_ON = `
do $$
declare
  t record;
begin
  for t in
    select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and c.relkind in ('r', 'p') and not c.relispartition order by 1
  loop
    execute format('drop policy if exists backup_role_read on public.%I', t.relname);
    execute format('create policy backup_role_read on public.%I for select to backup_role using (true)', t.relname);
  end loop;
end $$`;

const POLICIES_OFF = `
do $$
declare
  t record;
begin
  for t in select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and c.relkind in ('r', 'p') and not c.relispartition
  loop
    execute format('drop policy if exists backup_role_read on public.%I', t.relname);
  end loop;
end $$`;

export async function checkPolicyRoute({ sourceUrl, backupUrl, plainDumpPath, workDir, ageIdentityFile, env }) {
  await query(sourceUrl, 'alter role backup_role nobypassrls', { env: { PGOPTIONS: '' } });
  let policyDump;
  try {
    // (1) الفشل الصريح: من غير سياسات، الدور مش قادر يقرا.
    const loud = await dumpPolicy({ backupUrl, workDir: path.join(workDir, 'loud'), ageIdentityFile, env, allowFailure: true });
    const message = `${loud.stdout}\n${loud.stderr}`;
    if (loud.code === 0) throw new Error('policy route: the backup succeeded for a role that cannot read the RLS tables');
    if (!/no BYPASSRLS and no SELECT policy/.test(message) || !/public\./.test(message)) {
      throw new Error(`policy route: the failure did not name the unreadable tables: ${message.slice(-300)}`);
    }
    log('harness: no-BYPASSRLS role without policies fails loudly and names the tables');

    // (2) نفس الدور بعد السياسات: نفس النسخة، نفس عدد الصفوف.
    await query(sourceUrl, POLICIES_ON, { env: { PGOPTIONS: '' } });
    policyDump = await dumpPolicy({ backupUrl, workDir: path.join(workDir, 'policies'), ageIdentityFile, env });
  } finally {
    await query(sourceUrl, POLICIES_OFF, { env: { PGOPTIONS: '' } }).catch(() => {});
    await query(sourceUrl, 'alter role backup_role bypassrls', { env: { PGOPTIONS: '' } });
  }

  const [bypassManifest, policyManifest] = await Promise.all([
    readManifest(path.dirname(plainDumpPath)),
    readManifest(path.join(workDir, 'policies')),
  ]);
  const hashDiffs = diffTableHashes(bypassManifest.tables, policyManifest.tables);
  if (hashDiffs.length) throw new Error(`policy route changed table hashes: ${hashDiffs.slice(0, 5).join(', ')}`);
  const countDiffs = diffCounts(await archiveCounts(plainDumpPath, 'bypassrls'), await archiveCounts(policyDump, 'policy'));
  await rm(policyDump, { force: true });
  if (countDiffs.length) throw new Error(`policy route dump lost rows: ${countDiffs.slice(0, 5).join(', ')}`);
  log('harness: policy route (no BYPASSRLS + policies) dumped identical table hashes and row counts');
}

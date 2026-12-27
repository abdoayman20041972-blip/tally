#!/usr/bin/env node
// الـdrill الكامل في CI: قاعدة مصدر حقيقية الشكل → نسخة حقيقية → استعادة حقيقية
// على قاعدة نضيفة → صفر فروق → ثم اختبار سلبي يثبت إن المقارنة ليها سنان.
//
// اللي بيثبت هنا: السكربتات نفسها (pg_dump بالـsnapshot، التشفير، المانيفست،
// مسار الاستعادة، المقارنة) على سكيما التطبيق الحقيقية بعد كل ترحيلاته.
// اللي مش بيثبت هنا: مشروع Supabase حقيقي (auth.users حقيقية، PostgREST،
// PowerSync، RTO) — ده الـdrill الربع سنوي المسجل في docs/restore-log.md.

import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { log, run } from '../lib/exec.mjs';
import { query, quoteLiteral } from '../lib/pg.mjs';
import { migrationFilesAt, appHead, showFile } from '../lib/git.mjs';
import { checkProvisionedRoles } from './roles.mjs';
import { runAsSupabaseProject } from './non-superuser.mjs';
import { runGuardCases } from './guards.mjs';
import { checkPolicyRoute } from './rls-route.mjs';

const SUPER = process.env.PGSUPER; // postgres://postgres:pw@host:5432/postgres
const APP_REPO = process.env.APP_REPO ?? 'app';
const AGE_RECIPIENT_FILE = path.join(process.env.WORK ?? 'work', 'age.pub');
const AGE_IDENTITY_FILE = path.join(process.env.WORK ?? 'work', 'age.key');
const WORK = path.join(process.env.WORK ?? 'work', 'out');
const HERE = path.dirname(fileURLToPath(import.meta.url));

const SOURCE_DB = 'tally_source';
// هدف الـdrill مش مشروع Supabase، فالـref بيتقال صريح (ولازم يختلف عن
// SUPABASE_PROJECT_REF اللي بيتسجل في المانيفست).
const TARGET_REF = 'ci-drill-target';
const TARGET_DB = 'tally_target';
const BACKUP_PASSWORD = 'drill-backup-password-0123456789abcdef';

function dbUrl(name, user = 'postgres', password = process.env.PGPASSWORD ?? 'postgres') {
  const u = new URL(SUPER);
  u.pathname = `/${name}`;
  u.username = user;
  u.password = password;
  return u.toString();
}

async function psqlFile(url, file) {
  await run('psql', ['-X', '-q', '-v', 'ON_ERROR_STOP=1', '-d', url, '-f', file], {
    quiet: true,
    env: { PGOPTIONS: '' },
  });
}

async function psqlText(url, sql) {
  await run('psql', ['-X', '-q', '-v', 'ON_ERROR_STOP=1', '-d', url, '-f', '-'], {
    input: sql,
    quiet: true,
    env: { PGOPTIONS: '' },
  });
}

async function recreateDatabase(name) {
  await query(SUPER, `drop database if exists ${name} with (force)`);
  await query(SUPER, `create database ${name}`);
}

async function applyAppMigrations(url, commit) {
  const files = await migrationFilesAt(APP_REPO, commit);
  log(`harness: applying ${files.length} app migrations at ${commit.slice(0, 7)}`);
  for (const file of files) {
    const sql = await showFile(APP_REPO, commit, `supabase/migrations/${file}`);
    await psqlText(url, sql);
    const version = file.split('_')[0];
    const name = file.slice(version.length + 1).replace(/\.sql$/, '');
    await query(
      url,
      `insert into supabase_migrations.schema_migrations (version, name) values (${quoteLiteral(version)}, ${quoteLiteral(name)})`,
      { env: { PGOPTIONS: '' } },
    );
  }
  return files;
}

async function main() {
  if (!SUPER) throw new Error('PGSUPER is required');
  await run('mkdir', ['-p', WORK]);
  const head = await appHead(APP_REPO, process.env.APP_REF ?? 'main');

  // 0) قاعدة مصدر نضيفة + شكل Supabase المصغّر.
  await recreateDatabase(SOURCE_DB);
  await recreateDatabase(TARGET_DB);
  const source = dbUrl(SOURCE_DB);
  const target = dbUrl(TARGET_DB);
  for (const url of [source, target]) await psqlFile(url, path.join(HERE, 'bootstrap.sql'));
  log('harness: bootstrap applied to source and target');

  // 1) الترحيلات الحقيقية + بيانات الاختبار على المصدر.
  await applyAppMigrations(source, head);
  await psqlFile(source, path.join(HERE, 'seed.sql'));
  log('harness: source seeded');

  // 1ب) سكربت التزويد الحقيقي + التأكد إن الدورين شغالين بعده: `ping_role`
  //     كان بيطلع من السكربت بلا USAGE على public (المراجعة الموحّدة، ع-3).
  await checkProvisionedRoles(source);

  // 2) دور النسخ: الباسورد بس هنا (في الإنتاج بيتحط بسكربت provision).
  await query(
    source,
    `alter role backup_role login password ${quoteLiteral(BACKUP_PASSWORD)}`,
    { env: { PGOPTIONS: '' } },
  );

  // 3) مفتاح age للاختبار: بيتولد في الـjob وبيموت معاه.
  await run('age-keygen', ['--output', AGE_IDENTITY_FILE], { quiet: true });
  const pub = (await run('age-keygen', ['-y', AGE_IDENTITY_FILE], { quiet: true })).stdout.trim();
  log(`harness: age recipient ${pub.slice(0, 12)}…`);

  // 4) النسخة الحقيقية بأوامر الإنتاج نفسها.
  const backupUrl = dbUrl(SOURCE_DB, 'backup_role', BACKUP_PASSWORD);
  await run('node', [path.join(HERE, '..', 'backup.mjs'), '--skip-upload'], {
    env: {
      SUPABASE_DB_URL: backupUrl,
      SUPABASE_PROJECT_REF: 'ci-drill',
      AGE_PUBLIC_KEY: pub,
      AGE_IDENTITY: AGE_IDENTITY_FILE,
      APP_REPO_DIR: APP_REPO,
      APP_REF: process.env.APP_REF ?? 'main',
      WORK_DIR: WORK,
    },
  });

  const outFiles = await run('bash', ['-lc', `ls ${WORK}`], { quiet: true });
  const manifestName = outFiles.stdout
    .split('\n')
    .map((l) => l.trim())
    .find((l) => l.endsWith('.manifest.json'));
  if (!manifestName) throw new Error('no manifest was produced');
  const tag = manifestName.replace(/\.manifest\.json$/, '');
  const manifestPath = path.join(WORK, manifestName);
  const dumpPath = path.join(WORK, `${tag}.dump.age`);

  // 5) فك التشفير: النسخة اللي هتترجع هي اللي اترفعت فعلاً.
  const plain = path.join(WORK, `${tag}.dump`);
  await run('age', ['--decrypt', '--identity', AGE_IDENTITY_FILE, '--output', plain, dumpPath], { quiet: true });
  const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
  const { sha256Hex } = await import('../lib/naming.mjs');
  const plainSha = sha256Hex(await readFile(plain));
  if (plainSha !== manifest.backup.sha256_dump) throw new Error('decrypted dump does not match the manifest');
  log('harness: decrypted dump matches the manifest sha256');

  // 5ب) المسار الاحتياطي: نفس النسخة بدور من غير BYPASSRLS — السياسات +
  //     --enable-row-security + الفحص. المراجعة لقت إن المسار ده ما كانش بيطلع
  //     نسخة شغالة، والـdrill لازم يقيسه مش يفترضه.
  await checkPolicyRoute({
    sourceUrl: source,
    backupUrl,
    plainDumpPath: plain,
    workDir: path.join(WORK, 'policy-route'),
    ageIdentityFile: AGE_IDENTITY_FILE,
    env: {
      SUPABASE_PROJECT_REF: 'ci-drill-policy',
      AGE_PUBLIC_KEY: pub,
      AGE_IDENTITY: AGE_IDENTITY_FILE,
      APP_REPO_DIR: APP_REPO,
      APP_REF: process.env.APP_REF ?? 'main',
    },
  });

  // 6) الاستعادة + المقارنة.
  await run('node', [
    path.join(HERE, '..', 'restore-drill.mjs'),
    '--manifest', manifestPath,
    '--dump', plain,
    '--target-url', target,
    '--target-project-ref', TARGET_REF,
    '--app-repo', APP_REPO,
  ]);

  // 7) اختبار سلبي: تعديل صف واحد لازم يخلّي المقارنة تفشل.
  await query(
    target,
    `update public.products set price = price + 1 where id = 'cccccccc-1111-4111-8111-111111111111'`,
    { env: { PGOPTIONS: '' } },
  );
  const negative = await run('node', [path.join(HERE, '..', 'compare.mjs'), '--manifest', manifestPath, '--target-url', target], {
    allowFailure: true,
  });
  if (negative.code === 0) throw new Error('negative test failed: a tampered row was not detected');
  log(`harness: negative test passed (compare exited ${negative.code} on a tampered row)`);

  // 8) حارس الهدف: كل قاعدة لوحدها على هدف بيسمح بقاعدة واحدة بس تفشل.
  await runGuardCases({
    targetUrl: target,
    targetRef: TARGET_REF,
    manifestPath,
    manifest,
    dumpPath: plain,
    appRepo: APP_REPO,
    resetTarget: async () => {
      await recreateDatabase(TARGET_DB);
      await psqlFile(target, path.join(HERE, 'bootstrap.sql'));
    },
  });

  // 7ب) المسار الواقعي على Supabase: مفيش session_replication_role، فالتريجرز
  // شغالة والتحميل بيعدي بتعطيلها. بنعيد الهدف من الأول وبنعيد الـdrill كده.
  await recreateDatabase(TARGET_DB);
  await psqlFile(target, path.join(HERE, 'bootstrap.sql'));
  await run('node', [
    path.join(HERE, '..', 'restore-drill.mjs'),
    '--manifest', manifestPath,
    '--dump', plain,
    '--target-url', target,
    '--target-project-ref', TARGET_REF,
    '--app-repo', APP_REPO,
    '--no-replica',
  ]);
  log('harness: no-replica path (the one Supabase actually uses) restored with zero diffs');

  // 7ج) الاختبار السلبي على المسار الاحتياطي كمان: «صفر فروق» على مسار مش
  // متجرب باختبار سلبي شهادة بلا سنان.
  await query(
    target,
    `update public.customers set name = name || ' tampered' where id = 'dddddddd-1111-4111-8111-111111111111'`,
    { env: { PGOPTIONS: '' } },
  );
  const negativeNoReplica = await run(
    'node',
    [path.join(HERE, '..', 'compare.mjs'), '--manifest', manifestPath, '--target-url', target],
    { allowFailure: true },
  );
  if (negativeNoReplica.code === 0) {
    throw new Error('negative test on the no-replica path failed: a tampered row was not detected');
  }
  log(`harness: negative test on the no-replica path passed (compare exited ${negativeNoReplica.code})`);

  // 7د) الشكل الحقيقي لمشروع Supabase: الدور مش superuser، وجداول auth مملوكة
  //     لدور تاني. ده الفحص اللي بيثبت المسار الاحتياطي (المراجعة الموحّدة، ع-1).
  await runAsSupabaseProject({
    superUrl: SUPER,
    manifestPath,
    dumpPath: plain,
    appRepo: APP_REPO,
  });

  log('harness: DRILL PASSED — backup, encrypt, restore, zero-diff comparison, and the negative test');
  log(`harness: tag ${tag}, app commit ${manifest.app.commit}, tables ${manifest.tables.length}`);
  await rm(plain, { force: true });
}

main().catch((error) => {
  log(`harness: FAILED ${error?.message ?? error}`);
  process.exitCode = 1;
});

#!/usr/bin/env node
// الـdrill: استعادة حقيقية لنسخة حقيقية على قاعدة نضيفة، ومقارنة صفر فروق.
//
// المسار (خطة المرحلة ٧، بند ٢) — مسار واحد محسوم:
//   1) السكيما من الترحيلات، متوقفة عند رأس النسخة نفسه (مش أعلى رأس على main).
//   2) بيانات auth: users + identities بس.
//   3) بيانات public: نطاق السكيما كامل (بالسيكونسات)، مش فلتر جدول.
//   4) المقارنة **قبل** أي ترحيل لقدام: أي ترحيل بيغيّر قيم بيطلّع فروق على
//      استعادة صحيحة (الملحق، بند ٢)، فالترقية خطوة منفصلة وبعد المقارنة.
//
// نسخة العميل (pg_dump/pg_restore) لازم تكون نفس الـmajor بتاع السيرفر: أرشيف
// pg_dump 17 فيه `SET transaction_timeout`، وسيرفر 16 بيرفضه. في الـworkflow
// بنقرا الـmajor من العميل المثبّت ونشغّل صورة postgres بنفسه، مش رقم ثابت.
//
// ليه كل أمر استعادة بيتنفذ بـPGOPTIONS="-c session_replication_role=replica":
// السكيما بتيجي من الترحيلات، يعني التريجرز موجودة أثناء التحميل. من غير كده
// تريجر بذرة الصلاحيات على shops بيزرع صفوف ويصطدم ببيانات النسخة. وكل
// pg_restore جلسة منفصلة، فالإعداد لازم يبقى في الأمر نفسه.

import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { log, run } from './lib/exec.mjs';
import { openSession, query, quoteLiteral } from './lib/pg.mjs';
import { redactDbUrl } from './lib/config.mjs';
import { compareTarget, printComparison } from './compare.mjs';
import { migrationFileFor } from './lib/manifest.mjs';
import { sha256Hex } from './lib/naming.mjs';
import { migrationFilesAt, showFile } from './lib/git.mjs';

const argv = process.argv.slice(2);
const get = (flag, fallback = null) => {
  const i = argv.indexOf(flag);
  return i === -1 ? fallback : argv[i + 1];
};
const has = (flag) => argv.includes(flag);

const MANIFEST = get('--manifest');
const DUMP = get('--dump');
const TARGET = get('--target-url') ?? process.env.TARGET_DB_URL;
const APP_REPO = get('--app-repo', process.env.APP_REPO_DIR ?? '.app-repo');
const RESTORE_ROLE = get('--restore-role', 'postgres');
const EXPECT_DIFF = has('--expect-diff');
const PUSH_FORWARD = has('--push-forward');
// --no-replica: المسار الاحتياطي (مفيش session_replication_role، فالتريجرز شغالة
// والتحميل بيعدي بتعطيلها). على Supabase ده المسار الواقعي، ولازم يتجرّب.
const NO_REPLICA = has('--no-replica');
const TARGET_PROJECT_REF = get('--target-project-ref', process.env.TARGET_PROJECT_REF);
// --allow-nonempty بياخد هوية الهدف بالحرف (قاعدة@سيرفر) اللي بتتطبع في اللوج:
// موافقة عامة على «هدف فيه جداول» مش موافقة على هدف بعينه.
const ALLOW_NONEMPTY = get('--allow-nonempty');


const PGOPTIONS = '-c session_replication_role=replica';

// الـref بتاع المشروع من رابط الاتصال: <role>.<ref> في اسم المستخدم (pooler)،
// أو db.<ref>.supabase.co في الهوست (اتصال مباشر).
export function projectRefFromUrl(url) {
  try {
    const u = new URL(url);
    const user = decodeURIComponent(u.username ?? '');
    const fromUser = /^[^.]+[.]([a-z0-9]{16,})$/.exec(user);
    if (fromUser) return fromUser[1];
    const fromHost = /^db[.]([a-z0-9]{16,})[.]supabase[.]co$/i.exec(u.hostname ?? '');
    if (fromHost) return fromHost[1];
    return null;
  } catch {
    return null;
  }
}

async function capabilityCheck() {
  // أول خطوة: الدور بيقدر يضبط session_replication_role؟ استعلام واحد.
  const rows = await query(
    TARGET,
    "begin; select set_config('session_replication_role','replica',true); rollback;",
    { env: { PGOPTIONS: '' } },
  ).catch((e) => ({ error: e.message }));
  if (!Array.isArray(rows)) return { ok: false, reason: rows.error };
  return { ok: true };
}

// القايمة اللي بتتعطّل في المسار الاحتياطي: كل جداول public (المفاتيح الخارجية
// بتتنفّذ كتريجرز داخلية، فتعطيل التريجرز العادية مش كفاية) + كل جداول auth،
// لأن الأرشيف بيحمّل auth.users وauth.identities وتريجرز users في مشروع حقيقي
// شغالة. القايمة من الكتالوج مش مكتوبة بإيد: جدول جديد (أو مقسّم) بيتغطى لوحده.
async function listSeedTriggers() {
  const rows = await query(
    TARGET,
    `select n.nspname, c.relname
       from pg_class c
       join pg_namespace n on n.oid = c.relnamespace
      where n.nspname in ('public', 'auth') and c.relkind in ('r', 'p')
      order by 1, 2`,
  );
  return rows.map(([schema, table]) => ({ schema, table }));
}

// حارس الهدف: الـdrill بيمسح. قبل أي ترحيل أو truncate لازم نتأكد إننا على
// الهدف الصح ومعانا النسخة الصح. من غير الحارس ده، TARGET_DB_URL غلط على
// الإنتاج = مسح المحل والحسابات.
async function assertTargetSafe(manifest, dumpPath) {
  const expectedSha = manifest.backup?.sha256_dump;
  if (!expectedSha) throw new Error('manifest has no backup.sha256_dump: the dump cannot be verified');
  const dump = await readFile(dumpPath);
  const sha = sha256Hex(dump);
  if (sha !== expectedSha) {
    throw new Error(`dump sha256 ${sha.slice(0, 12)} does not match the manifest (${String(expectedSha).slice(0, 12)})`);
  }

  // فحص الـref اتشال: الاستعادة بتحصل على مشروع **جديد**، فمقارنة ref الهدف
  // بـref المصدر كانت بتقول «مطابق» أو «مختلف» بلا معنى. اللي بيحمي هنا هو
  // إن الهدف فاضي، وإن هوية الهدف (قاعدة/سيرفر) بتتطبع قبل أي مسح.
  // هوية المشروع بتتقرا من الاتصال نفسه، مش من القاعدة: عبر الـpooler الدور
  // اللي بيسجل دخول هو دور حقيقي (postgres)، فـcurrent_user مش بيميّز مشروع.
  // المميّز هو الـref في اسم المستخدم (`<role>.<ref>`) أو في الهوست
  // (`db.<ref>.supabase.co`). للهدف اللي مش Supabase (زي قاعدة الـdrill في CI)
  // الـref بيتقال صريح بـ--target-project-ref.
  const sourceRef = manifest.source?.project_ref ?? null;
  if (!sourceRef) {
    throw new Error('manifest has no source project_ref: cannot tell the source project from the target');
  }
  const targetRef = projectRefFromUrl(TARGET) ?? TARGET_PROJECT_REF;
  if (!targetRef) {
    throw new Error(
      'cannot identify the target project from TARGET_DB_URL (expected <role>.<ref> or db.<ref>.supabase.co); pass --target-project-ref for a non-Supabase target',
    );
  }
  if (targetRef === sourceRef) {
    throw new Error(`target is the backup's own source project (${targetRef}): restore into a new project`);
  }

  const identity = await query(
    TARGET,
    "select current_database(), coalesce(inet_server_addr()::text, 'local')",
    { env: { PGOPTIONS: '' } },
  );

  const rows = await query(
    TARGET,
    "select count(*)::int from information_schema.tables where table_schema = 'public'",
    { env: { PGOPTIONS: '' } },
  );
  const tables = Number(rows[0]?.[0] ?? 0);
  // auth كمان: هدف public فاضي وحسابات موجودة بيتمسح برضه (truncate auth.users).
  const authRows = Number(
    (
      await query(TARGET, 'select count(*)::int from auth.users', { env: { PGOPTIONS: '' } })
    )[0]?.[0] ?? 0,
  );
  const identityLabel = `${targetRef}@${identity[0]?.[0]}@${identity[0]?.[1]}`;
  if (tables > 0 || authRows > 0) {
    if (!ALLOW_NONEMPTY) {
      throw new Error(
        `target ${identityLabel} already has ${tables} table(s) in public and ${authRows} auth user(s): the drill truncates them. Use a fresh project, or pass --allow-nonempty ${identityLabel} after confirming it`,
      );
    }
    if (ALLOW_NONEMPTY !== identityLabel) {
      throw new Error(
        `--allow-nonempty was given for "${ALLOW_NONEMPTY}" but the target is ${identityLabel}`,
      );
    }
  }
  log(
    `drill: target guard passed (dump sha256 ok, target ${identityLabel}, public tables ${tables}, auth users ${authRows}, source ref ${sourceRef})`,
  );
}

async function applyMigrations(manifest) {
  const commit = manifest.app.commit;
  const files = await migrationFilesAt(APP_REPO, commit);
  const ordered = [];
  for (const row of manifest.schema.applied_migrations) {
    const file = migrationFileFor(row, files);
    if (!file) throw new Error(`migration file for ${row.version}_${row.name} is not in ${commit}`);
    ordered.push({ row, file });
  }
  const headIndex = ordered.findIndex((m) => m.file === manifest.schema.migration_head);
  if (headIndex === -1) throw new Error('migration_head is not among the applied migrations');
  const slice = ordered.slice(0, headIndex + 1);

  // إعادة التشغيل على هدف مستعاد: الترحيلات المطبقة بالفعل بتتخطى، وإلا
  // `create table` بيفشل والـdrill بيقف في النص.
  const existing = new Set(
    (
      await query(TARGET, 'select version from supabase_migrations.schema_migrations', {
        env: { PGOPTIONS: '' },
      })
    ).map((r) => r[0]),
  );

  log(`drill: applying ${slice.length} migrations from ${commit} (head ${manifest.schema.migration_head})`);
  let applied = 0;
  for (const { row, file } of slice) {
    if (existing.has(row.version)) continue;
    applied += 1;
    const sql = await showFile(APP_REPO, commit, `supabase/migrations/${file}`);
    await run('psql', ['-X', '-q', '-v', 'ON_ERROR_STOP=1', '-d', TARGET, '-f', '-'], {
      input: sql,
      quiet: true,
      env: { PGOPTIONS: '' },
    });
    await query(
      TARGET,
      `insert into supabase_migrations.schema_migrations (version, name)
       values (${quoteLiteral(row.version)}, ${quoteLiteral(row.name)})
       on conflict (version) do nothing`,
      { env: { PGOPTIONS: '' } },
    );
  }
  log(`drill: migrations applied (${applied} new, ${slice.length - applied} already in the ledger)`);
}

// الترحيلات بتزرع صفوف بنفسها (زي صف `keepalive` في 0001). الاستعادة المنطقية
// على سكيما مبنية من الترحيلات لازم تبدأ من جداول public فاضية، وإلا الصفوف
// المزروعة تصطدم بصفوف النسخة بنفس المفتاح.
async function emptyPublicTables() {
  const rows = await query(
    TARGET,
    `select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relkind in ('r', 'p') order by 1`,
    { env: { PGOPTIONS: '' } },
  );
  const names = rows.map(([n]) => `public."${n}"`);
  if (!names.length) return;
  await query(TARGET, `truncate table ${names.join(', ')} restart identity cascade`, { env: { PGOPTIONS: '' } });
  // auth كمان: هدف فيه حسابات (إعادة drill) كان بيوقف على تعارض الإيميل بعد ما
  // public اتفضّت.
  await query(TARGET, 'truncate table auth.identities, auth.users cascade', { env: { PGOPTIONS: '' } });
  log(`drill: emptied ${names.length} public table(s) before loading the dump`);
}

async function restoreData(dumpPath, { disableTriggers, useReplica }) {
  // useReplica هو اللي بيحدد المسار، مش الـflag: لو الفحص فشل من غير ما المستخدم
  // يكتب --no-replica، لازم نمشي بالبديل فعلاً — قبل كده كنا بنطبع «بنستخدم
  // البديل» وبنروح نستعيد بـreplica، فبيفشل من أول أمر.
  const env = useReplica ? { PGOPTIONS } : { PGOPTIONS: '' };
  // في المسار الاحتياطي مفيش replica، فمفاتيح auth الخارجية شغالة وترتيب
  // الأرشيف بيكسر (identities قبل users). بنعطّل تريجرز الجداول وقت التحميل
  // وبعدين نرجّعها.
  //
  // التعطيل جوه الـtry: لو `alter table` فشل في نص القايمة، الجداول اللي
  // اتعطّلت قبله بترجع في finally. ولما الإرجاع نفسه يفشل على جدول، بيكمّل
  // الباقي وبيبلّغ — مش بيقف عند أول خطأ ويسيب الباقي معطّل وبيغطي على خطأ
  // التحميل الأصلي.
  const disabled = [];
  let loadError = null;
  try {
    if (!useReplica) {
      for (const t of disableTriggers ?? []) {
        await query(TARGET, `alter table ${t.schema}.${t.table} disable trigger all`, { env: { PGOPTIONS: '' } });
        disabled.push(t);
      }
      log(`drill: disabled triggers on ${disabled.length} table(s) (fallback)`);
    }
    await run(
      'pg_restore',
      [
        '-d', TARGET,
        '--no-owner',
        '--no-privileges',
        `--role=${RESTORE_ROLE}`,
        '--exit-on-error',
        '--data-only',
        '--schema=auth',
        dumpPath,
      ],
      { quiet: true, env },
    );
    log('drill: auth data restored (users + identities)');
    await run(
      'pg_restore',
      [
        '-d', TARGET,
        '--no-owner',
        '--no-privileges',
        `--role=${RESTORE_ROLE}`,
        '--exit-on-error',
        '--data-only',
        '--schema=public',
        dumpPath,
      ],
      { quiet: true, env },
    );
    log('drill: public data restored (schema scope, sequences included)');
  } catch (e) {
    loadError = e;
    throw e;
  } finally {
    const failures = [];
    for (const t of [...disabled].reverse()) {
      try {
        await query(TARGET, `alter table ${t.schema}.${t.table} enable trigger all`, { env: { PGOPTIONS: '' } });
      } catch (e) {
        failures.push(`${t.schema}.${t.table}: ${e.message}`);
      }
    }
    if (disabled.length) {
      log(`drill: re-enabled triggers on ${disabled.length - failures.length}/${disabled.length} table(s)`);
    }
    if (failures.length) {
      log(`drill: FAILED to re-enable triggers on ${failures.length} table(s): ${failures.join('; ')}`);
      // لو التحميل نفسه فشل، الخطأ الأصلي هو اللي بيطلع؛ التعطيل المتبقي
      // بيتسجل في اللوج ومش بيغطي عليه.
      if (!loadError) throw new Error(`triggers left disabled on ${failures.join('; ')}`);
    }
  }
}

async function main() {
  if (!MANIFEST || !DUMP || !TARGET) {
    log('usage: restore-drill.mjs --manifest <file> --dump <plain dump> --target-url <url> [--app-repo dir] [--restore-role postgres] [--expect-diff] [--push-forward]');
    process.exitCode = 2;
    return;
  }
  const manifest = JSON.parse(await readFile(MANIFEST, 'utf8'));
  const started = Date.now();
  log(`drill: restore ${manifest.backup.tag} -> ${redactDbUrl(TARGET)}${NO_REPLICA ? ' (no-replica)' : ''}`);

  const cap = NO_REPLICA ? { ok: false, reason: '--no-replica' } : await capabilityCheck();
  const useReplica = cap.ok;
  if (!useReplica) {
    log('drill: session_replication_role is not permitted; using the named fallback (disable seed triggers)');
  }

  await assertTargetSafe(manifest, path.resolve(DUMP));
  await applyMigrations(manifest);
  await emptyPublicTables();

  // التريجرز بتتقرا بعد الترحيلات: قبلها مفيش جداول أصلاً.
  let disableTriggers = [];
  if (!useReplica) {
    disableTriggers = await listSeedTriggers();
    log(`drill: fallback will disable ${disableTriggers.length} public trigger(s) during the load`);
  }
  await restoreData(path.resolve(DUMP), { disableTriggers, useReplica });

  const result = await compareTarget({ manifest, targetUrl: TARGET });
  printComparison({ manifest, ...result });
  const seconds = Math.round((Date.now() - started) / 1000);
  log(`drill: finished in ${seconds}s`);

  if (EXPECT_DIFF) {
    if (result.diffs.length === 0) throw new Error('expected a diff and found none: the comparison has no teeth');
    log(`drill: negative test passed (${result.diffs.length} diff(s) detected as expected)`);
    process.exitCode = 0;
    return;
  }

  if (result.diffs.length) {
    process.exitCode = 1;
    return;
  }

  if (PUSH_FORWARD) {
    // خطوة منفصلة ومقصودة: بعد صفر فروق بس. في الإنتاج دي `supabase db push`
    // من شجرة main — بتسجل في الـledger وبتوقف لو الترقيم اتغيّر.
    log('drill: zero diffs — forward migrations are a separate, manual step (docs/restore.md)');
  }

  log('drill: ZERO DIFFS — restore proven');
}

main().catch((error) => {
  log(`drill: FAILED ${error?.message ?? error}`);
  process.exitCode = 1;
});

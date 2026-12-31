#!/usr/bin/env node
// الـdrill: استعادة حقيقية لنسخة حقيقية على قاعدة نضيفة، ومقارنة صفر فروق.
//
// المسار (خطة المرحلة ٧، بند 2) — مسار واحد محسوم:
//   1) السكيما من الترحيلات، متوقفة عند رأس النسخة نفسه (مش أعلى رأس على main).
//   2) بيانات auth: users + identities بس.
//   3) بيانات public: نطاق السكيما كامل (بالسيكونسات)، مش فلتر جدول.
//   4) المقارنة **قبل** أي ترحيل لقدام: أي ترحيل بيغيّر قيم بيطلّع فروق على
//      استعادة صحيحة (الملحق، بند 2)، فالترقية خطوة منفصلة وبعد المقارنة.
//
// الملف ده تنسيق فقط: الحارس في `lib/restore-guard.mjs`، والتحميل في
// `lib/restore-load.mjs`، والمقارنة في `compare.mjs`.
//
// نسخة العميل (pg_dump/pg_restore) لازم تكون نفس الـmajor بتاع السيرفر: أرشيف
// pg_dump 17 فيه `SET transaction_timeout`، وسيرفر 16 بيرفضه. في الـworkflow
// بنقرا الـmajor من العميل المثبّت ونشغّل صورة postgres بنفسه، مش رقم ثابت.

import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { log } from './lib/exec.mjs';
import { query } from './lib/pg.mjs';
import { redactDbUrl } from './lib/config.mjs';
import { compareTarget, printComparison } from './compare.mjs';
import { assertTargetSafe } from './lib/restore-guard.mjs';
import { applyMigrations, emptyTables, restoreData, restoreRls, suspendRls } from './lib/restore-load.mjs';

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
// والتحميل بيعدي بتعطيل تريجرز المستخدم وإسقاط المفاتيح الخارجية). على Supabase
// ده المسار الواقعي، ولازم يتجرّب.
const NO_REPLICA = has('--no-replica');
const TARGET_PROJECT_REF = get('--target-project-ref', process.env.TARGET_PROJECT_REF);
// --allow-nonempty بياخد هوية الهدف بالحرف (ref@قاعدة@سيرفر) اللي بتتطبع في
// اللوج: موافقة عامة على «هدف فيه جداول» مش موافقة على هدف بعينه.
const ALLOW_NONEMPTY = get('--allow-nonempty');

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

async function main() {
  if (!MANIFEST || !DUMP || !TARGET) {
    log(
      'usage: restore-drill.mjs --manifest <file> --dump <plain dump> --target-url <url> [--app-repo dir] [--restore-role postgres] [--target-project-ref ref] [--allow-nonempty ref@db@server] [--no-replica] [--expect-diff] [--push-forward]',
    );
    process.exitCode = 2;
    return;
  }
  const manifest = JSON.parse(await readFile(MANIFEST, 'utf8'));
  const started = Date.now();
  log(`drill: restore ${manifest.backup.tag} -> ${redactDbUrl(TARGET)}${NO_REPLICA ? ' (no-replica)' : ''}`);

  const cap = NO_REPLICA ? { ok: false, reason: '--no-replica' } : await capabilityCheck();
  const useReplica = cap.ok;
  if (!useReplica) {
    log('drill: session_replication_role is not permitted; using the named fallback (user triggers off, foreign keys re-added)');
    if (!NO_REPLICA) log(`drill: capability check said: ${cap.reason}`);
  }

  await assertTargetSafe({
    manifest,
    dumpPath: path.resolve(DUMP),
    targetUrl: TARGET,
    targetProjectRef: TARGET_PROJECT_REF,
    allowNonEmpty: ALLOW_NONEMPTY,
  });
  await applyMigrations({ targetUrl: TARGET, appRepo: APP_REPO, manifest });
  await emptyTables({ targetUrl: TARGET });

  // RLS بتتفك قبل التحميل وترجع بعد المقارنة: التحميل بيرفض على الجداول
  // المفروض عليها RLS، والمقارنة بتقرا نفس الجداول فمحتاجة تشوف الصفوف.
  let rls = [];
  if (!useReplica) rls = await suspendRls(TARGET);
  let result;
  let rlsError;
  try {
    await restoreData({ targetUrl: TARGET, dumpPath: path.resolve(DUMP), role: RESTORE_ROLE, useReplica });
    result = await compareTarget({ manifest, targetUrl: TARGET });
  } finally {
    if (rls.length) {
      try {
        await restoreRls(TARGET, rls);
      } catch (e) {
        // فشل إرجاع RLS مايتغطاش: من غيره الهدف بيفضل مفتوح، والمقارنة اللي
        // فوق اتعملت على قاعدة مش في حالتها (مراجعة ميوز). بنفشل التشغيل كله.
        rlsError = e;
      }
    }
  }
  if (rlsError) {
    throw new Error(`could not restore RLS on the target (${rlsError.message}); the drill target is left with RLS off`);
  }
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
    log('drill: zero diffs — forward migrations are a separate, manual step (scripts/backups/docs/restore.md)');
  }

  log('drill: ZERO DIFFS — restore proven');
}

main().catch((error) => {
  log(`drill: FAILED ${error?.message ?? error}`);
  process.exitCode = 1;
});

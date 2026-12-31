// حارس الهدف: الـdrill بيمسح، فلازم نتأكد إننا على الهدف الصح ومعانا النسخة
// الصح قبل أي ترحيل أو truncate. من غير الحارس ده، TARGET_DB_URL غلط على
// الإنتاج = مسح المحل والحسابات.
//
// الملف ده مستقل عن `restore-drill.mjs` عشان الفحص يتقرا ويتختبر لوحده، وعشان
// السكربت يفضل تحت حد الـ300 سطر.

import { readFile } from 'node:fs/promises';
import { log } from './exec.mjs';
import { query } from './pg.mjs';
import { sha256Hex } from './naming.mjs';
import { projectRefFromUrl } from './refs.mjs';

// هوية الهدف اللي بتتطبع في اللوج وبيتطلب مطابقتها بالحرف في --allow-nonempty:
// ref المشروع + اسم القاعدة + عنوان السيرفر.
export function targetIdentity({ targetRef, database, server }) {
  return `${targetRef}@${database}@${server}`;
}

export async function assertTargetSafe({
  manifest,
  dumpPath,
  targetUrl,
  targetProjectRef = null,
  allowNonEmpty = null,
}) {
  const expectedSha = manifest.backup?.sha256_dump;
  if (!expectedSha) throw new Error('manifest has no backup.sha256_dump: the dump cannot be verified');
  const dump = await readFile(dumpPath);
  const sha = sha256Hex(dump);
  if (sha !== expectedSha) {
    throw new Error(
      `dump sha256 ${sha.slice(0, 12)} does not match the manifest (${String(expectedSha).slice(0, 12)})`,
    );
  }

  // هوية المشروع بتتقرا من الاتصال نفسه، مش من القاعدة: عبر الـpooler الدور اللي
  // بيسجل دخول هو دور حقيقي (postgres)، فـcurrent_user مش بيميّز مشروع. المميّز
  // هو الـref في اسم المستخدم (`<role>.<ref>`) أو في الهوست (`db.<ref>.supabase.co`).
  // للهدف اللي مش Supabase (زي قاعدة الـdrill في CI) الـref بيتقال صريح
  // بـ--target-project-ref.
  const sourceRef = manifest.source?.project_ref ?? null;
  if (!sourceRef) {
    throw new Error('manifest has no source project_ref: cannot tell the source project from the target');
  }
  const targetRef = projectRefFromUrl(targetUrl) ?? targetProjectRef;
  if (!targetRef) {
    throw new Error(
      'cannot identify the target project from TARGET_DB_URL (expected <role>.<ref> or db.<ref>.supabase.co); pass --target-project-ref for a non-Supabase target',
    );
  }
  if (targetRef === sourceRef) {
    throw new Error(`target is the backup's own source project (${targetRef}): restore into a new project`);
  }

  const identity = await query(
    targetUrl,
    "select current_database(), coalesce(inet_server_addr()::text, 'local')",
    { env: { PGOPTIONS: '' } },
  );
  const rows = await query(
    targetUrl,
    "select count(*)::int from information_schema.tables where table_schema = 'public'",
    { env: { PGOPTIONS: '' } },
  );
  const tables = Number(rows[0]?.[0] ?? 0);
  // auth كمان: هدف public فاضي وحسابات موجودة بيتمسح برضه (truncate auth.users).
  const authRows = Number(
    (await query(targetUrl, 'select count(*)::int from auth.users', { env: { PGOPTIONS: '' } }))[0]?.[0] ?? 0,
  );
  const identityLabel = targetIdentity({
    targetRef,
    database: identity[0]?.[0],
    server: identity[0]?.[1],
  });

  if (tables > 0 || authRows > 0) {
    if (!allowNonEmpty) {
      throw new Error(
        `target ${identityLabel} already has ${tables} table(s) in public and ${authRows} auth user(s): the drill truncates them. Use a fresh project, or pass --allow-nonempty ${identityLabel} after confirming it`,
      );
    }
    if (allowNonEmpty !== identityLabel) {
      throw new Error(`--allow-nonempty was given for "${allowNonEmpty}" but the target is ${identityLabel}`);
    }
  } else if (allowNonEmpty && allowNonEmpty !== identityLabel) {
    // الفلاج بيتحقق منه حتى على هدف فاضي (المراجعة الموحّدة، ل-4): قبل كده كان
    // بيتقبل بصمت، فالمشغّل كان بياخد انطباعًا إنه وافق على هدف تاني.
    throw new Error(`--allow-nonempty was given for "${allowNonEmpty}" but the target is ${identityLabel}`);
  }

  log(
    `drill: target guard passed (dump sha256 ok, target ${identityLabel}, public tables ${tables}, auth users ${authRows}, source ref ${sourceRef})`,
  );
  return { identityLabel, sourceRef, targetRef, tables, authRows };
}

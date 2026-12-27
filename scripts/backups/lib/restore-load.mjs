// تحميل السكيما والبيانات على الهدف: مسار `session_replication_role=replica`
// (سوبر يوزر) والمسار الاحتياطي اللي بيشتغل على مشروع Supabase حقيقي.
//
// المسار الاحتياطي (المراجعة الموحّدة، ع-1) كان بيعطّل `trigger all` على كل جداول
// public وauth. على مشروع Supabase ده بيفشل على مستويين مستقلين:
//  (أ) جداول auth مملوكة لـ`supabase_auth_admin` والدور مش عضو فيه → أول أمر
//      تعطيل بيفشل بـ`must be owner of table users`.
//  (ب) حتى جداول public اللي الدور بيملكها، `disable trigger all` بيشمل تريجرز
//      المفاتيح الخارجية النظامية (`RI_ConstraintTrigger_*`)، وتعطيلها محتاج
//      سوبر يوزر مش الملكية بس.
// فالبديل بقى: بيانات auth بأمرين منفصلين بترتيب آمن للـFK (users ثم identities)،
// وبيانات public بتحميل مع تعطيل تريجرز المستخدم (مسموح للمالك) وإسقاط المفاتيح
// الخارجية وإعادتها بعد التحميل.

import { log, run } from './exec.mjs';
import { query, quoteIdent, quoteLiteral } from './pg.mjs';
import { migrationFileFor } from './manifest.mjs';
import { migrationFilesAt, showFile } from './git.mjs';

const NO_SETTINGS = { PGOPTIONS: '' };
const REPLICA = { PGOPTIONS: '-c session_replication_role=replica' };

export async function applyMigrations({ targetUrl, appRepo, manifest }) {
  const commit = manifest.app.commit;
  const files = await migrationFilesAt(appRepo, commit);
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
      await query(targetUrl, 'select version from supabase_migrations.schema_migrations', NO_SETTINGS)
    ).map((r) => r[0]),
  );

  log(`drill: applying ${slice.length} migrations from ${commit} (head ${manifest.schema.migration_head})`);
  let applied = 0;
  for (const { row, file } of slice) {
    if (existing.has(row.version)) continue;
    applied += 1;
    const sql = await showFile(appRepo, commit, `supabase/migrations/${file}`);
    // الترحيلة وسطر سجلها في معاملة واحدة (`-1`): قبل كده كانوا أمرين، ولو
    // السجل فشل كانت السكيما اتغيّرت والـledger لأ (المراجعة الموحّدة، ل-10).
    const ledger = `insert into supabase_migrations.schema_migrations (version, name) values (${quoteLiteral(
      row.version,
    )}, ${quoteLiteral(row.name)}) on conflict (version) do nothing;`;
    await run('psql', ['-X', '-q', '-v', 'ON_ERROR_STOP=1', '-1', '-d', targetUrl, '-f', '-'], {
      input: `${sql}\n${ledger}\n`,
      quiet: true,
      env: NO_SETTINGS,
    });
  }
  log(`drill: migrations applied (${applied} new, ${slice.length - applied} already in the ledger)`);
}

// الترحيلات بتزرع صفوف بنفسها (زي صف `keepalive` في 0001). الاستعادة المنطقية
// على سكيما مبنية من الترحيلات لازم تبدأ من جداول public فاضية، وإلا الصفوف
// المزروعة تصطدم بصفوف النسخة بنفس المفتاح.
export async function emptyTables({ targetUrl }) {
  const rows = await query(
    targetUrl,
    `select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relkind in ('r', 'p') order by 1`,
    NO_SETTINGS,
  );
  const names = rows.map(([n]) => `public.${quoteIdent(n)}`);
  if (names.length) {
    await query(targetUrl, `truncate table ${names.join(', ')} restart identity cascade`, NO_SETTINGS);
    log(`drill: emptied ${names.length} public table(s) before loading the dump`);
  }
  // auth: في مشروع Supabase الجداول مملوكة لـ`supabase_auth_admin`، والدور مش
  // مالكها فمش هيقدر يفرّغها. مشروع جديد بيبدأ فاضي، فالحالة الطبيعية مفيش حاجة
  // نعملها؛ ولو فيه صفوف بنفشل برسالة تقول للمشغّل يفرّغها من الداشبورد.
  const auth = await query(
    targetUrl,
    'select (select count(*) from auth.users)::int, (select count(*) from auth.identities)::int',
    NO_SETTINGS,
  );
  const authRows = Number(auth[0]?.[0] ?? 0) + Number(auth[0]?.[1] ?? 0);
  if (!authRows) return;
  try {
    await query(targetUrl, 'truncate table auth.identities, auth.users cascade', NO_SETTINGS);
    log('drill: emptied auth users/identities before loading the dump');
  } catch (e) {
    throw new Error(
      `target has ${authRows} auth row(s) but this role cannot empty them (${e.message}): empty auth.users from the dashboard or with an owning role, then re-run`,
    );
  }
}

async function pgRestore(targetUrl, dumpPath, role, extra, env) {
  await run(
    'pg_restore',
    ['-d', targetUrl, '--no-owner', '--no-privileges', `--role=${role}`, '--exit-on-error', '--data-only', ...extra, dumpPath],
    { quiet: true, env },
  );
}

async function publicForeignKeys(targetUrl) {
  const rows = await query(
    targetUrl,
    `select c.conrelid::regclass::text, c.conname, pg_get_constraintdef(c.oid)
       from pg_constraint c join pg_namespace n on n.oid = c.connamespace
      where c.contype = 'f' and n.nspname = 'public'
      order by 1, 2`,
    NO_SETTINGS,
  );
  return rows.map(([table, name, def]) => ({ table, name, def }));
}

async function dropForeignKeys(targetUrl, fks) {
  for (const fk of fks) {
    await query(targetUrl, `alter table ${fk.table} drop constraint ${quoteIdent(fk.name)}`, NO_SETTINGS);
  }
  if (fks.length) log(`drill: dropped ${fks.length} foreign key(s) before the load`);
}

async function addForeignKeys(targetUrl, fks) {
  const failures = [];
  for (const fk of fks) {
    try {
      await query(
        targetUrl,
        `alter table ${fk.table} add constraint ${quoteIdent(fk.name)} ${fk.def}`,
        NO_SETTINGS,
      );
    } catch (e) {
      failures.push(`${fk.table}.${fk.name}: ${e.message}`);
    }
  }
  if (failures.length) throw new Error(`could not re-add foreign keys: ${failures.join('; ')}`);
  if (fks.length) log(`drill: re-added ${fks.length} foreign key(s) after the load`);
}

async function setUserTriggers(targetUrl, enable) {
  const rows = await query(
    targetUrl,
    `select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relkind in ('r', 'p') order by 1`,
    NO_SETTINGS,
  );
  const done = [];
  const failures = [];
  for (const [name] of rows) {
    try {
      await query(
        targetUrl,
        `alter table public.${quoteIdent(name)} ${enable ? 'enable' : 'disable'} trigger user`,
        NO_SETTINGS,
      );
      done.push(name);
    } catch (e) {
      failures.push(`public.${name}: ${e.message}`);
    }
  }
  if (failures.length) {
    throw new Error(`could not ${enable ? 're-enable' : 'disable'} user triggers: ${failures.join('; ')}`);
  }
  return done;
}

// RLS أثناء التحميل: الأرشيف فيه `SET row_security = off`، وأي جدول عليه RLS
// مفروض بيرفض التحميل بـ`query would be affected by row-level security policy`
// حتى لو الدور هو المالك. على مشروع Supabase الدور الإداري مش سوبر يوزر فمش
// بيتخطاها. الـdrill بيفكّها قبل التحميل ويرجّعها بعد المقارنة (المقارنة نفسها
// بتقرا الجداول، فلو RLS رجعت قبلها الجداول المفروض عليها بتقرا صفر صفوف).
export async function suspendRls(targetUrl) {
  const rows = await query(
    targetUrl,
    `select c.relname, c.relrowsecurity, c.relforcerowsecurity
       from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relkind in ('r', 'p') and (c.relrowsecurity or c.relforcerowsecurity)
      order by 1`,
    NO_SETTINGS,
  );
  const tables = rows.map(([name, enabled, forced]) => ({ name, enabled: enabled === 't', forced: forced === 't' }));
  for (const t of tables) {
    await query(targetUrl, `alter table public.${quoteIdent(t.name)} disable row level security`, NO_SETTINGS);
  }
  if (tables.length) log(`drill: suspended RLS on ${tables.length} public table(s) for the load`);
  return tables;
}

export async function restoreRls(targetUrl, tables) {
  for (const t of tables) {
    await query(targetUrl, `alter table public.${quoteIdent(t.name)} enable row level security`, NO_SETTINGS);
    if (t.forced) {
      await query(targetUrl, `alter table public.${quoteIdent(t.name)} force row level security`, NO_SETTINGS);
    }
  }
  if (tables.length) {
    log(`drill: restored RLS on ${tables.length} public table(s) after the load`);
  }
}

async function restoreWithReplica(targetUrl, dumpPath, role) {
  await pgRestore(targetUrl, dumpPath, role, ['--schema=auth'], REPLICA);
  log('drill: auth data restored (users + identities)');
  await pgRestore(targetUrl, dumpPath, role, ['--schema=public'], REPLICA);
  log('drill: public data restored (schema scope, sequences included)');
}

async function restoreFallback(targetUrl, dumpPath, role) {
  // 1) auth: أمر لكل جدول وبالترتيب. `--table=auth.users` بيطابق صفر عناصر
  // بصمت في pg_restore (اتأكد على 16.16)، فالاسم بيتقال غير مؤهل مع --schema=auth.
  for (const table of ['users', 'identities']) {
    await pgRestore(targetUrl, dumpPath, role, ['--schema=auth', `--table=${table}`], NO_SETTINGS);
  }
  log('drill: auth data restored (users then identities: fallback order)');

  // 2) public: ترتيب الأرشيف مش مضمون يكون أب قبل الابن، وتريجرز المفاتيح
  // الخارجية مش قابلة للتعطيل بغير سوبر يوزر. بنسقط المفاتيح ونرجّعها بعد
  // التحميل، وبنعطّل تريجرز المستخدم بس (المسموح للمالك).
  const fks = await publicForeignKeys(targetUrl);
  await dropForeignKeys(targetUrl, fks);
  let loadError = null;
  let disabled = [];
  try {
    disabled = await setUserTriggers(targetUrl, false);
    log(`drill: disabled user triggers on ${disabled.length} public table(s)`);
    await pgRestore(targetUrl, dumpPath, role, ['--schema=public'], NO_SETTINGS);
    log('drill: public data restored (fallback: user triggers off, foreign keys dropped)');
  } catch (e) {
    loadError = e;
    throw e;
  } finally {
    const cleanup = [];
    try {
      await setUserTriggers(targetUrl, true);
      log(`drill: re-enabled user triggers on ${disabled.length} public table(s)`);
    } catch (e) {
      cleanup.push(e.message);
    }
    try {
      await addForeignKeys(targetUrl, fks);
    } catch (e) {
      cleanup.push(e.message);
    }
    if (cleanup.length && !loadError) throw new Error(cleanup.join('; '));
    if (cleanup.length) log(`drill: cleanup after a failed load also failed: ${cleanup.join('; ')}`);
  }
}

export async function restoreData({ targetUrl, dumpPath, role, useReplica }) {
  if (useReplica) return restoreWithReplica(targetUrl, dumpPath, role);
  return restoreFallback(targetUrl, dumpPath, role);
}

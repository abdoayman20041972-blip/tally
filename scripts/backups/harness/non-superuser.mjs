// محاكاة مشروع Supabase: الدور اللي بيستعيد مش superuser، وجداول auth مملوكة
// لدور تاني (`supabase_auth_admin`). المسار الاحتياطي (`--no-replica`) هو المسار
// الواقعي هناك، والـdrill في CI كان بيشغّله بدور superuser — يعني كان بيثبت
// العكس بالظبط: إن `disable trigger all` شغال.
//
// المراجعة الموحّدة (ع-1) أثبتت بمحاكاة زي دي إن المسار بيفشل على مشروع حقيقي.
// الفحص ده هو اللي بيمنع رجوعه.

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { log, run } from '../lib/exec.mjs';
import { query, quoteLiteral } from '../lib/pg.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));

export const SIM = {
  db: 'tally_supabase_sim',
  owner: 'sim_postgres',
  password: 'sim-postgres-password-0123456789',
  ref: 'sim-supabase-target',
};

function asUser(superUrl, db, user, password) {
  const u = new URL(superUrl);
  u.pathname = `/${db}`;
  if (user) {
    u.username = user;
    u.password = password;
  }
  return u.toString();
}

async function ensureOwnerRole(superUrl) {
  // الدور الإداري زي `postgres` على Supabase: login وcreaterole، ومش superuser.
  await query(
    superUrl,
    `do $$
     begin
       if not exists (select 1 from pg_roles where rolname = ${quoteLiteral(SIM.owner)}) then
         execute 'create role ${SIM.owner} login createrole password ' || quote_literal(${quoteLiteral(SIM.password)});
       else
         execute 'alter role ${SIM.owner} login createrole password ' || quote_literal(${quoteLiteral(SIM.password)});
       end if;
     end $$`,
    { env: { PGOPTIONS: '' } },
  );
  // على Supabase الدور الإداري هو اللي بيعمل backup_role وping_role، فبيبقى
  // عنده ADMIN عليهم. في الـcluster المحلي الأدوار موجودة من تشغيلات سابقة
  // بالسوبر، فبنمنح الـADMIN صريح عشان المحاكاة تبقى زي المشروع الحقيقي.
  for (const role of ['backup_role', 'ping_role']) {
    await query(superUrl, `grant ${role} to ${SIM.owner} with admin option`, { env: { PGOPTIONS: '' } }).catch(
      (e) => log(`harness: could not grant admin on ${role} (${e.message})`),
    );
  }
  // Supabase بيدّي الدور الإداري إدارة `pg_read_all_data`؛ بنمثّلها صريح بدل ما
  // نفترض إنها موجودة. لو مش متاحة، 0080 هيفشل بصوت عالي في الـdrill.
  try {
    await query(superUrl, `grant pg_read_all_data to ${SIM.owner} with admin option`, {
      env: { PGOPTIONS: '' },
    });
  } catch (e) {
    log(`harness: could not grant pg_read_all_data with admin option (${e.message})`);
  }
}

async function bootstrapTarget(superUrl) {
  await query(superUrl, `drop database if exists ${SIM.db} with (force)`);
  await query(superUrl, `create database ${SIM.db}`);
  const superTarget = asUser(superUrl, SIM.db);
  // الشكل اللي Supabase بيبدأ بيه المشروع: الأدوار والسكيما والدوال. بيتعمل
  // بالسوبر لأن ده اللي المنصة بتعمله قبل أي ترحيل.
  await run(
    'psql',
    ['-X', '-q', '-v', 'ON_ERROR_STOP=1', '-d', superTarget, '-f', path.join(HERE, 'bootstrap.sql')],
    { quiet: true, env: { PGOPTIONS: '' } },
  );
  // وبعدها الملكية زي Supabase: auth لـsupabase_auth_admin، والباقي للدور الإداري.
  await query(
    superTarget,
    `alter database ${SIM.db} owner to ${SIM.owner};
     alter schema public owner to ${SIM.owner};
     alter schema auth owner to supabase_auth_admin;
     alter table auth.users owner to supabase_auth_admin;
     alter table auth.identities owner to supabase_auth_admin;
     alter table supabase_migrations.schema_migrations owner to ${SIM.owner};
     grant usage on schema auth to ${SIM.owner};
     grant select, insert, update, delete, references, trigger on auth.users, auth.identities to ${SIM.owner};
     grant usage, create on schema supabase_migrations to ${SIM.owner};
     grant execute on all functions in schema auth to ${SIM.owner}`,
    { env: { PGOPTIONS: '' } },
  );
  log(
    `harness: supabase-shaped target ${SIM.db} ready (auth owned by supabase_auth_admin, restore role ${SIM.owner})`,
  );
  return asUser(superUrl, SIM.db, SIM.owner, SIM.password);
}

// الـdrill كامل على الشكل ده: لازم يعدي بصفر فروق من غير أي superuser.
export async function runAsSupabaseProject({ superUrl, manifestPath, dumpPath, appRepo }) {
  await ensureOwnerRole(superUrl);
  const target = await bootstrapTarget(superUrl);
  const res = await run(
    'node',
    [
      path.join(HERE, '..', 'restore-drill.mjs'),
      '--manifest',
      manifestPath,
      '--dump',
      dumpPath,
      '--target-url',
      target,
      '--target-project-ref',
      SIM.ref,
      '--restore-role',
      SIM.owner,
      '--app-repo',
      appRepo,
      '--no-replica',
    ],
    { allowFailure: true, quiet: true },
  );
  const output = `${res.stdout}\n${res.stderr}`;
  if (res.code !== 0) {
    throw new Error(
      `no-replica restore failed as a non-superuser (the real Supabase shape):\n${output.slice(-2500)}`,
    );
  }
  if (!output.includes('ZERO DIFFS')) {
    throw new Error(`no-replica restore did not report zero diffs:\n${output.slice(-2500)}`);
  }
  log('harness: no-replica restore passed as a non-superuser with auth owned by supabase_auth_admin');
  return target;
}

-- 7أ — النسخ الاحتياطي والنبض (خطة المرحلة ٧، بند ١ وبند ٣ و٥).
--
-- اللي بيتقاس هنا هو السيرفر، مش السكربتات: الأدوار موجودة بخصائصها، ومفيش
-- كتابة مباشرة على أي جدول من أي دور نسخ، ودالة الكتابة بترفض المدخل الغلط،
-- والمالك بيقرا والكاشير لأ و`anon` مرفوض، والتوكن بيقارن بالهاش.
--
-- سكربتات النسخ والاستعادة نفسها بتتقاس في CI هنا (job `drill` في
-- `.github/workflows/backup.yml`): فيكستشرز التقليم + drill استعادة كامل على
-- قاعدة مؤقتة بترحيلات التطبيق الحقيقية.

begin;
set search_path = public, extensions;
select plan(32);

-- ---------- 1-2: الأدوار ----------

select ok(
  (select rolcanlogin and rolinherit and rolbypassrls
   from pg_roles where rolname = 'backup_role'),
  'backup_role exists: login, inherit, bypassrls'
);

select ok(
  (select rolcanlogin and rolinherit and not rolbypassrls
   from pg_roles where rolname = 'ping_role'),
  'ping_role exists: login, inherit, no bypassrls'
);

-- ---------- 3: مفيش كتابة مباشرة لأي دور نسخ ----------

select is(
  (select coalesce(string_agg(distinct grantee || ':' || table_name || ':' || privilege_type, ', '
                             order by grantee || ':' || table_name || ':' || privilege_type), '')
   from information_schema.table_privileges
   where table_schema = 'public'
     and grantee in ('backup_role', 'ping_role')
     and privilege_type in ('INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER')),
  '',
  'backup_role and ping_role hold no write privilege on any public table'
);

-- ---------- 4-7: مصفوفة الدوال ----------

select ok(
  has_function_privilege('backup_role', 'public.record_backup_run(text,text,text)', 'execute')
  and not has_function_privilege('backup_role', 'public.record_service_ping(text,text,boolean,text)', 'execute')
  and not has_function_privilege('backup_role', 'public.last_service_ping(text)', 'execute'),
  'backup_role executes record_backup_run only'
);

select ok(
  has_function_privilege('ping_role', 'public.record_service_ping(text,text,boolean,text)', 'execute')
  and has_function_privilege('ping_role', 'public.last_service_ping(text)', 'execute')
  and not has_function_privilege('ping_role', 'public.record_backup_run(text,text,text)', 'execute'),
  'ping_role executes the two ping functions only'
);

select ok(
  not has_function_privilege('anon', 'public.record_backup_run(text,text,text)', 'execute')
  and not has_function_privilege('anon', 'public.record_service_ping(text,text,boolean,text)', 'execute')
  and not has_function_privilege('authenticated', 'public.record_backup_run(text,text,text)', 'execute')
  and not has_function_privilege('authenticated', 'public.record_service_ping(text,text,boolean,text)', 'execute'),
  'client roles cannot execute either writer'
);

select is(
  (select coalesce(string_agg(grantee || ':' || table_name || ':' || privilege_type, ', '
                             order by grantee || ':' || table_name || ':' || privilege_type), '')
   from information_schema.table_privileges
   where table_schema = 'public' and grantee = 'ping_role'),
  '',
  'ping_role reads no table'
);

-- ---------- 8-10: الصلاحيات والسياسات على جداول 7أ ----------

select is(
  (select array_agg((table_name || ':' || privilege_type)::text order by table_name, privilege_type)
   from information_schema.table_privileges
   where table_schema = 'public' and grantee = 'authenticated'
     and table_name in ('backup_runs', 'service_pings', 'private_tokens')),
  array['backup_runs:SELECT', 'service_pings:SELECT']::text[],
  'authenticated: SELECT on backup_runs and service_pings, nothing on private_tokens'
);

select is(
  (select count(*)::int from pg_policies
   where schemaname = 'public' and tablename = 'private_tokens'),
  0,
  'private_tokens has no policy at all'
);

select is(
  (select array_agg((tablename || '.' || policyname || ':' || cmd || ':' || array_to_string(roles, ','))::text
                    order by tablename, policyname)
   from pg_policies
   where schemaname = 'public' and tablename in ('backup_runs', 'service_pings')),
  array[
    'backup_runs.backup_runs_select_owner:SELECT:authenticated',
    'service_pings.service_pings_select_owner:SELECT:authenticated'
  ]::text[],
  'one SELECT policy per table, to authenticated'
);

-- ---------- 11-14: دالة الكتابة بترفض المدخل الغلط ----------

select throws_ok(
  $$select public.record_backup_run('ok', 'tally-20261225T020000Z-abc1234-0123456789ab', null)$$,
  '22023'::char(5),
  null::text,
  'record_backup_run rejects a status other than success/failed'
);

select throws_ok(
  $$select public.record_backup_run('success', 'backup-2026-12-25', null)$$,
  '22023'::char(5),
  null::text,
  'record_backup_run rejects a release tag outside the name pattern'
);

select throws_ok(
  $$select public.record_backup_run('success', 'tally-20261225T020000Z-abc1234-0123456789ab', 'boom')$$,
  '22023'::char(5),
  null::text,
  'record_backup_run rejects an error on a successful run'
);

select lives_ok(
  $$select public.record_backup_run('success', 'tally-20261225T020000Z-abc1234-0123456789ab', null)$$,
  'record_backup_run accepts a well-formed success row'
);

-- ---------- 15-17: القراءة: المالك، الكاشير، anon ----------

insert into public.shops (id, name) values
  ('c1111111-1111-4111-8111-111111111111', 'shop-c');

insert into auth.users (id, email) values
  ('c0000000-0000-4000-8000-000000000001', 'owner-c@test.local'),
  ('c0000000-0000-4000-8000-000000000002', 'cashier-c@test.local');

insert into public.shop_members (id, user_id, shop_id, display_name, role, active) values
  ('c2000000-0000-4000-8000-000000000001', 'c0000000-0000-4000-8000-000000000001',
   'c1111111-1111-4111-8111-111111111111', 'مالك ج', 'owner', true),
  ('c2000000-0000-4000-8000-000000000002', 'c0000000-0000-4000-8000-000000000002',
   'c1111111-1111-4111-8111-111111111111', 'كاشير ج', 'cashier', true);

set local role authenticated;
set local request.jwt.claims = '{"sub":"c0000000-0000-4000-8000-000000000001"}';

select is(
  (select count(*)::int from public.backup_runs),
  1,
  'owner reads the backup run row'
);

select is(
  public.is_any_shop_owner(),
  true,
  'is_any_shop_owner() is true for an owner'
);

set local request.jwt.claims = '{"sub":"c0000000-0000-4000-8000-000000000002"}';

select is(
  (select count(*)::int from public.backup_runs),
  0,
  'cashier reads zero backup runs'
);

select is(
  public.is_any_shop_owner(),
  false,
  'is_any_shop_owner() is false for a cashier'
);

set local role anon;

select throws_ok(
  $$select count(*) from public.backup_runs$$,
  '42501'::char(5),
  null::text,
  'anon cannot read backup_runs'
);

-- ---------- 18-23: النبض والتوكن ----------

reset role;

insert into public.private_tokens (name, token_hash)
values ('supabase', encode(sha256(convert_to('ping-token-supabase', 'UTF8')), 'hex')),
       ('powersync', encode(sha256(convert_to('ping-token-powersync', 'UTF8')), 'hex'));

select throws_ok(
  $$select public.record_service_ping('supabase', 'wrong-token')$$,
  '42501'::char(5),
  null::text,
  'record_service_ping rejects a wrong token'
);

select throws_ok(
  $$select public.record_service_ping('nope', 'ping-token-supabase')$$,
  '22023'::char(5),
  null::text,
  'record_service_ping rejects an unknown source'
);

select lives_ok(
  $$select public.record_service_ping('supabase', 'ping-token-supabase')$$,
  'record_service_ping accepts the right token'
);

select is(
  (select count(*)::int from public.service_pings where source = 'supabase' and ok),
  1,
  'one successful supabase ping row was written'
);

select ok(
  public.last_service_ping('supabase') is not null,
  'last_service_ping returns the ping time'
);

select is(
  public.last_service_ping('powersync'),
  null::timestamptz,
  'last_service_ping returns null for a source that never pinged'
);

select lives_ok(
  $$select public.record_service_ping('powersync', 'ping-token-powersync', false, 'timeout')$$,
  'a failed ping is recorded as a row, not dropped'
);

select is(
  public.last_service_ping('powersync'),
  null::timestamptz,
  'a failed ping does not count as the last good ping'
);

-- ---------- 28-29: المالك المُزال (0015: الإزالة في removed_at) ----------

-- مالك تاني في نفس المحل: التريجر بيرفض إزالة آخر مالك، وإحنا عايزين نختبر
-- المالك المُزال مش التريجر.
insert into auth.users (id, email) values
  ('c0000000-0000-4000-8000-000000000003', 'owner-c2@test.local');

insert into public.shop_members (id, user_id, shop_id, display_name, role, active) values
  ('c2000000-0000-4000-8000-000000000003', 'c0000000-0000-4000-8000-000000000003',
   'c1111111-1111-4111-8111-111111111111', 'مالك ج ٢', 'owner', true);

update public.shop_members
   set removed_at = now()
 where id = 'c2000000-0000-4000-8000-000000000001';

set local role authenticated;
set local request.jwt.claims = '{"sub":"c0000000-0000-4000-8000-000000000001"}';

select is(
  public.is_any_shop_owner(),
  false,
  'a removed owner is not an owner (removed_at honoured)'
);

select is(
  (select count(*)::int from public.backup_runs),
  0,
  'a removed owner reads zero backup runs'
);

-- ---------- 30-33: الأدوار نفسها بتشتغل بصلاحياتها الحقيقية ----------

reset role;

-- جلسة الاختبار مش superuser، فمش ممكن `set role` على أدوار مش عضو فيها.
-- اللي بيتقاس هنا هو المنح نفسها بدوال has_*_privilege (نفس اللي بيحكم على
-- الاستعلام وقت التشغيل)، + USAGE صريح على السكيما.
select ok(
  has_table_privilege('backup_role', 'public.backup_runs', 'SELECT')
  and not has_table_privilege('backup_role', 'public.backup_runs', 'INSERT')
  and not has_table_privilege('backup_role', 'public.backup_runs', 'UPDATE'),
  'backup_role: SELECT only on backup_runs, no write'
);

select ok(
  has_schema_privilege('backup_role', 'public', 'USAGE')
  and has_schema_privilege('ping_role', 'public', 'USAGE'),
  'both roles hold explicit USAGE on schema public'
);

select ok(
  has_function_privilege('ping_role', 'public.record_service_ping(text,text,boolean,text)', 'EXECUTE')
  and not has_table_privilege('ping_role', 'public.service_pings', 'SELECT'),
  'ping_role executes the writer and reads no table'
);

select * from finish();
rollback;

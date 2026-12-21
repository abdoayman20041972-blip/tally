-- Permission gate tests (plan 7.3). Run with: supabase test db
-- These assert the database state, not the app: anon can read and write
-- nothing, signed-in users can only touch poc_notes and their own
-- client_errors row, and nobody can delete.

begin;
select plan(15);

-- 1. RLS is on for every table in public.
select ok(
  not exists (
    select 1 from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind = 'r' and c.relrowsecurity = false
  ),
  'RLS enabled on every public table'
);

-- 2. RLS is forced too, so the table owner cannot bypass it by accident.
select ok(
  not exists (
    select 1 from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind = 'r' and c.relforcerowsecurity = false
  ),
  'RLS forced on every public table'
);

-- 3. All 25 plan tables plus the PoC table exist.
select is(
  (select count(*)::int from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relkind = 'r'),
  26,
  '26 tables in public (25 plan tables + poc_notes)'
);

-- 4. anon holds no table privilege at all.
select ok(
  not exists (
    select 1 from information_schema.table_privileges
    where table_schema = 'public' and grantee = 'anon'
  ),
  'anon has no table privileges'
);

-- 5. authenticated holds exactly the four grants the design allows.
select is(
  (select count(*)::int from information_schema.table_privileges
   where table_schema = 'public' and grantee = 'authenticated'),
  4,
  'authenticated has exactly 4 grants (poc_notes select/insert/update, client_errors insert)'
);

-- 5b. جدول عمليات ما لوش grant مباشر للعميل: الصلاحيات بتتفتح جدول جدول مع المرحلة.
select ok(
  not has_table_privilege('authenticated', 'public.sales', 'select')
  and not has_table_privilege('authenticated', 'public.customers', 'select'),
  'operational tables grant nothing to authenticated yet'
);

-- 6. Nobody can delete: the plan corrects by reversal and deactivation.
select ok(
  not exists (
    select 1 from information_schema.table_privileges
    where table_schema = 'public'
      and grantee in ('anon', 'authenticated')
      and privilege_type = 'DELETE'
  ),
  'no DELETE grant for anon or authenticated'
);

-- 7. Operational tables are write-blocked for the client roles.
select ok(
  not exists (
    select 1 from information_schema.table_privileges
    where table_schema = 'public'
      and grantee in ('anon', 'authenticated')
      and privilege_type in ('INSERT', 'UPDATE')
      and table_name not in ('poc_notes', 'client_errors')
  ),
  'no client INSERT/UPDATE outside poc_notes and client_errors'
);

-- 8. The anon key cannot read the PoC table.
set local role anon;
select throws_ok('select 1 from public.poc_notes limit 1'::text, '42501'::char(5), null::text, 'anon cannot read poc_notes'::text);
reset role;

-- 9. The anon key cannot read operational data either.
set local role anon;
select throws_ok('select 1 from public.sales limit 1'::text, '42501'::char(5), null::text, 'anon cannot read sales'::text);
reset role;

-- 10. The keepalive RPC stays callable by anon and only touches its own row.
select ok(
  has_function_privilege('anon', 'public.keepalive_ping()', 'execute'),
  'anon can execute keepalive_ping()'
);
select is(
  (select count(*)::int from public.keepalive),
  1,
  'keepalive holds exactly one row'
);

-- 11. Only the four intended policies exist (deny-by-default elsewhere).
select is(
  (select count(*)::int from pg_policies where schemaname = 'public'),
  4,
  '4 policies in public: 3 on poc_notes, 1 on client_errors'
);

-- 12. A signed-in member only sees its own shop's PoC rows (app_metadata claim).
insert into public.poc_notes (id, shop_id, body)
values ('poc-test-a', 'shop-a', 'a'), ('poc-test-b', 'shop-b', 'b');
set local role authenticated;
set local request.jwt.claims =
  '{"sub":"00000000-0000-0000-0000-0000000000a1","app_metadata":{"shop_id":"shop-a"}}';
select is(
  (select count(*)::int from public.poc_notes where id like 'poc-test-%'),
  1,
  'member sees only its own shop rows'
);

-- 13. Writing a row for another shop is rejected by the insert policy.
select throws_ok(
  $$ insert into public.poc_notes (id, shop_id, body) values ('poc-test-c', 'shop-b', 'c') $$::text,
  '42501'::char(5),
  null::text,
  'insert with a foreign shop_id is rejected'::text
);
reset role;

select * from finish();
rollback;

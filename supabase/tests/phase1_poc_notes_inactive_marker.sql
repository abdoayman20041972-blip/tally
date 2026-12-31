-- المرحلة 1 (بند 20 — قرار عبده، 23 ديسمبر): الكتابة من عضو موقوف أو مشال
-- بتتحفظ بعلامة، والعلامة بتتحسب على السيرفر وما تتزوّرش.
--
-- الحالات الستة اللي لازم تتحقق مع بعض (0026):
--   نشط → علامة false، موقوف → true، مشال → true، الكلاينت ما يقدرش يبعت العمود،
--   واللي مالهوش صف عضوية لسه مرفوض.
begin;
-- pgTAP متثبّت في extensions (شوف supabase/seed.sql).
set search_path = public, extensions;
select plan(10);

insert into public.shops (id, name) values
  ('99999999-9999-4999-8999-999999999998', 'shop-poc-marker');
insert into auth.users (id, email) values
  ('dddddddd-5555-4000-8000-000000000001', 'marker-active@test.local'),
  ('dddddddd-5555-4000-8000-000000000002', 'marker-disabled@test.local'),
  ('dddddddd-5555-4000-8000-000000000003', 'marker-removed@test.local'),
  ('dddddddd-5555-4000-8000-000000000004', 'marker-outsider@test.local');
insert into public.shop_members (id, user_id, shop_id, display_name, role, active, removed_at) values
  ('eeeeeeee-5555-4000-8000-000000000001', 'dddddddd-5555-4000-8000-000000000001',
   '99999999-9999-4999-8999-999999999998', 'نشط', 'cashier', true, null),
  ('eeeeeeee-5555-4000-8000-000000000002', 'dddddddd-5555-4000-8000-000000000002',
   '99999999-9999-4999-8999-999999999998', 'موقوف', 'cashier', false, null),
  ('eeeeeeee-5555-4000-8000-000000000003', 'dddddddd-5555-4000-8000-000000000003',
   '99999999-9999-4999-8999-999999999998', 'مشال', 'cashier', true, now());
-- الحساب الرابع (marker-outsider) مالوش صف عضوية خالص.

-- 1. العضو النشط: الكتابة مسموحة، والعلامة false.
set local role authenticated;
set local request.jwt.claims =
  '{"sub":"dddddddd-5555-4000-8000-000000000001","app_metadata":{"shop_id":"99999999-9999-4999-8999-999999999998"}}';
select lives_ok(
  $$ insert into public.poc_notes (id, shop_id, body)
     values ('marker-1', '99999999-9999-4999-8999-999999999998', 'من عضو نشط') $$::text,
  'active member writes poc_notes'
);
reset role;
select is(
  (select written_while_inactive from public.poc_notes where id = 'marker-1'),
  false,
  'active member row carries written_while_inactive = false'
);

-- 2. العضو الموقوف: الكتابة مسموحة (مش 42501 زي 0018)، والصف بيتحفظ.
set local role authenticated;
set local request.jwt.claims =
  '{"sub":"dddddddd-5555-4000-8000-000000000002","app_metadata":{"shop_id":"99999999-9999-4999-8999-999999999998"}}';
select lives_ok(
  $$ insert into public.poc_notes (id, shop_id, body)
     values ('marker-2', '99999999-9999-4999-8999-999999999998', 'من عضو موقوف') $$::text,
  'disabled member writes poc_notes instead of being rejected'
);
reset role;

-- 3. وعلامته true.
select is(
  (select written_while_inactive from public.poc_notes where id = 'marker-2'),
  true,
  'disabled member row carries written_while_inactive = true'
);

-- 4. المشال (صفه active لسه true، removed_at مالي — حالة التوكن القديم): مسموح، وعلامته true.
set local role authenticated;
set local request.jwt.claims =
  '{"sub":"dddddddd-5555-4000-8000-000000000003","app_metadata":{"shop_id":"99999999-9999-4999-8999-999999999998"}}';
select lives_ok(
  $$ insert into public.poc_notes (id, shop_id, body)
     values ('marker-3', '99999999-9999-4999-8999-999999999998', 'من عضو مشال') $$::text,
  'removed member writes poc_notes instead of being rejected'
);
reset role;
select is(
  (select written_while_inactive from public.poc_notes where id = 'marker-3'),
  true,
  'removed member row carries written_while_inactive = true'
);

-- 5. الكلاينت ما يقدرش يبعت العمود — لا ينفّي العلامة ولا يزوّرها.
set local role authenticated;
set local request.jwt.claims =
  '{"sub":"dddddddd-5555-4000-8000-000000000002","app_metadata":{"shop_id":"99999999-9999-4999-8999-999999999998"}}';
select throws_ok(
  $$ insert into public.poc_notes (id, shop_id, body, written_while_inactive)
     values ('marker-4', '99999999-9999-4999-8999-999999999998', 'محاولة تزوير', false) $$::text,
  '42501'::char(5),
  null::text,
  'client cannot send written_while_inactive to clear the marker'::text
);
reset role;

set local role authenticated;
set local request.jwt.claims =
  '{"sub":"dddddddd-5555-4000-8000-000000000001","app_metadata":{"shop_id":"99999999-9999-4999-8999-999999999998"}}';
select throws_ok(
  $$ insert into public.poc_notes (id, shop_id, body, written_while_inactive)
     values ('marker-5', '99999999-9999-4999-8999-999999999998', 'محاولة تزوير', true) $$::text,
  '42501'::char(5),
  null::text,
  'client cannot send written_while_inactive to fake the marker'::text
);
reset role;

-- 6. اللي مالهوش صف عضوية في المحل لسه مرفوض.
set local role authenticated;
set local request.jwt.claims =
  '{"sub":"dddddddd-5555-4000-8000-000000000004","app_metadata":{"shop_id":"99999999-9999-4999-8999-999999999998"}}';
select throws_ok(
  $$ insert into public.poc_notes (id, shop_id, body)
     values ('marker-6', '99999999-9999-4999-8999-999999999998', 'من غير عضوية') $$::text,
  '42501'::char(5),
  null::text,
  'user without a membership row still cannot write poc_notes'::text
);
reset role;

-- 7. الصفوف المرفوضة ما اتسجلتش: 3 صفوف بس، وكلهم بعلامتهم الصح.
select is(
  (select count(*)::int from public.poc_notes where id like 'marker-%'),
  3,
  'rejected writes left no rows behind'
);

select * from finish();
rollback;

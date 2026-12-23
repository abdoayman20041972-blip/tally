-- المرحلة 1 (بند 8): poc_notes بعضوية فعلية، مش بالـclaim لوحده.
-- القراءة لسه للعضوية النشطة بس (0018)، والكتابة بقت لكل عضو ليه صف في المحل
-- مع علامة على الكتابة (0026).
begin;
-- pgTAP متثبّت في extensions (شوف supabase/seed.sql).
set search_path = public, extensions;
select plan(5);

insert into public.shops (id, name) values
  ('99999999-9999-4999-8999-999999999999', 'shop-poc-membership');
insert into auth.users (id, email) values
  ('dddddddd-4444-4000-8000-000000000001', 'active-poc@test.local'),
  ('dddddddd-4444-4000-8000-000000000002', 'disabled-poc@test.local'),
  ('dddddddd-4444-4000-8000-000000000003', 'removed-poc@test.local');
insert into public.shop_members (id, user_id, shop_id, display_name, role, active, removed_at) values
  ('eeeeeeee-4444-4000-8000-000000000001', 'dddddddd-4444-4000-8000-000000000001',
   '99999999-9999-4999-8999-999999999999', 'نشط', 'cashier', true, null),
  ('eeeeeeee-4444-4000-8000-000000000002', 'dddddddd-4444-4000-8000-000000000002',
   '99999999-9999-4999-8999-999999999999', 'موقوف', 'cashier', false, null),
  ('eeeeeeee-4444-4000-8000-000000000003', 'dddddddd-4444-4000-8000-000000000003',
   '99999999-9999-4999-8999-999999999999', 'مشال', 'cashier', true, now());

insert into public.poc_notes (id, shop_id, body) values
  ('poc-member-1', '99999999-9999-4999-8999-999999999999', 'a');

-- 1. العضو النشط بيقرا (الضابط الموجب).
set local role authenticated;
set local request.jwt.claims =
  '{"sub":"dddddddd-4444-4000-8000-000000000001","app_metadata":{"shop_id":"99999999-9999-4999-8999-999999999999"}}';
select is(
  (select count(*)::int from public.poc_notes where id = 'poc-member-1'),
  1,
  'active member reads its shop poc_notes'
);

-- 2. والكتابة مسموحة له.
select lives_ok(
  $$ insert into public.poc_notes (id, shop_id, body)
     values ('poc-member-2', '99999999-9999-4999-8999-999999999999', 'b') $$::text,
  'active member can write poc_notes'
);
reset role;

-- 3. الموقوف: التوكن فيه shop_id صحيح، بس مفيش قراءة.
set local role authenticated;
set local request.jwt.claims =
  '{"sub":"dddddddd-4444-4000-8000-000000000002","app_metadata":{"shop_id":"99999999-9999-4999-8999-999999999999"}}';
select is(
  (select count(*)::int from public.poc_notes where id like 'poc-member-%'),
  0,
  'disabled member with a valid claim reads nothing'
);

-- 4. والكتابة مسموحة له بعد 0026: الكتابة ما تضيعش، وبتتحفظ بعلامة إنها اتكتبت
--    والحساب مش نشط (التأكيدات الكاملة في phase1_poc_notes_inactive_marker.sql).
select lives_ok(
  $$ insert into public.poc_notes (id, shop_id, body)
     values ('poc-member-3', '99999999-9999-4999-8999-999999999999', 'c') $$::text,
  'disabled member can still write poc_notes (0026)'
);
reset role;

-- 5. المشال اللي active لسه true (توكن قديم): مفيش قراءة.
set local role authenticated;
set local request.jwt.claims =
  '{"sub":"dddddddd-4444-4000-8000-000000000003","app_metadata":{"shop_id":"99999999-9999-4999-8999-999999999999"}}';
select is(
  (select count(*)::int from public.poc_notes where id like 'poc-member-%'),
  0,
  'removed member with an old claim reads nothing'
);
reset role;

select * from finish();
rollback;

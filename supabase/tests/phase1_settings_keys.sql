-- المرحلة 1 (إصلاح مراجعة): الكاشير بيقرا الإعدادات الأساسية بس، والمالك كل حاجة.
begin;
set search_path = public, extensions;
select plan(3);

insert into public.shops (id, name) values
  ('66666666-6666-4666-8666-666666666666', 'shop-settings');

insert into auth.users (id, email) values
  ('dddddddd-6666-4000-8000-000000000001', 'owner-s@test.local'),
  ('dddddddd-6666-4000-8000-000000000002', 'cashier-s@test.local');

insert into public.shop_members (id, user_id, shop_id, display_name, role) values
  ('eeeeeeee-6666-4000-8000-000000000001', 'dddddddd-6666-4000-8000-000000000001',
   '66666666-6666-4666-8666-666666666666', 'مالك', 'owner'),
  ('eeeeeeee-6666-4000-8000-000000000002', 'dddddddd-6666-4000-8000-000000000002',
   '66666666-6666-4666-8666-666666666666', 'كاشير', 'cashier');

insert into public.settings (id, shop_id, key, value) values
  ('77777777-6666-4000-8000-000000000001', '66666666-6666-4666-8666-666666666666',
   'shop_name', '{"v":"محل"}'::jsonb),
  ('77777777-6666-4000-8000-000000000002', '66666666-6666-4666-8666-666666666666',
   'owner_private_note', '{"v":"سري"}'::jsonb);

-- 1. الكاشير بيشوف المفتاح الأساسي بس.
set local role authenticated;
set local request.jwt.claims = '{"sub":"dddddddd-6666-4000-8000-000000000002"}';
select is(
  (select count(*)::int from public.settings),
  1,
  'الكاشير بيشوف الإعداد الأساسي بس'
);

select is(
  (select count(*)::int from public.settings where key = 'owner_private_note'),
  0,
  'مفتاح المالك مش ظاهر للكاشير'
);

-- 2. المالك بيشوف كل المفاتيح.
set local request.jwt.claims = '{"sub":"dddddddd-6666-4000-8000-000000000001"}';
select is(
  (select count(*)::int from public.settings),
  2,
  'المالك بيشوف كل مفاتيح محله'
);

select * from finish();
rollback;

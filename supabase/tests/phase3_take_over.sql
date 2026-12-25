-- المرحلة 3: الاستلام كعملية حقيقية (مش UPDATE مباشر)، وعملية المنشئ اللي
-- كانت معلّقة قبل الاستلام.
--
-- القاعدة (خطة سطر 19، DECISIONS.md): الاستلام بينقل owner_device_code وبيسجّل
-- taken_over_by من غير تغيير created_by، والمنشئ بيفضل مالك — فعملية ليه
-- معلّقة قبل الاستلام موافقة المالك عليها بتنفّذها.
begin;
set search_path = public, extensions;
select plan(7);

insert into public.shops (id, name) values
  ('a7777777-7777-4777-8777-777777777777', 'shop-take');

insert into auth.users (id, email) values
  ('b7777777-0000-4000-8000-000000000041', 'take-owner@test.local'),
  ('b7777777-0000-4000-8000-000000000042', 'take-creator@test.local'),
  ('b7777777-0000-4000-8000-000000000043', 'take-taker@test.local');

insert into public.shop_members (id, user_id, shop_id, display_name, role) values
  ('c7777777-0000-4000-8000-000000000041', 'b7777777-0000-4000-8000-000000000041',
   'a7777777-7777-4777-8777-777777777777', 'مالك', 'owner'),
  ('c7777777-0000-4000-8000-000000000042', 'b7777777-0000-4000-8000-000000000042',
   'a7777777-7777-4777-8777-777777777777', 'منشئ', 'cashier'),
  ('c7777777-0000-4000-8000-000000000043', 'b7777777-0000-4000-8000-000000000043',
   'a7777777-7777-4777-8777-777777777777', 'مستلِم', 'cashier');

insert into public.devices (id, shop_id, code, name) values
  ('d7777777-0000-4000-8000-000000000001', 'a7777777-7777-4777-8777-777777777777', 'A1', 'جهاز المنشئ'),
  ('d7777777-0000-4000-8000-000000000002', 'a7777777-7777-4777-8777-777777777777', 'B1', 'جهاز المستلِم');

insert into public.products (id, shop_id, name, unit, price, sort) values
  ('e7777777-0000-4000-8000-000000000001', 'a7777777-7777-4777-8777-777777777777',
   'لحمة', 'kg', 10000, 1);

-- تعديل السعر مقفول للكاشير، فإضافته بسعر مختلف تدخل مراجعة.
update public.cashier_permissions set allowed = false
where shop_id = 'a7777777-7777-4777-8777-777777777777' and action = 'edit_line_price';

insert into public.sales (id, shop_id, receipt_no, day_seq, opened_date, status,
                          owner_device_code, created_by, rev)
values ('a8888888-0000-4000-8000-000000000001', 'a7777777-7777-4777-8777-777777777777',
        'A1-261225-0001', 1, current_date, 'open', 'A1',
        'b7777777-0000-4000-8000-000000000042', 1);

-- 1. عملية المنشئ بسعر مختلف → مراجعة (معلّقة قبل الاستلام).
set local role authenticated;
set local request.jwt.claims = '{"sub":"b7777777-0000-4000-8000-000000000042"}';
select is(
  (public.apply_operation(jsonb_build_object(
    'kind', 'add_sale_line',
    'op_id', 'a9999999-0000-4000-8000-000000000001',
    'sale_id', 'a8888888-0000-4000-8000-000000000001',
    'line_id', 'a9999999-0000-4000-8000-000000000002',
    'device_code', 'A1',
    'base_rev', 1,
    'product_id', 'e7777777-0000-4000-8000-000000000001',
    'qty', 1000,
    'unit', 'kg',
    'price', 9000,
    'original_price', 10000
  )))->>'status',
  'review',
  'إضافة المنشئ بسعر مختلف → مراجعة معلّقة'
);

-- 2. المستلِم بيطلب الاستلام من جهازه → مراجعة (الاستلام للمالك).
set local request.jwt.claims = '{"sub":"b7777777-0000-4000-8000-000000000043"}';
select is(
  (public.apply_operation(jsonb_build_object(
    'kind', 'take_over_open_sale',
    'op_id', 'a9999999-0000-4000-8000-000000000003',
    'sale_id', 'a8888888-0000-4000-8000-000000000001',
    'device_code', 'B1',
    'base_rev', 1
  )))->>'status',
  'review',
  'طلب الاستلام من كاشير → مراجعة'
);

-- 3. المالك بيوافق على الاستلام → بيتنفّذ.
set local request.jwt.claims = '{"sub":"b7777777-0000-4000-8000-000000000041"}';
select is(
  (public.decide_review('a9999999-0000-4000-8000-000000000003', 'approve', 'موافق'))->>'status',
  'decided',
  'موافقة المالك على الاستلام → decided'
);

-- 4. الاستلام نقل الجهاز وسجّل المستلِم.
select is(
  (select owner_device_code || '/' || taken_over_by::text from public.sales
   where id = 'a8888888-0000-4000-8000-000000000001'),
  'B1/b7777777-0000-4000-8000-000000000043',
  'الاستلام نقل owner_device_code وسجّل taken_over_by'
);

-- 5. وcreated_by ما اتغيرش.
select is(
  (select created_by from public.sales where id = 'a8888888-0000-4000-8000-000000000001'),
  'b7777777-0000-4000-8000-000000000042'::uuid,
  'الاستلام ما بيغيّرش المنشئ'
);

-- 6. عملية المنشئ المعلّقة قبل الاستلام: موافقة المالك بتنفّذها (لسه مالك).
select is(
  (public.decide_review('a9999999-0000-4000-8000-000000000001', 'approve', 'موافق'))->>'status',
  'decided',
  'موافقة المالك على عملية المنشئ المعلّقة → decided'
);

-- 7. والسطر اتكتب فعلًا.
select is(
  (select count(*)::int from public.sale_lines
   where id = 'a9999999-0000-4000-8000-000000000002'),
  1,
  'سطر المنشئ اتكتب بعد الموافقة'
);

reset role;
select * from finish();
rollback;

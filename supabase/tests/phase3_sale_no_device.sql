-- البيع من غير أي تسجيل جهاز (0093).
--
-- قرار المستخدم (30 ديسمبر 2026): الهوية بالإيميل وكلمة السر بس. الكاشير
-- بيدخل بحسابه وبيبيع من أي جهاز دخل عليه — مفيش كود جهاز، ولا صف `devices`،
-- ولا موافقة، ولا رسالة «الجهاز ليس جهاز بيع».
--
-- الاختبار ده بيثبت الحالة اللي كانت بتفشل: كاشير على جهاز جديد (مفيش صف
-- devices) بيفتح فاتورة ويضيف سطر — والعمليتين بيتنفذوا على السيرفر. بادئة
-- رقم الفاتورة بقت بتتولد بشكل صالح من معرّف التثبيت (`K7` هنا) بدل `POC-`
-- اللي كان السيرفر بيرفضه كـ`bad_receipt_no`.
begin;
set search_path = public, extensions;
select plan(4);

insert into public.shops (id, name) values
  ('a8888888-8888-4888-8888-888888888888', 'shop-no-device');

insert into auth.users (id, email) values
  ('b8888888-0000-4000-8000-000000000051', 'nodev-owner@test.local'),
  ('b8888888-0000-4000-8000-000000000052', 'nodev-cashier@test.local');

insert into public.shop_members (id, user_id, shop_id, display_name, role) values
  ('c8888888-0000-4000-8000-000000000051', 'b8888888-0000-4000-8000-000000000051',
   'a8888888-8888-4888-8888-888888888888', 'المالك', 'owner'),
  ('c8888888-0000-4000-8000-000000000052', 'b8888888-0000-4000-8000-000000000052',
   'a8888888-8888-4888-8888-888888888888', 'كاشير', 'cashier');

insert into public.products (id, shop_id, name, unit, price, sort) values
  ('e8888888-0000-4000-8000-000000000001', 'a8888888-8888-4888-8888-888888888888',
   'فراخ', 'kg', 10000, 1);

-- الكاشير: جهاز جديد، مفيش صف في devices، والكود المؤقت من `readDeviceCode`.
set local role authenticated;
set local request.jwt.claims = '{"sub":"b8888888-0000-4000-8000-000000000052"}';

select is(
  (public.apply_operation(jsonb_build_object(
    'kind', 'open_sale',
    'op_id', 'e8888888-0000-4000-8000-000000000011',
    'sale_id', 'e8888888-0000-4000-8000-000000000021',
    'receipt_no', 'K7-261230-0001',
    'day_seq', 1,
    'opened_date', to_char(now() at time zone 'Africa/Cairo', 'YYYY-MM-DD'),
    'opened_at', now(),
    'device_code', 'K7'
  )))->>'status',
  'applied',
  'كاشير على جهاز غير مسجل بيفتح فاتورة → applied'
);

select is(
  (select count(*)::int from public.sales
   where id = 'e8888888-0000-4000-8000-000000000021' and status = 'open'),
  1,
  'الفاتورة اتفتحت على السيرفر'
);

select is(
  (public.apply_operation(jsonb_build_object(
    'kind', 'add_sale_line',
    'op_id', 'e8888888-0000-4000-8000-000000000012',
    'sale_id', 'e8888888-0000-4000-8000-000000000021',
    'line_id', 'e8888888-0000-4000-8000-000000000031',
    'device_code', 'K7',
    'base_rev', 0,
    'product_id', 'e8888888-0000-4000-8000-000000000001',
    'qty', 1000,
    'unit', 'kg',
    'price', 10000,
    'original_price', 10000
  )))->>'status',
  'applied',
  'سطر على نفس الفاتورة من نفس الجهاز → applied'
);

select is(
  (select count(*)::int from public.devices
   where shop_id = 'a8888888-8888-4888-8888-888888888888'),
  0,
  'مفيش أي جهاز اتسجل — والبيع حصل'
);

select * from finish();
rollback;

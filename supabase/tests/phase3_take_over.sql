-- المرحلة 3: الاستلام طلب بيتقرر (قرار المالك، 2026-12-25).
--
-- كاشير بيطلب استلام فاتورة عضو تاني → مراجعة بسبب `take_over_request`،
-- والمالك بيقرر: الموافقة بتنفّذ الاستلام، والرفض بيسيب الفاتورة زي ما هي.
-- الاستلام المباشر من المالك لسه بيتنفّذ على طول. والملكية زي الخطة:
-- `created_by` بيفضل المالك، والاستلام بينقل الجهاز بس.
begin;
set search_path = public, extensions;
select plan(14);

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
values
  ('a8888888-0000-4000-8000-000000000001', 'a7777777-7777-4777-8777-777777777777',
   'A1-261225-0001', 1, current_date, 'open', 'A1',
   'b7777777-0000-4000-8000-000000000042', 1),
  ('a8888888-0000-4000-8000-000000000002', 'a7777777-7777-4777-8777-777777777777',
   'A1-261225-0002', 2, current_date, 'open', 'A1',
   'b7777777-0000-4000-8000-000000000042', 1),
  ('a8888888-0000-4000-8000-000000000003', 'a7777777-7777-4777-8777-777777777777',
   'A1-261225-0003', 3, current_date, 'open', 'A1',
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

-- 2. كاشير بيطلب استلام فاتورة المنشئ → مراجعة (مش رفض).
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

-- 3. والسبب بتاعه مسمّى.
select is(
  (select reason from public.review_queue where op_id = 'a9999999-0000-4000-8000-000000000003'),
  'take_over_request',
  'سبب المراجعة take_over_request'
);

-- 4. المالك بيوافق → بيتنفّذ.
set local request.jwt.claims = '{"sub":"b7777777-0000-4000-8000-000000000041"}';
select is(
  (public.decide_review('a9999999-0000-4000-8000-000000000003', 'approve', 'موافق'))->>'status',
  'decided',
  'موافقة المالك على طلب الاستلام → decided'
);

-- 5. الفاتورة اتنقلت للمستلِم.
select is(
  (select owner_device_code || '/' || taken_over_by::text from public.sales
   where id = 'a8888888-0000-4000-8000-000000000001'),
  'B1/b7777777-0000-4000-8000-000000000043',
  'الموافقة نقلت owner_device_code وسجّلت المستلِم'
);

-- 6. والمنشئ ما اتغيرش.
select is(
  (select created_by from public.sales where id = 'a8888888-0000-4000-8000-000000000001'),
  'b7777777-0000-4000-8000-000000000042'::uuid,
  'الاستلام ما بيغيّرش المنشئ'
);

-- 7. عملية المنشئ المعلّقة قبل الاستلام: الفاتورة اتغيّرت (الاستلام رفع rev)،
-- فالموافقة الأولى بترجّع الصف للمالك بالقيم الجديدة مش بتنفّذه (قرار 26 ديسمبر).
select is(
  (public.decide_review('a9999999-0000-4000-8000-000000000001', 'approve', 'موافق'))->>'reason',
  'row_changed_review_again',
  'موافقة على صف اتغيّر بعده → إعادة عرض مش تنفيذ'
);

-- 7ب. والصف لسه معلّق وbase_rev اتظبط على rev السيرفر الحالي.
select is(
  (select status || '/' || base_rev::text from public.review_queue
   where op_id = 'a9999999-0000-4000-8000-000000000001'),
  (select 'pending/' || s.rev::text from public.sales s
   where s.id = 'a8888888-0000-4000-8000-000000000001'),
  'الصف فضل معلّق وbase_rev بقى rev الحالي'
);

-- 8. الموافقة التانية بتنفّذ.
select is(
  (public.decide_review('a9999999-0000-4000-8000-000000000001', 'approve', 'موافق'))->>'status',
  'decided',
  'الموافقة التانية بعد إعادة العرض → decided'
);

-- 9. والسطر اتكتب فعلًا بعد الموافقة التانية.
select is(
  (select count(*)::int from public.sale_lines
   where id = 'a9999999-0000-4000-8000-000000000002'),
  1,
  'سطر المنشئ اتكتب بعد الموافقة التانية'
);

-- 10. طلب تاني على فاتورة تانية → مراجعة.
set local request.jwt.claims = '{"sub":"b7777777-0000-4000-8000-000000000043"}';
select is(
  (public.apply_operation(jsonb_build_object(
    'kind', 'take_over_open_sale',
    'op_id', 'a9999999-0000-4000-8000-000000000004',
    'sale_id', 'a8888888-0000-4000-8000-000000000002',
    'device_code', 'B1',
    'base_rev', 1
  )))->>'status',
  'review',
  'طلب استلام تاني → مراجعة'
);

-- 11. رفض المالك → القرار اتاخد.
set local request.jwt.claims = '{"sub":"b7777777-0000-4000-8000-000000000041"}';
select is(
  (public.decide_review('a9999999-0000-4000-8000-000000000004', 'reject', 'مش وقته'))->>'status',
  'decided',
  'رفض المالك على طلب الاستلام → decided'
);

-- 12. والفاتورة زي ما هي.
select is(
  (select owner_device_code || '/' || coalesce(taken_over_by::text, 'none')
   from public.sales where id = 'a8888888-0000-4000-8000-000000000002'),
  'A1/none',
  'الرفض ساب الفاتورة زي ما هي'
);

-- 13. والاستلام المباشر من المالك لسه شغال.
select is(
  (public.apply_operation(jsonb_build_object(
    'kind', 'take_over_open_sale',
    'op_id', 'a9999999-0000-4000-8000-000000000005',
    'sale_id', 'a8888888-0000-4000-8000-000000000003',
    'device_code', 'B1',
    'base_rev', 1
  )))->>'status',
  'applied',
  'الاستلام المباشر من المالك → applied'
);

reset role;
select * from finish();
rollback;

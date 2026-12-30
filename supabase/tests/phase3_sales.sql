-- المرحلة 3 (بند 2): عقد البيع والتحصيل — كل نوع بنتيجة نجاح/رفض/مراجعة،
-- والعزل بين محلين، والكتابة المباشرة المرفوضة.
--
-- الأرقام والقواعد من 0048 (الشكل والحدود) و0049 (فحوص الحالة) و0050 (الأثر).
begin;
set search_path = public, extensions;
select plan(29);

insert into public.shops (id, name) values
  ('a3333333-3333-4333-8333-333333333333', 'shop-p3'),
  ('a3333333-3333-4333-8333-333333333334', 'shop-p3-other');

insert into auth.users (id, email) values
  ('b3333333-0000-4000-8000-000000000011', 'p3-owner@test.local'),
  ('b3333333-0000-4000-8000-000000000012', 'p3-cashier@test.local'),
  ('b3333333-0000-4000-8000-000000000013', 'p3-other@test.local');

insert into public.shop_members (id, user_id, shop_id, display_name, role) values
  ('c3333333-0000-4000-8000-000000000011', 'b3333333-0000-4000-8000-000000000011',
   'a3333333-3333-4333-8333-333333333333', 'مالك', 'owner'),
  ('c3333333-0000-4000-8000-000000000012', 'b3333333-0000-4000-8000-000000000012',
   'a3333333-3333-4333-8333-333333333333', 'كاشير', 'cashier'),
  ('c3333333-0000-4000-8000-000000000013', 'b3333333-0000-4000-8000-000000000013',
   'a3333333-3333-4333-8333-333333333334', 'مالك تاني', 'owner');

-- جهاز بيع بكود A1، وصنف كيلو بسعر 100 ج، وعميل بحد دين.
insert into public.devices (id, shop_id, code, name) values
  ('d3333333-0000-4000-8000-000000000001', 'a3333333-3333-4333-8333-333333333333', 'A1', 'جهاز المحل');

insert into public.products (id, shop_id, name, unit, price, sort) values
  ('e3333333-0000-4000-8000-000000000001', 'a3333333-3333-4333-8333-333333333333',
   'لحمة', 'kg', 10000, 1);

insert into public.customers (id, shop_id, name, credit_limit) values
  ('f3333333-0000-4000-8000-000000000001', 'a3333333-3333-4333-8333-333333333333', 'أحمد', 50000);

-- صلاحيات الكاشير: تعديل السعر مقفول (0011)، وفتح الفاتورة مقفول كمان عشان
-- تأكيد «الكاشير من غير sale_open → مراجعة». المالك مش متأثر (بيتخطى الفحص).
update public.cashier_permissions set allowed = false
where shop_id = 'a3333333-3333-4333-8333-333333333333'
  and action in ('edit_line_price', 'sale_open');

-- عميل تاني برصيد افتتاحي 1000 ج، عشان سقف التصحيح (عالي-3) يبقى له مرجع
-- من غير ما يغيّر نتيجة اختبار «تصحيح بدون افتتاحي» على العميل الأول.
insert into public.customers (id, shop_id, name, credit_limit) values
  ('f3333333-0000-4000-8000-000000000002', 'a3333333-3333-4333-8333-333333333333',
   'سالم', 500000);

insert into public.customer_ledger
  (id, shop_id, customer_id, amount, reason, ref_id, business_date, at, note, created_by)
values
  ('a7000000-0000-4000-8000-000000000001', 'a3333333-3333-4333-8333-333333333333',
   'f3333333-0000-4000-8000-000000000002', 100000, 'opening_balance', null,
   current_date, now(), null, 'b3333333-0000-4000-8000-000000000011');


-- فاتورة محل تاني (لازم تتكتب قبل ما ندخل دور authenticated: مفيش INSERT grant).
insert into public.sales (id, shop_id, receipt_no, day_seq, opened_date, status, owner_device_code)
values ('a2000000-0000-4000-8000-000000000099', 'a3333333-3333-4333-8333-333333333334',
        'Z9-261225-0001', 1, current_date, 'open', 'Z9');

-- بصمة الأسطر: نفس صيغة 0047 بالظبط، بس متعرّفة هنا عشان الدالة الأصلية
-- مسحوبة من authenticated (السيرفر بيفضل هو المرجع، والاختبار بيحسب بنفسه).
create function pg_temp.p3_digest(p_sale uuid) returns text language sql stable as $$
  select encode(extensions.digest(coalesce(string_agg(
    l.id::text || '|' || l.qty::text || '|' || l.price_snapshot::text || '|' ||
    case when l.removed_at is null then '0' else '1' end, E'\n' order by l.id), ''),
    'sha256'), 'hex')
  from public.sale_lines l where l.sale_id = p_sale;
$$;

set local role authenticated;
set local request.jwt.claims = '{"sub":"b3333333-0000-4000-8000-000000000011"}';

-- 1. فتح فاتورة: صف sales بحالة open وrev=0.
select is(
  (public.apply_operation(jsonb_build_object(
    'kind', 'open_sale',
    'op_id', 'a1000000-0000-4000-8000-000000000001',
    'sale_id', 'a2000000-0000-4000-8000-000000000001',
    'receipt_no', 'A1-261225-0001',
    'day_seq', 1,
    'opened_date', to_char(now() at time zone 'Africa/Cairo', 'YYYY-MM-DD'),
    'opened_at', now(),
    'device_code', 'A1'
  )))->>'status',
  'applied',
  'open_sale → applied'
);

select is(
  (select rev from public.sales where id = 'a2000000-0000-4000-8000-000000000001'),
  0,
  'الفاتورة المفتوحة rev = 0'
);

-- 2. سطر كيلو 1.25 كجم بسعر 100 ج → 125 ج (السيرفر بيحسب، مش الجهاز).
select is(
  (public.apply_operation(jsonb_build_object(
    'kind', 'add_sale_line',
    'op_id', 'a1000000-0000-4000-8000-000000000002',
    'sale_id', 'a2000000-0000-4000-8000-000000000001',
    'line_id', 'a3000000-0000-4000-8000-000000000001',
    'device_code', 'A1',
    'base_rev', 0,
    'product_id', 'e3333333-0000-4000-8000-000000000001',
    'qty', 1250,
    'unit', 'kg',
    'price', 10000,
    'original_price', 10000
  )))->>'status',
  'applied',
  'add_sale_line → applied'
);

select is(
  (select line_total from public.sale_lines where id = 'a3000000-0000-4000-8000-000000000001'),
  12500,
  'إجمالي السطر 1.25 كجم × 100 ج = 125 ج'
);

select is(
  (select rev from public.sales where id = 'a2000000-0000-4000-8000-000000000001'),
  1,
  'كل عملية ناجحة بتزوّد rev'
);

-- 3. وحدة غلط → unit_mismatch رفض.
select is(
  (public.apply_operation(jsonb_build_object(
    'kind', 'add_sale_line',
    'op_id', 'a1000000-0000-4000-8000-000000000003',
    'sale_id', 'a2000000-0000-4000-8000-000000000001',
    'line_id', 'a3000000-0000-4000-8000-000000000002',
    'device_code', 'A1',
    'base_rev', 1,
    'product_id', 'e3333333-0000-4000-8000-000000000001',
    'qty', 3,
    'unit', 'piece',
    'price', 10000,
    'original_price', 10000
  )))->>'reason',
  'unit_mismatch',
  'وحدة مختلفة عن الصنف → unit_mismatch'
);

-- 4. rev قديم → sale_rev_conflict مراجعة.
select is(
  (public.apply_operation(jsonb_build_object(
    'kind', 'add_sale_line',
    'op_id', 'a1000000-0000-4000-8000-000000000004',
    'sale_id', 'a2000000-0000-4000-8000-000000000001',
    'line_id', 'a3000000-0000-4000-8000-000000000003',
    'device_code', 'A1',
    'base_rev', 0,
    'product_id', 'e3333333-0000-4000-8000-000000000001',
    'qty', 500,
    'unit', 'kg',
    'price', 10000,
    'original_price', 10000
  )))->>'status',
  'review',
  'rev قديم → مراجعة'
);

-- 5. إتمام بإجمالي غلط → total_mismatch رفض.
select is(
  (public.apply_operation(jsonb_build_object(
    'kind', 'finalize_sale',
    'op_id', 'a1000000-0000-4000-8000-000000000005',
    'sale_id', 'a2000000-0000-4000-8000-000000000001',
    'device_code', 'A1',
    'base_rev', 1,
    'total', 99900,
    'lines_count', 1,
    'lines_digest', repeat('a', 64),
    'paid_cash', 99900,
    'on_credit', 0,
    'payment_id', 'a4000000-0000-4000-8000-000000000001',
    'business_date', to_char(now() at time zone 'Africa/Cairo', 'YYYY-MM-DD'),
    'finalized_at', now()
  )))->>'reason',
  'lines_diverged',
  'بصمة مختلفة → lines_diverged (مراجعة) قبل أي فلوس'
);

-- 6. إتمام صحيح نقدي كامل: applied + صف دفعة + rev جديد.
select is(
  (public.apply_operation(jsonb_build_object(
    'kind', 'finalize_sale',
    'op_id', 'a1000000-0000-4000-8000-000000000006',
    'sale_id', 'a2000000-0000-4000-8000-000000000001',
    'device_code', 'A1',
    'base_rev', 1,
    'total', 12500,
    'lines_count', 1,
    'lines_digest', pg_temp.p3_digest('a2000000-0000-4000-8000-000000000001'),
    'paid_cash', 12500,
    'on_credit', 0,
    'payment_id', 'a4000000-0000-4000-8000-000000000002',
    'business_date', to_char(now() at time zone 'Africa/Cairo', 'YYYY-MM-DD'),
    'finalized_at', now()
  )))->>'rows',
  '2',
  'finalize نقدي = 2 صف (فاتورة + دفعة)'
);

select is(
  (select status from public.sales where id = 'a2000000-0000-4000-8000-000000000001'),
  'final',
  'الفاتورة بقت final'
);

select is(
  (select count(*)::int from public.sale_payments
   where sale_id = 'a2000000-0000-4000-8000-000000000001'),
  1,
  'صف دفعة واحد مكتوب'
);

-- 7. إتمام تاني على نفس الفاتورة → sale_not_open.
select is(
  (public.apply_operation(jsonb_build_object(
    'kind', 'finalize_sale',
    'op_id', 'a1000000-0000-4000-8000-000000000007',
    'sale_id', 'a2000000-0000-4000-8000-000000000001',
    'device_code', 'A1',
    'base_rev', 2,
    'total', 12500,
    'lines_count', 1,
    'lines_digest', pg_temp.p3_digest('a2000000-0000-4000-8000-000000000001'),
    'paid_cash', 12500,
    'on_credit', 0,
    'payment_id', 'a4000000-0000-4000-8000-000000000003',
    'business_date', to_char(now() at time zone 'Africa/Cairo', 'YYYY-MM-DD'),
    'finalized_at', now()
  )))->>'reason',
  'sale_not_open',
  'إتمام تاني → sale_not_open'
);

-- 8. تحصيل دين: قيد سالب واحد.
select is(
  (public.apply_operation(jsonb_build_object(
    'kind', 'collect_debt',
    'op_id', 'a1000000-0000-4000-8000-000000000008',
    'collection_id', 'a5000000-0000-4000-8000-000000000001',
    'customer_id', 'f3333333-0000-4000-8000-000000000001',
    'amount', 5000,
    'business_date', to_char(now() at time zone 'Africa/Cairo', 'YYYY-MM-DD')
  )))->>'status',
  'applied',
  'collect_debt → applied'
);

select is(
  (select amount from public.customer_ledger where id = 'a5000000-0000-4000-8000-000000000001'),
  -5000,
  'قيد التحصيل سالب بقيمة المبلغ'
);

-- 9. نفس معرّف التحصيل تاني (بعملية جديدة) → collection_duplicate رفض.
select is(
  (public.apply_operation(jsonb_build_object(
    'kind', 'collect_debt',
    'op_id', 'a1000000-0000-4000-8000-000000000009',
    'collection_id', 'a5000000-0000-4000-8000-000000000001',
    'customer_id', 'f3333333-0000-4000-8000-000000000001',
    'amount', 5000,
    'business_date', to_char(now() at time zone 'Africa/Cairo', 'YYYY-MM-DD')
  )))->>'reason',
  'collection_duplicate',
  'نفس collection_id → collection_duplicate'
);

-- 10. إلغاء التحصيل: قيد عكسي موجب مربوط بـreversed_ref_id.
select is(
  (public.apply_operation(jsonb_build_object(
    'kind', 'void_collection',
    'op_id', 'a1000000-0000-4000-8000-000000000010',
    'entry_id', 'a5000000-0000-4000-8000-000000000001',
    'reason', 'تحصيل بالغلط',
    'business_date', to_char(now() at time zone 'Africa/Cairo', 'YYYY-MM-DD'),
    'device_code', 'A1'
  )))->>'status',
  'applied',
  'void_collection → applied'
);

select is(
  (select amount from public.customer_ledger
   where reversed_ref_id = 'a5000000-0000-4000-8000-000000000001'),
  5000,
  'القيد العكسي موجب بنفس قيمة التحصيل'
);

-- 11. إلغاء تاني لنفس التحصيل → already_reversed.
select is(
  (public.apply_operation(jsonb_build_object(
    'kind', 'void_collection',
    'op_id', 'a1000000-0000-4000-8000-000000000011',
    'entry_id', 'a5000000-0000-4000-8000-000000000001',
    'reason', 'تحصيل بالغلط',
    'business_date', to_char(now() at time zone 'Africa/Cairo', 'YYYY-MM-DD'),
    'device_code', 'A1'
  )))->>'reason',
  'collection_already_void',
  'إلغاء تاني → collection_already_void (اسم المرحلة ٤)'
);

-- 12. تصحيح بدون قيد افتتاحي → adjust_without_opening_balance.
select is(
  (public.apply_operation(jsonb_build_object(
    'kind', 'adjust_customer_balance',
    'op_id', 'a1000000-0000-4000-8000-000000000012',
    'adjustment_id', 'a6000000-0000-4000-8000-000000000001',
    'customer_id', 'f3333333-0000-4000-8000-000000000001',
    'amount', 1000,
    'reason', 'تصحيح',
    'business_date', to_char(now() at time zone 'Africa/Cairo', 'YYYY-MM-DD')
  )))->>'reason',
  'adjust_without_opening_balance',
  'تصحيح بدون افتتاحي → رفض'
);

-- 12ب. رصيد افتتاحي 1000 ج، وتصحيح أكبر من قيمته → adjust_exceeds_opening.
-- السقف على مجموع التصحيحات (خطة المرحلة 3، قرار 9)، والكود بقى خاصًا بالسبب
-- بدل bad_payload العام (مراجعة جيمناي هليوم، عالي-3).
select is(
  (public.apply_operation(jsonb_build_object(
    'kind', 'adjust_customer_balance',
    'op_id', 'a1000000-0000-4000-8000-000000000017',
    'adjustment_id', 'a6000000-0000-4000-8000-000000000002',
    'customer_id', 'f3333333-0000-4000-8000-000000000002',
    'amount', 150000,
    'reason', 'تصحيح',
    'business_date', to_char(now() at time zone 'Africa/Cairo', 'YYYY-MM-DD')
  )))->>'reason',
  'adjust_exceeds_opening',
  'تصحيح أكبر من الافتتاحي → adjust_exceeds_opening'
);

-- 12ج. تصحيح في حدود السقف بيتنفذ: 500 ج من افتتاحي 1000 ج.
select is(
  (public.apply_operation(jsonb_build_object(
    'kind', 'adjust_customer_balance',
    'op_id', 'a1000000-0000-4000-8000-000000000018',
    'adjustment_id', 'a6000000-0000-4000-8000-000000000003',
    'customer_id', 'f3333333-0000-4000-8000-000000000002',
    'amount', 50000,
    'reason', 'تصحيح',
    'business_date', to_char(now() at time zone 'Africa/Cairo', 'YYYY-MM-DD')
  )))->>'status',
  'applied',
  'تصحيح داخل السقف بيتنفذ'
);

-- 12د. تصحيح تاني بيكسر مجموع التصحيحات (500 + 600 > 1000) → رفض.
select is(
  (public.apply_operation(jsonb_build_object(
    'kind', 'adjust_customer_balance',
    'op_id', 'a1000000-0000-4000-8000-000000000019',
    'adjustment_id', 'a6000000-0000-4000-8000-000000000004',
    'customer_id', 'f3333333-0000-4000-8000-000000000002',
    'amount', 60000,
    'reason', 'تصحيح',
    'business_date', to_char(now() at time zone 'Africa/Cairo', 'YYYY-MM-DD')
  )))->>'reason',
  'adjust_exceeds_opening',
  'مجموع التصحيحات أكبر من الافتتاحي → رفض'
);

-- 13. فاتورة محل تاني → sale_not_found.
select is(
  (public.apply_operation(jsonb_build_object(
    'kind', 'set_sale_note',
    'op_id', 'a1000000-0000-4000-8000-000000000013',
    'sale_id', 'a2000000-0000-4000-8000-000000000099',
    'device_code', 'A1',
    'base_rev', 0,
    'note', 'اختراق'
  )))->>'reason',
  'sale_not_found',
  'فاتورة محل تاني → sale_not_found'
);

-- 14. كود جهاز قديم (POC-) ما بقاش يمنع: الفاتورة بتتفتح عادي.
select is(
  (public.apply_operation(jsonb_build_object(
    'kind', 'open_sale',
    'op_id', 'a1000000-0000-4000-8000-000000000014',
    'sale_id', 'a2000000-0000-4000-8000-000000000014',
    'receipt_no', 'A1-261225-0002',
    'day_seq', 2,
    'opened_date', to_char(now() at time zone 'Africa/Cairo', 'YYYY-MM-DD'),
    'opened_at', now(),
    'device_code', 'POC-1234'
  )))->>'status',
  'applied',
  'كود POC- ما بقاش بيرفض — الفاتورة اتفتحت'
);

-- 15. الكاشير من غير صلاحية sale_open → مراجعة (permission_pending).
set local request.jwt.claims = '{"sub":"b3333333-0000-4000-8000-000000000012"}';
select is(
  (public.apply_operation(jsonb_build_object(
    'kind', 'open_sale',
    'op_id', 'a1000000-0000-4000-8000-000000000015',
    'sale_id', 'a2000000-0000-4000-8000-000000000015',
    'receipt_no', 'A1-261225-0003',
    'day_seq', 3,
    'opened_date', to_char(now() at time zone 'Africa/Cairo', 'YYYY-MM-DD'),
    'opened_at', now(),
    'device_code', 'A1'
  )))->>'reason',
  'permission_pending',
  'كاشير من غير sale_open → مراجعة مش رفض'
);

-- 16. إعادة نفس op_id ما بتطبقش مرتين.
set local request.jwt.claims = '{"sub":"b3333333-0000-4000-8000-000000000011"}';
select is(
  (public.apply_operation(jsonb_build_object(
    'kind', 'open_sale',
    'op_id', 'a1000000-0000-4000-8000-000000000001',
    'sale_id', 'a2000000-0000-4000-8000-000000000001',
    'receipt_no', 'A1-261225-0001',
    'day_seq', 1,
    'opened_date', to_char(now() at time zone 'Africa/Cairo', 'YYYY-MM-DD'),
    'opened_at', now(),
    'device_code', 'A1'
  )))->>'status',
  'applied',
  'إعادة نفس op_id → already_applied (مفيش تنفيذ تاني)'
);

select is(
  (select count(*)::int from public.sales where id = 'a2000000-0000-4000-8000-000000000001'),
  1,
  'فاتورة واحدة بس اتكتبت'
);

-- 17. الكتابة المباشرة على sales مرفوضة (RLS، قراءة بس).
select throws_ok(
  $$insert into public.sales (id, shop_id, receipt_no, status) values
    ('a2000000-0000-4000-8000-000000000016', 'a3333333-3333-4333-8333-333333333333', 'X1-261225-0001', 'open')$$,
  '42501',
  null,
  'الكتابة المباشرة على sales مرفوضة'
);

-- 18. القراءة: عضو نشط يقرا فواتير محلّه.
select is(
  (select count(*)::int from public.sales where id = 'a2000000-0000-4000-8000-000000000001'),
  1,
  'العضو النشط بيقرا فاتورة محلّه'
);

reset role;
select * from finish();
rollback;

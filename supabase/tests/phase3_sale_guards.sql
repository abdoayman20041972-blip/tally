-- المرحلة 3: حراس الأمان والصلاحيات اللي اتكشفت في مراجعات Muse (جولات 1-4).
--
-- كل تأكيد هنا بيقفل ثغرة حقيقية اتلقطت في المراجعة، ووجودها هنا هو اللي يمنع
-- رجوعها: تسريب `current` بين المحلات، عميل إتمام من محل تاني، موافقة المالك
-- اللي كانت بتتخطى فحوص الشكل، والـcascade اللي كان بيمسح عمليات مستقلة.
begin;
set search_path = public, extensions;
select plan(17);

insert into public.shops (id, name) values
  ('a5555555-5555-4555-8555-555555555551', 'shop-guards'),
  ('a5555555-5555-4555-8555-555555555552', 'shop-guards-other');

insert into auth.users (id, email) values
  ('b5555555-0000-4000-8000-000000000001', 'g-owner@test.local'),
  ('b5555555-0000-4000-8000-000000000002', 'g-cashier@test.local'),
  ('b5555555-0000-4000-8000-000000000003', 'g-other@test.local');

insert into public.shop_members (id, user_id, shop_id, display_name, role) values
  ('c5555555-0000-4000-8000-000000000001', 'b5555555-0000-4000-8000-000000000001',
   'a5555555-5555-4555-8555-555555555551', 'مالك', 'owner'),
  ('c5555555-0000-4000-8000-000000000002', 'b5555555-0000-4000-8000-000000000002',
   'a5555555-5555-4555-8555-555555555551', 'كاشير', 'cashier'),
  ('c5555555-0000-4000-8000-000000000003', 'b5555555-0000-4000-8000-000000000003',
   'a5555555-5555-4555-8555-555555555552', 'مالك تاني', 'owner');

insert into public.devices (id, shop_id, code, name) values
  ('d5555555-0000-4000-8000-000000000001', 'a5555555-5555-4555-8555-555555555551', 'G1', 'جهاز'),
  ('d5555555-0000-4000-8000-000000000002', 'a5555555-5555-4555-8555-555555555551', 'G2', 'جهاز تاني');

insert into public.products (id, shop_id, name, unit, price, sort) values
  ('e5555555-0000-4000-8000-000000000001', 'a5555555-5555-4555-8555-555555555551',
   'لحمة', 'kg', 10000, 1);

insert into public.customers (id, shop_id, name) values
  ('f5555555-0000-4000-8000-000000000001', 'a5555555-5555-4555-8555-555555555551', 'عميل المحل'),
  ('f5555555-0000-4000-8000-000000000002', 'a5555555-5555-4555-8555-555555555552', 'عميل بره');

-- فاتورة مفتوحة في المحل التاني، وصفوف مراجعة جاهزة للـcascade.
-- (كلهم قبل تبديل الدور: مفيش INSERT grant لـauthenticated.)
insert into public.sales (id, shop_id, receipt_no, day_seq, opened_date, status, owner_device_code)
values ('a6555555-0000-4000-8000-000000000099', 'a5555555-5555-4555-8555-555555555552',
        'G9-261225-0001', 1, current_date, 'open', 'G9');

insert into public.review_queue (id, shop_id, op_id, kind, payload, status, sale_id, created_at)
values
  ('a1555555-0000-4000-8000-000000000001', 'a5555555-5555-4555-8555-555555555551',
   'a7555555-0000-4000-8000-000000000011', 'set_sale_note',
   jsonb_build_object('sale_id', 'a6555555-0000-4000-8000-000000000001'), 'pending',
   'a6555555-0000-4000-8000-000000000001', now() - interval '2 minutes'),
  ('a1555555-0000-4000-8000-000000000002', 'a5555555-5555-4555-8555-555555555551',
   'a7555555-0000-4000-8000-000000000012', 'set_sale_note',
   jsonb_build_object('sale_id', 'a6555555-0000-4000-8000-000000000001'), 'pending',
   'a6555555-0000-4000-8000-000000000001', now() - interval '1 minute');

-- صلاحية تعديل السعر: الافتراضي للكاشير مسموح (seed_cashier_permissions)،
-- فبنسحبها هنا عشان مسار المراجعة (ع-2) يتحقق فعلاً.
update public.cashier_permissions set allowed = false
 where shop_id = 'a5555555-5555-4555-8555-555555555551' and action = 'edit_line_price';

-- بصمة الأسطر: نفس صيغة 0047، متعرّفة هنا لأن الدالة مسحوبة من authenticated.
create function pg_temp.g_digest(p_sale uuid) returns text language sql stable as $$
  select encode(extensions.digest(coalesce(string_agg(
    l.id::text || '|' || l.qty::text || '|' || l.price_snapshot::text || '|' ||
    case when l.removed_at is null then '0' else '1' end, E'\n' order by l.id), ''),
    'sha256'), 'hex')
  from public.sale_lines l where l.sale_id = p_sale;
$$;

set local role authenticated;
set local request.jwt.claims = '{"sub":"b5555555-0000-4000-8000-000000000001"}';

-- 1. فاتورة في محلّي.
select is(
  (public.apply_operation(jsonb_build_object(
    'kind', 'open_sale',
    'op_id', 'a7555555-0000-4000-8000-000000000001',
    'sale_id', 'a6555555-0000-4000-8000-000000000001',
    'receipt_no', 'G1-261225-0001',
    'day_seq', 1,
    'opened_date', to_char(now() at time zone 'Africa/Cairo', 'YYYY-MM-DD'),
    'opened_at', now(),
    'device_code', 'G1'
  )))->>'status',
  'applied',
  'open_sale → applied'
);

-- 2. سطر واحد بسعره الأصلي (من غير تجاوز صلاحية).
select is(
  (public.apply_operation(jsonb_build_object(
    'kind', 'add_sale_line',
    'op_id', 'a7555555-0000-4000-8000-000000000002',
    'sale_id', 'a6555555-0000-4000-8000-000000000001',
    'line_id', 'a9555555-0000-4000-8000-000000000001',
    'device_code', 'G1',
    'base_rev', 0,
    'product_id', 'e5555555-0000-4000-8000-000000000001',
    'qty', 1000,
    'unit', 'kg',
    'price', 10000,
    'original_price', 10000
  )))->>'status',
  'applied',
  'add_sale_line → applied'
);

-- 3. ع-3: آجل لعميل من محل تاني → customer_not_found قبل أي فلوس.
select is(
  (public.apply_operation(jsonb_build_object(
    'kind', 'finalize_sale',
    'op_id', 'a7555555-0000-4000-8000-000000000003',
    'sale_id', 'a6555555-0000-4000-8000-000000000001',
    'device_code', 'G1',
    'base_rev', 1,
    'total', 10000,
    'lines_count', 1,
    'lines_digest', pg_temp.g_digest('a6555555-0000-4000-8000-000000000001'),
    'paid_cash', 9000,
    'on_credit', 1000,
    'customer_id', 'f5555555-0000-4000-8000-000000000002',
    'ledger_entry_id', 'a8555555-0000-4000-8000-000000000001',
    'payment_id', 'a8555555-0000-4000-8000-000000000002',
    'business_date', to_char(now() at time zone 'Africa/Cairo', 'YYYY-MM-DD'),
    'finalized_at', now()
  )))->>'reason',
  'customer_not_found',
  'آجل لعميل من محل تاني → customer_not_found'
);

-- 4. ع-8: فاتورة محل تاني — `current` بيرجع null، مش الفاتورة.
select is(
  (public.apply_operation(jsonb_build_object(
    'kind', 'set_sale_note',
    'op_id', 'a7555555-0000-4000-8000-000000000004',
    'sale_id', 'a6555555-0000-4000-8000-000000000099',
    'device_code', 'G1',
    'base_rev', 0,
    'note', 'اختراق'
  )))->'current',
  'null'::jsonb,
  'فاتورة محل تاني: current = null'
);

-- 5. الكاشير بيفتح فاتورته (الصلاحية على السعر بتتقاس على فاتورته هو).
set local request.jwt.claims = '{"sub":"b5555555-0000-4000-8000-000000000002"}';
select is(
  (public.apply_operation(jsonb_build_object(
    'kind', 'open_sale',
    'op_id', 'a7555555-0000-4000-8000-000000000005',
    'sale_id', 'a6555555-0000-4000-8000-000000000002',
    'receipt_no', 'G1-261225-0002',
    'day_seq', 2,
    'opened_date', to_char(now() at time zone 'Africa/Cairo', 'YYYY-MM-DD'),
    'opened_at', now(),
    'device_code', 'G1'
  )))->>'status',
  'applied',
  'الكاشير فتح فاتورة'
);

-- 6. ع-2: كاشير من غير edit_line_price يعدّل سعر → مراجعة.
select is(
  (public.apply_operation(jsonb_build_object(
    'kind', 'add_sale_line',
    'op_id', 'a7555555-0000-4000-8000-000000000006',
    'sale_id', 'a6555555-0000-4000-8000-000000000002',
    'line_id', 'a9555555-0000-4000-8000-000000000002',
    'device_code', 'G1',
    'base_rev', 0,
    'product_id', 'e5555555-0000-4000-8000-000000000001',
    'qty', 1000,
    'unit', 'kg',
    'price', 5000,
    'original_price', 10000
  )))->>'reason',
  'permission_pending',
  'كاشير بيعدّل سعر → permission_pending'
);

-- 7. ع-2: موافقة المالك بتنفّذها (الموافقة هي المنح).
set local request.jwt.claims = '{"sub":"b5555555-0000-4000-8000-000000000001"}';
select is(
  (public.decide_review('a7555555-0000-4000-8000-000000000006', 'approve', 'موافق'))->>'status',
  'decided',
  'موافقة المالك بتنفّذ عملية الصلاحية'
);

-- 9. رفض الشكل لسه شغّال مع موافقة المالك (p_approved بيتخطى فروع الصلاحية بس):
-- كمية صفر بترجع رفض، ومش بتمر كـrev_mismatch.
select is(
  (public.apply_operation(jsonb_build_object(
    'kind', 'add_sale_line',
    'op_id', 'a7555555-0000-4000-8000-000000000007',
    'sale_id', 'a6555555-0000-4000-8000-000000000001',
    'line_id', 'a9555555-0000-4000-8000-000000000003',
    'device_code', 'G1',
    'base_rev', 1,
    'product_id', 'e5555555-0000-4000-8000-000000000001',
    'qty', 0,
    'unit', 'kg',
    'price', 10000,
    'original_price', 10000
  )))->>'reason',
  'line_qty_out_of_range',
  'كمية صفر → line_qty_out_of_range (رفض الشكل)'
);

-- 8. الـcascade: رفض عملية بيقفل اللاحقة على نفس الفاتورة.
select is(
  (public.decide_review('a7555555-0000-4000-8000-000000000011', 'reject', 'مش صح'))->>'status',
  'decided',
  'رفض العملية الأولى → decided'
);

select is(
  (select status from public.review_queue
   where op_id = 'a7555555-0000-4000-8000-000000000012'),
  'rejected',
  'اللاحقة اتقفلت معاها (cascade)'
);

-- 10. owner_changed بقى بالمستخدم: نفس المستخدم على أي جهاز مفيش مراجعة.
-- (الكتابة على الفاتورة بحساب المالك قبل تبديل الدور: مفيش UPDATE grant.)
reset role;
update public.sales
   set owner_device_code = 'G2', taken_over_by = 'b5555555-0000-4000-8000-000000000001',
       taken_over_at = now()
 where id = 'a6555555-0000-4000-8000-000000000002';
set local role authenticated;
set local request.jwt.claims = '{"sub":"b5555555-0000-4000-8000-000000000001"}';
-- المقارنة بقت بالمستخدم مش بالجهاز (قرار المستخدم 30 ديسمبر 2026): نفس
-- المستخدم على جهاز تاني بيكمّل من غير مراجعة.
select is(
  (public.apply_operation(jsonb_build_object(
    'kind', 'set_sale_note',
    'op_id', 'a7555555-0000-4000-8000-000000000008',
    'sale_id', 'a6555555-0000-4000-8000-000000000002',
    'device_code', 'G1',
    'base_rev', 1,
    'note', 'بعد الاستلام'
  )))->>'status',
  'applied',
  'نفس المستخدم على جهاز تاني بعد الاستلام → applied (مفيش مراجعة)'
);

select is(
  (select count(*)::int from public.review_queue
   where op_id = 'a7555555-0000-4000-8000-000000000008'),
  0,
  'مفيش صف مراجعة اتولد لعملية نفس المستخدم'
);

-- 11. lines_diverged: رفض صريح، ومفيش صف مراجعة يتولد.
select is(
  (public.apply_operation(jsonb_build_object(
    'kind', 'finalize_sale',
    'op_id', 'a7555555-0000-4000-8000-000000000009',
    'sale_id', 'a6555555-0000-4000-8000-000000000001',
    'device_code', 'G1',
    'base_rev', 1,
    'total', 10000,
    'lines_count', 5,
    'lines_digest', repeat('0', 64),
    'paid_cash', 10000,
    'on_credit', 0,
    'payment_id', 'a8555555-0000-4000-8000-000000000011',
    'business_date', to_char(now() at time zone 'Africa/Cairo', 'YYYY-MM-DD'),
    'finalized_at', now()
  )))->>'reason',
  'lines_diverged',
  'أسطر مختلفة → رفض صريح lines_diverged'
);

select is(
  (select count(*)::int from public.review_queue
   where op_id = 'a7555555-0000-4000-8000-000000000009'),
  0,
  'lines_diverged ما بيعملش صف مراجعة'
);

-- 12. business_date_skew: مراجعة (ساعة بايظة، الفلوس صح) والموافقة بتنفّذ.
select is(
  (public.apply_operation(jsonb_build_object(
    'kind', 'finalize_sale',
    'op_id', 'a7555555-0000-4000-8000-000000000010',
    'sale_id', 'a6555555-0000-4000-8000-000000000001',
    'device_code', 'G1',
    'base_rev', 1,
    'total', 10000,
    'lines_count', 1,
    'lines_digest', pg_temp.g_digest('a6555555-0000-4000-8000-000000000001'),
    'paid_cash', 10000,
    'on_credit', 0,
    'payment_id', 'a8555555-0000-4000-8000-000000000012',
    'business_date', to_char(now() at time zone 'Africa/Cairo' - interval '4 days', 'YYYY-MM-DD'),
    'finalized_at', now()
  )))->>'reason',
  'business_date_skew',
  'تاريخ منحرف → مراجعة business_date_skew'
);

select is(
  (public.decide_review('a7555555-0000-4000-8000-000000000010', 'approve', 'موافق'))->>'status',
  'decided',
  'موافقة المالك على business_date_skew بتنفّذ'
);

-- 13. ع-10: كود الجهاز ما بقاش بيرفض ولا بيروح مراجعة — العملية بتعدي
--     (قرار المستخدم 30 ديسمبر 2026: الهوية بالمستخدم مش بالجهاز).
reset role;
update public.devices set member_id = 'c5555555-0000-4000-8000-000000000002'
 where id = 'd5555555-0000-4000-8000-000000000001';
set local role authenticated;
set local request.jwt.claims = '{"sub":"b5555555-0000-4000-8000-000000000001"}';
select is(
  (public.apply_operation(jsonb_build_object(
    'kind', 'set_sale_note',
    'op_id', 'a7555555-0000-4000-8000-000000000013',
    'sale_id', 'a6555555-0000-4000-8000-000000000002',
    'device_code', 'G1',
    'base_rev', 2,
    'note', 'باسم جهاز حد تاني'
  )))->>'status',
  'applied',
  'كود جهاز مربوط بعضو تاني ما بقاش بيرفض — العملية عدّت'
);

reset role;
select * from finish();
rollback;

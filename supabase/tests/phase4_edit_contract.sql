-- المرحلة 4 (بند 1 و2 و6 و11): عقد التعديل والإلغاء وإلغاء التحصيل والمسامحة.
--
-- بيقيس اللي في 0076: الحالات المالية العشر في القسم 2 من الخطة بأرقامها،
-- ومصفوفة الصلاحيات (اتحاد التغييرات)، والأساس القديم (stale_base)، والمهلة
-- (past_window مقابل late_arrival)، وأسباب الرفض، والمسامحة.
begin;
set search_path = public, extensions;
select plan(36);

-- الشيم ده للاختبار بس: `sale_base_snapshot` مقفولة على العميل (بترجع أرقام
-- فاتورة بأي معرّف من غير فحص محل)، فالتست بيقراها من دالة بتشتغل بصلاحية
-- المالك. الملف كله بيترجع (rollback) في الآخر.
create or replace function public.test_sale_base(p_sale uuid)
returns jsonb
language sql
security definer
set search_path = public, pg_temp
as $$
  select public.sale_base_snapshot(
    (select s.shop_id from public.sales s where s.id = p_sale), p_sale
  )
$$;
grant execute on function public.test_sale_base(uuid) to authenticated;

insert into public.shops (id, name) values
  ('a4a4a4a4-0000-4000-8000-000000000001', 'shop-p4');

insert into auth.users (id, email) values
  ('e4e4e4e4-0000-4000-8000-000000000001', 'p4-owner@test.local'),
  ('e4e4e4e4-0000-4000-8000-000000000002', 'p4-cash1@test.local'),
  ('e4e4e4e4-0000-4000-8000-000000000003', 'p4-cash2@test.local');

insert into public.shop_members (id, user_id, shop_id, display_name, role) values
  ('f4f4f4f4-0000-4000-8000-000000000001', 'e4e4e4e4-0000-4000-8000-000000000001',
   'a4a4a4a4-0000-4000-8000-000000000001', 'مالك', 'owner'),
  ('f4f4f4f4-0000-4000-8000-000000000002', 'e4e4e4e4-0000-4000-8000-000000000002',
   'a4a4a4a4-0000-4000-8000-000000000001', 'كاشير 1', 'cashier'),
  ('f4f4f4f4-0000-4000-8000-000000000003', 'e4e4e4e4-0000-4000-8000-000000000003',
   'a4a4a4a4-0000-4000-8000-000000000001', 'كاشير 2', 'cashier');

insert into public.products (id, shop_id, name, unit, price, sort) values
  ('b4b4b4b4-0000-4000-8000-000000000001', 'a4a4a4a4-0000-4000-8000-000000000001',
   'لحمة', 'kg', 10000, 1);

insert into public.customers (id, shop_id, name) values
  ('c4c4c4c4-0000-4000-8000-000000000001', 'a4a4a4a4-0000-4000-8000-000000000001', 'أحمد'),
  ('c4c4c4c4-0000-4000-8000-000000000002', 'a4a4a4a4-0000-4000-8000-000000000001', 'محمود');

-- فاتورة آجلة: 100 جنيه (20 نقدي، 80 آجل)، للكاشير 1 على جهاز A1.
insert into public.sales
  (id, shop_id, receipt_no, business_date, status, customer_id, owner_device_code,
   finalized_at, total, paid_cash, on_credit, rev, created_by)
values
  ('d4d4d4d4-0000-4000-8000-000000000001', 'a4a4a4a4-0000-4000-8000-000000000001', 'P4-1',
   current_date, 'final', 'c4c4c4c4-0000-4000-8000-000000000001', 'A1', now(),
   10000, 2000, 8000, 0, 'e4e4e4e4-0000-4000-8000-000000000002');

insert into public.sale_lines
  (id, shop_id, sale_id, product_id, name_snapshot, unit, qty, original_price_snapshot,
   price_snapshot, line_total)
values
  ('d4d4d4d4-0000-4000-8000-000000000011', 'a4a4a4a4-0000-4000-8000-000000000001',
   'd4d4d4d4-0000-4000-8000-000000000001', 'b4b4b4b4-0000-4000-8000-000000000001',
   'لحمة', 'kg', 1000, 10000, 10000, 10000);

insert into public.sale_payments
  (id, shop_id, sale_id, amount, kind, business_date, at, created_by)
values
  ('d4d4d4d4-0000-4000-8000-000000000021', 'a4a4a4a4-0000-4000-8000-000000000001',
   'd4d4d4d4-0000-4000-8000-000000000001', 2000, 'sale_cash', current_date, now(),
   'e4e4e4e4-0000-4000-8000-000000000002');

-- التحصيلات: القيد في الدفتر (القسم 2: التحصيل في الدفتر، النقدي في sale_payments).
insert into public.customer_ledger
  (id, shop_id, customer_id, amount, reason, ref_id, business_date, at, created_by)
values
  ('d4d4d4d4-0000-4000-8000-000000000031', 'a4a4a4a4-0000-4000-8000-000000000001',
   'c4c4c4c4-0000-4000-8000-000000000001', 8000, 'sale_credit',
   'd4d4d4d4-0000-4000-8000-000000000001', current_date, now(),
   'e4e4e4e4-0000-4000-8000-000000000002'),
  ('d4d4d4d4-0000-4000-8000-000000000032', 'a4a4a4a4-0000-4000-8000-000000000001',
   'c4c4c4c4-0000-4000-8000-000000000001', -5000, 'collection',
   'd4d4d4d4-0000-4000-8000-000000000099', current_date, now(),
   'e4e4e4e4-0000-4000-8000-000000000002');

-- ---------- الحالة 1: تعديل لتحت بعد تحصيل ----------
-- الرصيد قبل = 80 − 50 = 30. تعديل لـ50 (نقدي 20، آجل 30) → القيد −50 → −20.
set local role authenticated;
set local request.jwt.claims = '{"sub":"e4e4e4e4-0000-4000-8000-000000000002"}';
select is(
  (public.apply_operation(jsonb_build_object(
     'kind', 'edit_sale',
     'op_id', 'a4000000-0000-4000-8000-000000000001',
     'performed_at', now(),
     'sale_id', 'd4d4d4d4-0000-4000-8000-000000000001',
     'device_code', 'A1',
     'base_rev', 0,
     'base_snapshot', public.test_sale_base('d4d4d4d4-0000-4000-8000-000000000001'),
     'lines', jsonb_build_array(jsonb_build_object(
       'line_id', 'd4d4d4d4-0000-4000-8000-000000000011',
       'product_id', 'b4b4b4b4-0000-4000-8000-000000000001',
       'qty', 500, 'unit', 'kg', 'price', 10000, 'original_price', 10000,
       'removed', false)),
     'total', 5000,
     'paid_cash', 2000,
     'on_credit', 3000,
     'customer_id', 'c4c4c4c4-0000-4000-8000-000000000001',
     'settle', 'credit'
   ))->>'status'),
  'applied',
  'الحالة 1: تعديل لتحت بعد تحصيل → applied'
);

reset role;
select is(
  (select l.amount from public.customer_ledger l
   where l.customer_id = 'c4c4c4c4-0000-4000-8000-000000000001'
     and l.ref_id = 'a4000000-0000-4000-8000-000000000001'),
  -5000,
  'الحالة 1: القيد = R1 − R0 = −50'
);

select is(
  public.customer_balance('a4a4a4a4-0000-4000-8000-000000000001',
                          'c4c4c4c4-0000-4000-8000-000000000001'),
  -2000,
  'الحالة 1: الرصيد بعد = −20 (له 20)'
);

select is(
  (select count(*)::int from public.sale_payments p
   where p.sale_id = 'd4d4d4d4-0000-4000-8000-000000000001'
     and p.kind in ('edit_refund', 'edit_extra')),
  0,
  'الحالة 1: مفيش حركة نقدية (النقدي ما اتغيرش)'
);

select is(
  (select s.rev || '|' || s.total || '|' || s.paid_cash || '|' || s.on_credit
   from public.sales s where s.id = 'd4d4d4d4-0000-4000-8000-000000000001'),
  '1|5000|2000|3000',
  'الفاتورة اتحدثت وrev زاد'
);

select is(
  (select count(*)::int from public.entity_revisions r
   where r.entity_type = 'sale'
     and r.entity_id = 'd4d4d4d4-0000-4000-8000-000000000001'
     and r.op_id = 'a4000000-0000-4000-8000-000000000001'
     and r.action = 'edit'
     and r.before_json ? 'lines' and r.after_json ? 'lines'),
  -- (ل-17) `is()` على عدد بنص بيفشل حسب نسخة الإضافة؛ النص بيتحوّل صراحةً.
  '1'::int,
  'التعديل كتب entity_revisions بالسطور قبل وبعد'
);

-- ---------- الأساس القديم ----------
set local role authenticated;
set local request.jwt.claims = '{"sub":"e4e4e4e4-0000-4000-8000-000000000002"}';
select is(
  (public.apply_operation(jsonb_build_object(
     'kind', 'edit_sale',
     'op_id', 'a4000000-0000-4000-8000-000000000002',
     'performed_at', now(),
     'sale_id', 'd4d4d4d4-0000-4000-8000-000000000001',
     'device_code', 'A1',
     'base_rev', 1,
     'base_snapshot', jsonb_build_object(
       'rev', 0, 'total', 10000, 'paid_cash', 2000, 'on_credit', 8000,
       'customer_id', 'c4c4c4c4-0000-4000-8000-000000000001',
       'lines_digest', 'قديم'),
     'lines', jsonb_build_array(jsonb_build_object(
       'line_id', 'd4d4d4d4-0000-4000-8000-000000000011',
       'product_id', 'b4b4b4b4-0000-4000-8000-000000000001',
       'qty', 600, 'unit', 'kg', 'price', 10000, 'original_price', 10000,
       'removed', false)),
     'total', 6000, 'paid_cash', 2000, 'on_credit', 4000,
     'customer_id', 'c4c4c4c4-0000-4000-8000-000000000001'
   ))->>'reason'),
  'stale_base',
  'أساس قديم → مراجعة stale_base'
);

-- ---------- مفيش تغيير ----------
reset role;
select is(
  (public.apply_operation(jsonb_build_object(
     'kind', 'edit_sale',
     'op_id', 'a4000000-0000-4000-8000-000000000003',
     'performed_at', now(),
     'sale_id', 'd4d4d4d4-0000-4000-8000-000000000001',
     'device_code', 'A1',
     'base_rev', 1,
     'base_snapshot', public.test_sale_base('d4d4d4d4-0000-4000-8000-000000000001'),
     'lines', jsonb_build_array(jsonb_build_object(
       'line_id', 'd4d4d4d4-0000-4000-8000-000000000011',
       'product_id', 'b4b4b4b4-0000-4000-8000-000000000001',
       'qty', 500, 'unit', 'kg', 'price', 10000, 'original_price', 10000,
       'removed', false)),
     'total', 5000, 'paid_cash', 2000, 'on_credit', 3000,
     'customer_id', 'c4c4c4c4-0000-4000-8000-000000000001'
   ))->>'reason'),
  'no_change',
  'حفظ بدون تغيير → no_change'
);

-- ---------- الحالة 3: فرق نقدي + فائض ----------
-- فاتورة تانية: 100 (80 نقدي، 20 آجل)، تحصيل 20 → الرصيد 0.
reset role;
insert into public.sales
  (id, shop_id, receipt_no, business_date, status, customer_id, owner_device_code,
   finalized_at, total, paid_cash, on_credit, rev, created_by)
values
  ('d4d4d4d4-0000-4000-8000-000000000002', 'a4a4a4a4-0000-4000-8000-000000000001', 'P4-2',
   current_date, 'final', 'c4c4c4c4-0000-4000-8000-000000000001', 'A1', now(),
   10000, 8000, 2000, 0, 'e4e4e4e4-0000-4000-8000-000000000002');

insert into public.sale_lines
  (id, shop_id, sale_id, product_id, name_snapshot, unit, qty, original_price_snapshot,
   price_snapshot, line_total)
values
  ('d4d4d4d4-0000-4000-8000-000000000012', 'a4a4a4a4-0000-4000-8000-000000000001',
   'd4d4d4d4-0000-4000-8000-000000000002', 'b4b4b4b4-0000-4000-8000-000000000001',
   'لحمة', 'kg', 1000, 10000, 10000, 10000);

insert into public.customer_ledger
  (id, shop_id, customer_id, amount, reason, ref_id, business_date, at, created_by)
values
  ('d4d4d4d4-0000-4000-8000-000000000033', 'a4a4a4a4-0000-4000-8000-000000000001',
   'c4c4c4c4-0000-4000-8000-000000000001', 2000, 'sale_credit',
   'd4d4d4d4-0000-4000-8000-000000000002', current_date, now(),
   'e4e4e4e4-0000-4000-8000-000000000002'),
  ('d4d4d4d4-0000-4000-8000-000000000034', 'a4a4a4a4-0000-4000-8000-000000000001',
   'c4c4c4c4-0000-4000-8000-000000000001', -2000, 'collection',
   'd4d4d4d4-0000-4000-8000-000000000098', current_date, now(),
   'e4e4e4e4-0000-4000-8000-000000000002');

set local role authenticated;
set local request.jwt.claims = '{"sub":"e4e4e4e4-0000-4000-8000-000000000002"}';
select is(
  (public.apply_operation(jsonb_build_object(
     'kind', 'edit_sale',
     'op_id', 'a4000000-0000-4000-8000-000000000004',
     'performed_at', now(),
     'sale_id', 'd4d4d4d4-0000-4000-8000-000000000002',
     'device_code', 'A1',
     'base_rev', 0,
     'base_snapshot', public.test_sale_base('d4d4d4d4-0000-4000-8000-000000000002'),
     'lines', jsonb_build_array(jsonb_build_object(
       'line_id', 'd4d4d4d4-0000-4000-8000-000000000012',
       'product_id', 'b4b4b4b4-0000-4000-8000-000000000001',
       'qty', 600, 'unit', 'kg', 'price', 10000, 'original_price', 10000,
       'removed', false)),
     'total', 6000, 'paid_cash', 6000, 'on_credit', 0,
     'customer_id', 'c4c4c4c4-0000-4000-8000-000000000001',
     'settle', 'credit'
   ))->>'status'),
  'applied',
  'الحالة 3: تعديل بيقلل النقدي والآجل → applied'
);

reset role;
select is(
  (select p.amount from public.sale_payments p
   where p.sale_id = 'd4d4d4d4-0000-4000-8000-000000000002'
     and p.kind = 'edit_refund'),
  -2000,
  'الحالة 3: فرق النقدي اتسجل edit_refund −20'
);

select is(
  public.customer_balance('a4a4a4a4-0000-4000-8000-000000000001',
                          'c4c4c4c4-0000-4000-8000-000000000001'),
  -4000,
  'الحالة 3: الرصيد بقى −40 (20 من الحالة 1 + 20 من فرق النقدي)'
);

-- ---------- التسوية: رد الفائض ----------
set local role authenticated;
set local request.jwt.claims = '{"sub":"e4e4e4e4-0000-4000-8000-000000000001"}';
select is(
  (public.apply_operation(jsonb_build_object(
     'kind', 'void_sale',
     'op_id', 'a4000000-0000-4000-8000-000000000005',
     'performed_at', now(),
     'sale_id', 'd4d4d4d4-0000-4000-8000-000000000002',
     'device_code', 'A1',
     'base_rev', 1,
     'base_snapshot', public.test_sale_base('d4d4d4d4-0000-4000-8000-000000000002'),
     'settle', 'refund',
     'refund_amount', 4000
   ))->>'status'),
  'applied',
  'إلغاء فاتورة مع رد الفائض نقدي → applied'
);

reset role;
select is(
  (select p.amount from public.sale_payments p
   where p.sale_id = 'd4d4d4d4-0000-4000-8000-000000000002'
     and p.kind = 'customer_refund'),
  -4000,
  'رد الفائض اتسجل customer_refund −40'
);

select is(
  public.customer_balance('a4a4a4a4-0000-4000-8000-000000000001',
                          'c4c4c4c4-0000-4000-8000-000000000001'),
  0,
  'قيد الرد بيوصل الرصيد للصفر (الفائض اترد نقدي)'
);

select is(
  (select count(*)::int from public.customer_ledger l
   where l.customer_id = 'c4c4c4c4-0000-4000-8000-000000000001'
     and l.ref_id = 'a4000000-0000-4000-8000-000000000005'
     and l.amount = 4000),
  1,
  'قيد adjust موجب مساوي للفائض بنفس op_id'
);

-- ---------- إلغاء فاتورة ملغاة ----------
set local role authenticated;
set local request.jwt.claims = '{"sub":"e4e4e4e4-0000-4000-8000-000000000001"}';
select is(
  (public.apply_operation(jsonb_build_object(
     'kind', 'void_sale',
     'op_id', 'a4000000-0000-4000-8000-000000000006',
     'performed_at', now(),
     'sale_id', 'd4d4d4d4-0000-4000-8000-000000000002',
     'device_code', 'A1',
     'base_rev', 2,
     'base_snapshot', public.test_sale_base('d4d4d4d4-0000-4000-8000-000000000002'),
     'settle', 'credit'
   ))->>'reason'),
  'sale_already_void',
  'إلغاء فاتورة ملغاة → sale_already_void'
);

-- ---------- إلغاء تحصيل ----------
select is(
  (public.apply_operation(jsonb_build_object(
     'kind', 'void_collection',
     'op_id', 'a4000000-0000-4000-8000-000000000007',
     'performed_at', now(),
     'entry_id', 'd4d4d4d4-0000-4000-8000-000000000032',
     'device_code', 'A1'
   ))->>'status'),
  'applied',
  'إلغاء تحصيل → applied'
);

reset role;
select is(
  (select l.amount || '|' || l.reason from public.customer_ledger l
   where l.reversed_ref_id = 'd4d4d4d4-0000-4000-8000-000000000032'),
  '5000|collection_void',
  'قيد الإلغاء = +50 بـcollection_void'
);

select is(
  (select public.apply_operation(jsonb_build_object(
     'kind', 'void_collection',
     'op_id', 'a4000000-0000-4000-8000-000000000008',
     'performed_at', now(),
     'entry_id', 'd4d4d4d4-0000-4000-8000-000000000032',
     'device_code', 'A1'
   ))->>'reason'),
  'collection_already_void',
  'إلغاء تحصيل مرتين → collection_already_void'
);

select is(
  (select public.apply_operation(jsonb_build_object(
     'kind', 'void_collection',
     'op_id', 'a4000000-0000-4000-8000-000000000009',
     'performed_at', now(),
     'entry_id', 'd4d4d4d4-0000-4000-8000-000000000031',
     'device_code', 'A1'
   ))->>'reason'),
  'collection_not_collection',
  'إلغاء قيد مش تحصيل → collection_not_collection'
);

-- ---------- تغيير العميل (الحالة 5) ----------
select is(
  (public.apply_operation(jsonb_build_object(
     'kind', 'change_customer',
     'op_id', 'a4000000-0000-4000-8000-00000000000a',
     'performed_at', now(),
     'sale_id', 'd4d4d4d4-0000-4000-8000-000000000001',
     'device_code', 'A1',
     'base_rev', 1,
     'base_snapshot', public.test_sale_base('d4d4d4d4-0000-4000-8000-000000000001'),
     'customer_id', 'c4c4c4c4-0000-4000-8000-000000000002',
     'settle', 'credit'
   ))->>'status'),
  'applied',
  'تغيير عميل الفاتورة → applied'
);

reset role;
select is(
  (select string_agg(l.amount::text, ',' order by l.customer_id)
   from public.customer_ledger l
   where l.ref_id = 'a4000000-0000-4000-8000-00000000000a'),
  '-3000,3000',
  'الحالة 5: −R0 على القديم و+R0 على الجديد'
);

select is(
  (select s.customer_id from public.sales s
   where s.id = 'd4d4d4d4-0000-4000-8000-000000000001'),
  'c4c4c4c4-0000-4000-8000-000000000002'::uuid,
  'الفاتورة بقت على العميل الجديد'
);

-- ---------- مصفوفة الصلاحيات ----------
-- كاشير 2 بصلاحية fix_weight بس.
reset role;
update public.cashier_permissions set allowed = false
where shop_id = 'a4a4a4a4-0000-4000-8000-000000000001'
  and action in ('fix_price', 'edit_saved_sale_items', 'change_customer_or_payment',
                 'change_customer', 'void_collection', 'refund_customer_credit',
                 'void_sale');
update public.cashier_permissions set allowed = true
where shop_id = 'a4a4a4a4-0000-4000-8000-000000000001' and action = 'fix_weight';

-- فاتورة كاشير 2 (على جهازه هو).
insert into public.sales
  (id, shop_id, receipt_no, business_date, status, customer_id, owner_device_code,
   finalized_at, total, paid_cash, on_credit, rev, created_by)
values
  ('d4d4d4d4-0000-4000-8000-000000000003', 'a4a4a4a4-0000-4000-8000-000000000001', 'P4-3',
   current_date, 'final', 'c4c4c4c4-0000-4000-8000-000000000001', 'B1', now(),
   10000, 0, 10000, 0, 'e4e4e4e4-0000-4000-8000-000000000003');

insert into public.sale_lines
  (id, shop_id, sale_id, product_id, name_snapshot, unit, qty, original_price_snapshot,
   price_snapshot, line_total)
values
  ('d4d4d4d4-0000-4000-8000-000000000013', 'a4a4a4a4-0000-4000-8000-000000000001',
   'd4d4d4d4-0000-4000-8000-000000000003', 'b4b4b4b4-0000-4000-8000-000000000001',
   'لحمة', 'kg', 1000, 10000, 10000, 10000);

insert into public.customer_ledger
  (id, shop_id, customer_id, amount, reason, ref_id, business_date, at, created_by)
values
  ('d4d4d4d4-0000-4000-8000-000000000035', 'a4a4a4a4-0000-4000-8000-000000000001',
   'c4c4c4c4-0000-4000-8000-000000000001', 10000, 'sale_credit',
   'd4d4d4d4-0000-4000-8000-000000000003', current_date, now(),
   'e4e4e4e4-0000-4000-8000-000000000003');

set local role authenticated;
set local request.jwt.claims = '{"sub":"e4e4e4e4-0000-4000-8000-000000000003"}';
select is(
  (public.apply_operation(jsonb_build_object(
     'kind', 'edit_sale',
     'op_id', 'a4000000-0000-4000-8000-00000000000b',
     'performed_at', now(),
     'sale_id', 'd4d4d4d4-0000-4000-8000-000000000003',
     'device_code', 'B1',
     'base_rev', 0,
     'base_snapshot', public.test_sale_base('d4d4d4d4-0000-4000-8000-000000000003'),
     'lines', jsonb_build_array(jsonb_build_object(
       'line_id', 'd4d4d4d4-0000-4000-8000-000000000013',
       'product_id', 'b4b4b4b4-0000-4000-8000-000000000001',
       'qty', 1500, 'unit', 'kg', 'price', 10000, 'original_price', 10000,
       'removed', false)),
     'total', 15000, 'paid_cash', 0, 'on_credit', 15000,
     'customer_id', 'c4c4c4c4-0000-4000-8000-000000000001',
     'settle', 'credit'
   ))->>'status'),
  'applied',
  'كاشير بـfix_weight يعدّل الكمية → applied (الدفع مش تغيير مستقل)'
);

reset role;
select is(
  (select l.amount from public.customer_ledger l
   where l.ref_id = 'a4000000-0000-4000-8000-00000000000b'),
  5000,
  'تعديل الكمية زوّد الدين بقيمة الفرق (50)'
);

set local role authenticated;
set local request.jwt.claims = '{"sub":"e4e4e4e4-0000-4000-8000-000000000003"}';
select is(
  (public.apply_operation(jsonb_build_object(
     'kind', 'edit_sale',
     'op_id', 'a4000000-0000-4000-8000-00000000000c',
     'performed_at', now(),
     'sale_id', 'd4d4d4d4-0000-4000-8000-000000000003',
     'device_code', 'B1',
     'base_rev', 1,
     'base_snapshot', public.test_sale_base('d4d4d4d4-0000-4000-8000-000000000003'),
     'lines', jsonb_build_array(jsonb_build_object(
       'line_id', 'd4d4d4d4-0000-4000-8000-000000000013',
       'product_id', 'b4b4b4b4-0000-4000-8000-000000000001',
       'qty', 1500, 'unit', 'kg', 'price', 12000, 'original_price', 10000,
       'removed', false)),
     'total', 18000, 'paid_cash', 0, 'on_credit', 18000,
     'customer_id', 'c4c4c4c4-0000-4000-8000-000000000001',
     'settle', 'credit'
   ))->>'reason'),
  'permission_denied',
  'تغيير سعر من غير fix_price → permission_denied'
);

select is(
  (public.apply_operation(jsonb_build_object(
     'kind', 'edit_sale',
     'op_id', 'a4000000-0000-4000-8000-00000000000d',
     'performed_at', now(),
     'sale_id', 'd4d4d4d4-0000-4000-8000-000000000001',
     'device_code', 'B1',
     'base_rev', 2,
     'base_snapshot', public.test_sale_base('d4d4d4d4-0000-4000-8000-000000000001'),
     'lines', jsonb_build_array(jsonb_build_object(
       'line_id', 'd4d4d4d4-0000-4000-8000-000000000011',
       'product_id', 'b4b4b4b4-0000-4000-8000-000000000001',
       'qty', 500, 'unit', 'kg', 'price', 10000, 'original_price', 10000,
       'removed', false)),
     'total', 5000, 'paid_cash', 2000, 'on_credit', 3000,
     'customer_id', 'c4c4c4c4-0000-4000-8000-000000000002',
     'settle', 'credit'
   ))->>'reason'),
  'not_sale_owner',
  'كاشير على فاتورة زميله → not_sale_owner'
);

-- ---------- المهلة ----------
reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub":"e4e4e4e4-0000-4000-8000-000000000001"}';
select public.apply_operation(jsonb_build_object(
  'kind', 'update_setting', 'op_id', 'a4000000-0000-4000-8000-00000000000e',
  'key', 'cashier_undo_minutes', 'value', jsonb_build_object('minutes', 1)
));

set local role authenticated;
set local request.jwt.claims = '{"sub":"e4e4e4e4-0000-4000-8000-000000000003"}';
select is(
  (public.apply_operation(jsonb_build_object(
     'kind', 'edit_sale',
     'op_id', 'a4000000-0000-4000-8000-00000000000f',
     'performed_at', now() + interval '10 minutes',
     'sale_id', 'd4d4d4d4-0000-4000-8000-000000000003',
     'device_code', 'B1',
     'base_rev', 1,
     'base_snapshot', public.test_sale_base('d4d4d4d4-0000-4000-8000-000000000003'),
     'lines', jsonb_build_array(jsonb_build_object(
       'line_id', 'd4d4d4d4-0000-4000-8000-000000000013',
       'product_id', 'b4b4b4b4-0000-4000-8000-000000000001',
       'qty', 1600, 'unit', 'kg', 'price', 10000, 'original_price', 10000,
       'removed', false)),
     'total', 16000, 'paid_cash', 0, 'on_credit', 16000,
     'customer_id', 'c4c4c4c4-0000-4000-8000-000000000001',
     'settle', 'credit'
   ))->>'reason'),
  'past_window',
  'كاشير بعد المهلة → past_window رفض'
);

-- فاتورة قديمة (اتثبتت من ساعتين) بمهلة 60 دقيقة: اتعملت جوه ووصلت بعدها.
reset role;
insert into public.sales
  (id, shop_id, receipt_no, business_date, status, customer_id, owner_device_code,
   finalized_at, total, paid_cash, on_credit, rev, created_by)
values
  ('d4d4d4d4-0000-4000-8000-000000000004', 'a4a4a4a4-0000-4000-8000-000000000001', 'P4-4',
   current_date, 'final', 'c4c4c4c4-0000-4000-8000-000000000001', 'B1',
   now() - interval '2 hours', 10000, 0, 10000, 0, 'e4e4e4e4-0000-4000-8000-000000000003');

insert into public.sale_lines
  (id, shop_id, sale_id, product_id, name_snapshot, unit, qty, original_price_snapshot,
   price_snapshot, line_total)
values
  ('d4d4d4d4-0000-4000-8000-000000000014', 'a4a4a4a4-0000-4000-8000-000000000001',
   'd4d4d4d4-0000-4000-8000-000000000004', 'b4b4b4b4-0000-4000-8000-000000000001',
   'لحمة', 'kg', 1000, 10000, 10000, 10000);

insert into public.customer_ledger
  (id, shop_id, customer_id, amount, reason, ref_id, business_date, at, created_by)
values
  ('d4d4d4d4-0000-4000-8000-000000000036', 'a4a4a4a4-0000-4000-8000-000000000001',
   'c4c4c4c4-0000-4000-8000-000000000001', 10000, 'sale_credit',
   'd4d4d4d4-0000-4000-8000-000000000004', current_date, now(),
   'e4e4e4e4-0000-4000-8000-000000000003');

-- (ل-1) التغيير بيسري على العمليات اللي performed_at بتاعها بعده بس (بند 1)،
-- فسجل الإعداد بيتزرع من 10 أيام قبل حالة late_arrival اللي تحت: من غير كده
-- العملية اللي اتعملت قبل التغيير بترجع للافتراضي 1440.
alter table public.settings disable trigger settings_undo_window_value;
insert into public.settings (id, shop_id, key, value)
values (
  gen_random_uuid(), 'a4a4a4a4-0000-4000-8000-000000000001', 'cashier_undo_minutes',
  jsonb_build_object(
    'minutes', 60,
    'at', now() - interval '10 days',
    'history', jsonb_build_array(jsonb_build_object(
      'minutes', 60, 'from', now() - interval '10 days', 'to', now()
    ))
  )
)
on conflict (shop_id, key) do update set value = excluded.value;
alter table public.settings enable trigger settings_undo_window_value;

set local request.jwt.claims = '{"sub":"e4e4e4e4-0000-4000-8000-000000000001"}';
select public.apply_operation(jsonb_build_object(
  'kind', 'update_setting', 'op_id', 'a4000000-0000-4000-8000-000000000010',
  'key', 'cashier_undo_minutes', 'value', jsonb_build_object('minutes', 60)
));

set local role authenticated;
set local request.jwt.claims = '{"sub":"e4e4e4e4-0000-4000-8000-000000000003"}';
select is(
  (public.apply_operation(jsonb_build_object(
     'kind', 'edit_sale',
     'op_id', 'a4000000-0000-4000-8000-000000000011',
     'performed_at', now() - interval '90 minutes',
     'sale_id', 'd4d4d4d4-0000-4000-8000-000000000004',
     'device_code', 'B1',
     'base_rev', 0,
     'base_snapshot', public.test_sale_base('d4d4d4d4-0000-4000-8000-000000000004'),
     'lines', jsonb_build_array(jsonb_build_object(
       'line_id', 'd4d4d4d4-0000-4000-8000-000000000014',
       'product_id', 'b4b4b4b4-0000-4000-8000-000000000001',
       'qty', 1100, 'unit', 'kg', 'price', 10000, 'original_price', 10000,
       'removed', false)),
     'total', 11000, 'paid_cash', 0, 'on_credit', 11000,
     'customer_id', 'c4c4c4c4-0000-4000-8000-000000000001',
     'settle', 'credit'
   ))->>'reason'),
  'late_arrival',
  'اتعملت جوه المهلة ووصلت بعدها → late_arrival مراجعة'
);

-- ---------- المسامحة (بند 11) ----------
reset role;
select is(
  (select public.apply_operation(jsonb_build_object(
     'kind', 'forgive_customer_debt',
     'op_id', 'a4000000-0000-4000-8000-000000000012',
     'performed_at', now(),
     'customer_id', 'c4c4c4c4-0000-4000-8000-000000000001',
     'amount', 2000,
     'reason', 'خطأ في الحساب',
     'device_code', 'A1'
   ))->>'reason'),
  'permission_denied',
  'الكاشير ممنوع من المسامحة على السيرفر'
);

set local role authenticated;
set local request.jwt.claims = '{"sub":"e4e4e4e4-0000-4000-8000-000000000001"}';
select is(
  (public.apply_operation(jsonb_build_object(
     'kind', 'forgive_customer_debt',
     'op_id', 'a4000000-0000-4000-8000-000000000013',
     'performed_at', now(),
     'customer_id', 'c4c4c4c4-0000-4000-8000-000000000001',
     'amount', 2000,
     'reason', 'خطأ في الحساب',
     'device_code', 'A1'
   ))->>'status'),
  'applied',
  'المالك بيسامح 20 من الدين'
);

reset role;
select is(
  (select l.amount from public.customer_ledger l
   where l.ref_id = 'a4000000-0000-4000-8000-000000000013'),
  -2000,
  'المسامحة قيد سالب −20'
);

select is(
  (select public.apply_operation(jsonb_build_object(
     'kind', 'forgive_customer_debt',
     'op_id', 'a4000000-0000-4000-8000-000000000014',
     'performed_at', now(),
     'customer_id', 'c4c4c4c4-0000-4000-8000-000000000001',
     'amount', 100000,
     'reason', 'مسامحة أكبر من الدين',
     'device_code', 'A1'
   ))->>'reason'),
  'amount_exceeds_balance',
  'مسامحة أكبر من الدين مرفوضة'
);

select is(
  (select public.apply_operation(jsonb_build_object(
     'kind', 'forgive_customer_debt',
     'op_id', 'a4000000-0000-4000-8000-000000000015',
     'performed_at', now(),
     'customer_id', 'c4c4c4c4-0000-4000-8000-000000000001',
     'amount', 100,
     'device_code', 'A1'
   ))->>'reason'),
  'reason_required',
  'مسامحة بلا سبب مرفوضة'
);

-- ---------- الاعتماديات ----------
select is(
  (select public.apply_operation(jsonb_build_object(
     'kind', 'forgive_customer_debt',
     'op_id', 'a4000000-0000-4000-8000-000000000016',
     'performed_at', now(),
     'customer_id', 'c4c4c4c4-0000-4000-8000-000000000001',
     'amount', 100,
     'reason', 'على أساس عملية لسه',
     'device_code', 'A1',
     'depends_on', jsonb_build_array('a4000000-0000-4000-8000-0000000000ff')
   ))->>'reason'),
  'dependency_pending',
  'عملية على أساس عملية غير منطبقة → dependency_pending'
);

-- ---------- إعادة الإرسال ----------
select is(
  (select public.apply_operation(jsonb_build_object(
     'kind', 'forgive_customer_debt',
     'op_id', 'a4000000-0000-4000-8000-000000000013',
     'performed_at', now(),
     'customer_id', 'c4c4c4c4-0000-4000-8000-000000000001',
     'amount', 2000,
     'reason', 'خطأ في الحساب',
     'device_code', 'A1'
   ))->>'reason'),
  'already_applied',
  'إعادة إرسال نفس op_id → already_applied (مفيش تنفيذ تاني)'
);

select * from finish();
rollback;

-- حذف عميل بلا حركة (0092): البوابة نفسها، بالدور الحقيقي.
--
-- الملف مستقل بمحله ومستخدميه عمدًا (زي phase4_undo_window): مفيش op_id مشترك
-- ولا حالة من ملف تاني بتغيّر النتيجة.
begin;
set search_path = public, extensions;
select plan(10);

insert into public.shops (id, name) values
  ('c9c9c9c9-0000-4000-8000-000000000001', 'shop-delete-customer');

insert into auth.users (id, email) values
  ('e9e9e9e9-0000-4000-8000-000000000001', 'del-owner@test.local'),
  ('e9e9e9e9-0000-4000-8000-000000000002', 'del-cash@test.local');

insert into public.shop_members (id, user_id, shop_id, display_name, role) values
  ('f9f9f9f9-0000-4000-8000-000000000001', 'e9e9e9e9-0000-4000-8000-000000000001',
   'c9c9c9c9-0000-4000-8000-000000000001', 'مالك', 'owner'),
  ('f9f9f9f9-0000-4000-8000-000000000002', 'e9e9e9e9-0000-4000-8000-000000000002',
   'c9c9c9c9-0000-4000-8000-000000000001', 'كاشير', 'cashier');

-- تلات عملاء: واحد نضيف، وواحد عليه فاتورة، وواحد عليه قيد في الدفتر.
insert into public.customers (id, shop_id, name) values
  ('d9d9d9d9-0000-4000-8000-000000000001', 'c9c9c9c9-0000-4000-8000-000000000001', 'عميل نضيف'),
  ('d9d9d9d9-0000-4000-8000-000000000002', 'c9c9c9c9-0000-4000-8000-000000000001', 'عميل عليه فاتورة'),
  ('d9d9d9d9-0000-4000-8000-000000000003', 'c9c9c9c9-0000-4000-8000-000000000001', 'عميل عليه قيد');

insert into public.sales
  (id, shop_id, receipt_no, business_date, status, customer_id, total, on_credit)
values
  ('d9d9d9d9-0000-4000-8000-000000000011', 'c9c9c9c9-0000-4000-8000-000000000001',
   'DEL-1', current_date, 'final', 'd9d9d9d9-0000-4000-8000-000000000002', 5000, 5000);

insert into public.customer_ledger
  (id, shop_id, customer_id, amount, reason, business_date, at)
values
  ('d9d9d9d9-0000-4000-8000-000000000021', 'c9c9c9c9-0000-4000-8000-000000000001',
   'd9d9d9d9-0000-4000-8000-000000000003', 5000, 'adjust', current_date, now());

-- (1) الكاشير: الحذف مالك بس.
set local role authenticated;
set local request.jwt.claims = '{"sub":"e9e9e9e9-0000-4000-8000-000000000002"}';
select is(
  public.apply_operation(jsonb_build_object(
    'kind', 'delete_customer',
    'op_id', 'a9a9a9a9-0000-4000-8000-000000000001',
    'performed_at', now(),
    'customer_id', 'd9d9d9d9-0000-4000-8000-000000000001'
  ))->>'reason',
  'owner_only',
  'كاشير بيحذف عميل → owner_only'
);
reset role;

set local role authenticated;
set local request.jwt.claims = '{"sub":"e9e9e9e9-0000-4000-8000-000000000001"}';

-- (2) المالك: عميل عليه فاتورة → مرفوض.
select is(
  public.apply_operation(jsonb_build_object(
    'kind', 'delete_customer',
    'op_id', 'a9a9a9a9-0000-4000-8000-000000000002',
    'performed_at', now(),
    'customer_id', 'd9d9d9d9-0000-4000-8000-000000000002'
  ))->>'reason',
  'customer_has_activity',
  'عميل عليه فاتورة → customer_has_activity'
);

-- (3) والصف لسه في مكانه.
select is(
  (select count(*)::int from public.customers c
   where c.id = 'd9d9d9d9-0000-4000-8000-000000000002'),
  1,
  'العميل اللي عليه فاتورة ما اتمسحش'
);

-- (4) المالك: عميل عليه قيد في الدفتر → مرفوض.
select is(
  public.apply_operation(jsonb_build_object(
    'kind', 'delete_customer',
    'op_id', 'a9a9a9a9-0000-4000-8000-000000000003',
    'performed_at', now(),
    'customer_id', 'd9d9d9d9-0000-4000-8000-000000000003'
  ))->>'reason',
  'customer_has_activity',
  'عميل عليه قيد في الدفتر → customer_has_activity'
);

-- (5) والصف لسه في مكانه.
select is(
  (select count(*)::int from public.customers c
   where c.id = 'd9d9d9d9-0000-4000-8000-000000000003'),
  1,
  'العميل اللي عليه قيد ما اتمسحش'
);

-- (6) المالك: عميل نضيف → اتحذف.
select is(
  public.apply_operation(jsonb_build_object(
    'kind', 'delete_customer',
    'op_id', 'a9a9a9a9-0000-4000-8000-000000000004',
    'performed_at', now(),
    'customer_id', 'd9d9d9d9-0000-4000-8000-000000000001'
  ))->>'status',
  'applied',
  'عميل نضيف → applied'
);

-- (7) الصف اختفى.
select is(
  (select count(*)::int from public.customers c
   where c.id = 'd9d9d9d9-0000-4000-8000-000000000001'),
  0,
  'العميل النضيف اتمسح'
);

-- (8) والحذف مسجّل في سجل العمليات بمدى المالك.
select is(
  (select count(*)::int from public.op_log l
   where l.kind = 'delete_customer'
     and l.ref_id = 'd9d9d9d9-0000-4000-8000-000000000001'
     and l.scope = 'owner'),
  1,
  'الحذف اتكتب في op_log بمدى owner'
);

-- (9) إعادة إرسال نفس العملية ما بتحذفش تاني وترجّع حالتها.
select is(
  public.apply_operation(jsonb_build_object(
    'kind', 'delete_customer',
    'op_id', 'a9a9a9a9-0000-4000-8000-000000000004',
    'performed_at', now(),
    'customer_id', 'd9d9d9d9-0000-4000-8000-000000000001'
  ))->>'reason',
  'already_applied',
  'إعادة الإرسال → already_applied'
);

-- (10) عميل مش موجود في المحل → customer_not_found.
select is(
  public.apply_operation(jsonb_build_object(
    'kind', 'delete_customer',
    'op_id', 'a9a9a9a9-0000-4000-8000-000000000005',
    'performed_at', now(),
    'customer_id', 'd9d9d9d9-0000-4000-8000-0000000000ff'
  ))->>'reason',
  'customer_not_found',
  'عميل مش موجود → customer_not_found'
);

reset role;

select * from finish();
rollback;

-- المرحلة 5 (بند 1–5): عقد المشتريات والموردين والمصروفات والهالك.
--
-- بيقيس اللي في 0055–0064: مجموعة القبول بالأرقام (القسم 4 من الخطة)،
-- والأنواع الـ18 (نجاح + رفض بسببه + الملكية)، و`rev_conflict`، والافتتاحي مرة
-- واحدة، والتصحيح بسقف، والإلغاء مرة واحدة.
begin;
set search_path = public, extensions;
select plan(75);

-- ---------- التجهيز ----------
insert into public.shops (id, name) values
  ('a5555555-5555-4555-8555-555555555555', 'shop-p5');

insert into auth.users (id, email) values
  ('d5555555-0000-4000-8000-000000000001', 'p5-owner@test.local'),
  ('d5555555-0000-4000-8000-000000000002', 'p5-cashier@test.local'),
  ('d5555555-0000-4000-8000-000000000003', 'p5-nogrant@test.local');

insert into public.shop_members (id, user_id, shop_id, display_name, role) values
  ('e5555555-0000-4000-8000-000000000001', 'd5555555-0000-4000-8000-000000000001',
   'a5555555-5555-4555-8555-555555555555', 'مالك', 'owner'),
  ('e5555555-0000-4000-8000-000000000002', 'd5555555-0000-4000-8000-000000000002',
   'a5555555-5555-4555-8555-555555555555', 'كاشير ممنوح', 'cashier'),
  ('e5555555-0000-4000-8000-000000000003', 'd5555555-0000-4000-8000-000000000003',
   'a5555555-5555-4555-8555-555555555555', 'كاشير بلا منح', 'cashier');

-- الكاشير الممنوح: الموردين والمشتريات والمصروفات والأصناف.
update public.cashier_permissions
   set allowed = true
 where shop_id = 'a5555555-5555-4555-8555-555555555555'
   and action in ('manage_suppliers_purchases', 'manage_expenses', 'manage_products');

insert into public.products (id, shop_id, name, unit, price, sort) values
  ('c5555555-0000-4000-8000-000000000001', 'a5555555-5555-4555-8555-555555555555',
   'فراخ', 'kg', 9000, 1);

-- بذر فئات المصروفات بيتعمل مع إنشاء المحل (0055).
select is(
  (select count(*)::int from public.expense_categories
    where shop_id = 'a5555555-5555-4555-8555-555555555555'),
  5,
  'بذر فئات المصروفات الخمسة اتعمل مع المحل'
);

-- ---------- 1. مورد وشراء آجل 1719 ودفعة 719 ----------
set local role authenticated;
set local request.jwt.claims = '{"sub":"d5555555-0000-4000-8000-000000000001"}';

select is(
  (public.apply_operation(jsonb_build_object(
     'kind', 'create_supplier', 'op_id', 'f0000000-0000-4000-8000-000000000001',
     'supplier_id', 'a1000000-0000-4000-8000-000000000001',
     'name', ' مورد الفراخ ', 'phone', null, 'note', null)))->>'status',
  'applied',
  'المالك يضيف مورد → applied'
);

select is(
  (public.apply_operation(jsonb_build_object(
     'kind', 'record_purchase', 'op_id', 'f0000000-0000-4000-8000-000000000002',
     'purchase_id', 'a2000000-0000-4000-8000-000000000001',
     'supplier_id', 'a1000000-0000-4000-8000-000000000001',
     'business_date', '2026-12-24', 'heads', 20, 'net_grams', 15000,
     'price_per_kg', 11000, 'total', 171900, 'paid', 71900,
     'payment_id', 'a3000000-0000-4000-8000-000000000001', 'note', null)))->>'status',
  'applied',
  'شراء آجل 1719 ودفعة 719 → applied'
);

reset role;
-- 3. المستحق 1000 وصافي المدفوع 719.
select is(
  (select sum(amount)::int from public.supplier_ledger
    where supplier_id = 'a1000000-0000-4000-8000-000000000001'),
  100000,
  'المستحق بعد شراء 1719 ودفع 719 = 1000'
);
select is(
  (select sum(case when direction = 'out' then amount else -amount end)::int
     from public.supplier_payments
    where supplier_id = 'a1000000-0000-4000-8000-000000000001'),
  71900,
  'صافي المدفوع = 719'
);

-- ---------- 2. دفعة 500 ثم إلغاء الشراء بـrefund ----------
set local role authenticated;
set local request.jwt.claims = '{"sub":"d5555555-0000-4000-8000-000000000001"}';
select is(
  (public.apply_operation(jsonb_build_object(
     'kind', 'record_supplier_payment', 'op_id', 'f0000000-0000-4000-8000-000000000003',
     'payment_id', 'a3000000-0000-4000-8000-000000000002',
     'supplier_id', 'a1000000-0000-4000-8000-000000000001',
     'purchase_id', 'a2000000-0000-4000-8000-000000000001',
     'amount', 50000, 'business_date', '2026-12-24', 'note', null)))->>'status',
  'applied',
  'دفعة 500 → applied'
);
reset role;
select is(
  (select sum(amount)::int from public.supplier_ledger
    where supplier_id = 'a1000000-0000-4000-8000-000000000001'),
  50000,
  'المستحق بعد الدفعة التانية = 500'
);

set local role authenticated;
set local request.jwt.claims = '{"sub":"d5555555-0000-4000-8000-000000000001"}';
select is(
  (public.apply_operation(jsonb_build_object(
     'kind', 'void_purchase', 'op_id', 'f0000000-0000-4000-8000-000000000004',
     'purchase_id', 'a2000000-0000-4000-8000-000000000001', 'base_rev', 0,
     'settle', 'refund', 'refund_amount', null, 'reason', 'غلط في الوزن')))->>'status',
  'applied',
  'إلغاء الشراء مع رجوع نقدي → applied'
);
reset role;
select is(
  (select sum(amount)::int from public.supplier_ledger
    where supplier_id = 'a1000000-0000-4000-8000-000000000001'),
  0,
  'بعد الإلغاء بـrefund: المستحق صفر'
);
select is(
  (select sum(amount)::int from public.supplier_payments
    where supplier_id = 'a1000000-0000-4000-8000-000000000001'
      and kind = 'purchase_refund'),
  121900,
  'الرجوع النقدي = 1219 (كل المدفوع)'
);

-- ---------- 3. نفس الحالة بـcredit ----------
insert into public.purchases
  (id, shop_id, supplier_id, bought_at, business_date, total, paid, status, created_by)
values
  ('a2000000-0000-4000-8000-000000000002', 'a5555555-5555-4555-8555-555555555555',
   'a1000000-0000-4000-8000-000000000001', now(), '2026-12-24', 171900, 71900, 'final',
   'd5555555-0000-4000-8000-000000000001');
insert into public.supplier_ledger
  (id, shop_id, supplier_id, amount, reason, ref_id, business_date, at, created_by)
values
  (gen_random_uuid(), 'a5555555-5555-4555-8555-555555555555',
   'a1000000-0000-4000-8000-000000000001', 171900, 'purchase_credit',
   'a2000000-0000-4000-8000-000000000002', '2026-12-24', now(),
   'd5555555-0000-4000-8000-000000000001'),
  (gen_random_uuid(), 'a5555555-5555-4555-8555-555555555555',
   'a1000000-0000-4000-8000-000000000001', -71900, 'payment',
   'a3000000-0000-4000-8000-000000000003', '2026-12-24', now(),
   'd5555555-0000-4000-8000-000000000001'),
  (gen_random_uuid(), 'a5555555-5555-4555-8555-555555555555',
   'a1000000-0000-4000-8000-000000000001', -50000, 'payment',
   'a3000000-0000-4000-8000-000000000006', '2026-12-24', now(),
   'd5555555-0000-4000-8000-000000000001');
insert into public.supplier_payments
  (id, shop_id, supplier_id, purchase_id, kind, direction, amount, business_date, created_by)
values
  ('a3000000-0000-4000-8000-000000000003', 'a5555555-5555-4555-8555-555555555555',
   'a1000000-0000-4000-8000-000000000001', 'a2000000-0000-4000-8000-000000000002',
   'payment', 'out', 71900, '2026-12-24', 'd5555555-0000-4000-8000-000000000001'),
  ('a3000000-0000-4000-8000-000000000006', 'a5555555-5555-4555-8555-555555555555',
   'a1000000-0000-4000-8000-000000000001', 'a2000000-0000-4000-8000-000000000002',
   'payment', 'out', 50000, '2026-12-24', 'd5555555-0000-4000-8000-000000000001');

set local role authenticated;
set local request.jwt.claims = '{"sub":"d5555555-0000-4000-8000-000000000001"}';
select is(
  (public.apply_operation(jsonb_build_object(
     'kind', 'void_purchase', 'op_id', 'f0000000-0000-4000-8000-000000000005',
     'purchase_id', 'a2000000-0000-4000-8000-000000000002', 'base_rev', 0,
     'settle', 'credit', 'refund_amount', null, 'reason', 'تصحيح')))->>'status',
  'applied',
  'إلغاء الشراء كرصيد لينا → applied'
);
reset role;
select is(
  (select sum(amount)::int from public.supplier_ledger
    where supplier_id = 'a1000000-0000-4000-8000-000000000001'),
  -121900,
  'بعد الإلغاء بـcredit: المستحق -1219 (لينا عنده)'
);

-- ---------- 4. تعديل الإجمالي لـ2000 ----------
insert into public.purchases
  (id, shop_id, supplier_id, bought_at, business_date, total, paid, status, created_by)
values
  ('a2000000-0000-4000-8000-000000000003', 'a5555555-5555-4555-8555-555555555555',
   'a1000000-0000-4000-8000-000000000001', now(), '2026-12-24', 171900, 71900, 'final',
   'd5555555-0000-4000-8000-000000000001');
insert into public.supplier_ledger
  (id, shop_id, supplier_id, amount, reason, ref_id, business_date, at, created_by)
values
  (gen_random_uuid(), 'a5555555-5555-4555-8555-555555555555',
   'a1000000-0000-4000-8000-000000000001', 171900, 'purchase_credit',
   'a2000000-0000-4000-8000-000000000003', '2026-12-24', now(),
   'd5555555-0000-4000-8000-000000000001'),
  (gen_random_uuid(), 'a5555555-5555-4555-8555-555555555555',
   'a1000000-0000-4000-8000-000000000001', -71900, 'payment',
   'a3000000-0000-4000-8000-000000000004', '2026-12-24', now(),
   'd5555555-0000-4000-8000-000000000001');

set local role authenticated;
set local request.jwt.claims = '{"sub":"d5555555-0000-4000-8000-000000000001"}';
select is(
  (public.apply_operation(jsonb_build_object(
     'kind', 'edit_purchase', 'op_id', 'f0000000-0000-4000-8000-000000000006',
     'purchase_id', 'a2000000-0000-4000-8000-000000000003', 'base_rev', 0,
     'supplier_id', null, 'heads', null, 'net_grams', null, 'price_per_kg', null,
     'total', 200000, 'settle', null, 'refund_amount', null, 'reason', 'السعر زاد')))->>'status',
  'applied',
  'تعديل الإجمالي لـ2000 → applied'
);
reset role;
select is(
  (select total from public.purchases where id = 'a2000000-0000-4000-8000-000000000003'),
  200000,
  'الإجمالي بقى 2000'
);
select is(
  (select amount from public.supplier_ledger
    where supplier_id = 'a1000000-0000-4000-8000-000000000001'
      and ref_id = 'a2000000-0000-4000-8000-000000000003'
      and reason = 'purchase_adjust'),
  28100,
  'قيد التعديل = +281 (الفرق بين 1719 و2000)'
);
select is(
  (select count(*)::int from public.entity_revisions
    where entity_id = 'a2000000-0000-4000-8000-000000000003' and op_id =
      'f0000000-0000-4000-8000-000000000006'),
  1,
  'تعديل الشراء كتب صف مراجعة مربوط بالعملية'
);

-- ---------- 5. تعديل دين بسبب ----------
set local role authenticated;
set local request.jwt.claims = '{"sub":"d5555555-0000-4000-8000-000000000001"}';
select is(
  (public.apply_operation(jsonb_build_object(
     'kind', 'adjust_supplier_debt', 'op_id', 'f0000000-0000-4000-8000-000000000007',
     'supplier_id', 'a1000000-0000-4000-8000-000000000001', 'amount', -10000,
     'reason', 'خصم اتفاق', 'business_date', '2026-12-24')))->>'status',
  'applied',
  'تعديل دين المورد بسبب → applied'
);
reset role;
select is(
  (select reason_text from public.supplier_ledger
    where supplier_id = 'a1000000-0000-4000-8000-000000000001' and reason = 'adjust'),
  'خصم اتفاق',
  'السبب محفوظ في قيد الدفتر'
);

-- ---------- 6. المصروفات ----------
set local role authenticated;
set local request.jwt.claims = '{"sub":"d5555555-0000-4000-8000-000000000002"}';
select is(
  (public.apply_operation(jsonb_build_object(
     'kind', 'record_expense', 'op_id', 'f0000000-0000-4000-8000-000000000008',
     'expense_id', 'b1000000-0000-4000-8000-000000000001',
     'category_id', (select id from public.expense_categories
                      where shop_id = 'a5555555-5555-4555-8555-555555555555'
                        and name = 'كهرباء'),
     'amount', 45000, 'business_date', '2026-12-24', 'note', null)))->>'status',
  'applied',
  'الكاشير الممنوح manage_expenses يسجّل مصروف → applied'
);
reset role;
select is(
  (select category_name_snapshot from public.expenses
    where id = 'b1000000-0000-4000-8000-000000000001'),
  'كهرباء',
  'المصروف شايل لقطة اسم الفئة'
);

-- تعديل المصروف (بند 7): المبلغ بيتغيّر، والعدّاد بيزيد، والمراجعة بتتسجل.
set local role authenticated;
set local request.jwt.claims = '{"sub":"d5555555-0000-4000-8000-000000000002"}';
select is(
  (public.apply_operation(jsonb_build_object(
     'kind', 'edit_expense', 'op_id', 'f0000000-0000-4000-8000-000000000025',
     'expense_id', 'b1000000-0000-4000-8000-000000000001', 'base_rev', 0,
     'category_id', null, 'amount', 52000, 'business_date', null,
     'note', 'تصحيح فاتورة', 'reason', 'فاتورة غلط')))->>'status',
  'applied',
  'تعديل مبلغ مصروف → applied'
);
reset role;
select is(
  (select amount from public.expenses
    where id = 'b1000000-0000-4000-8000-000000000001'),
  52000,
  'مبلغ المصروف اتعدّل للجديد'
);
select is(
  (select rev from public.expenses
    where id = 'b1000000-0000-4000-8000-000000000001'),
  1,
  'عدّاد المصروف زاد بعد التعديل'
);
select is(
  (select count(*)::int from public.entity_revisions
    where shop_id = 'a5555555-5555-4555-8555-555555555555'
      and entity_type = 'expense' and action = 'edit_expense'),
  1,
  'سجل مراجعة المصروف اتكتب مرة للتعديل'
);

-- فئة موقوفة مرفوضة.
update public.expense_categories set active = false
 where shop_id = 'a5555555-5555-4555-8555-555555555555' and name = 'كهرباء';
set local role authenticated;
set local request.jwt.claims = '{"sub":"d5555555-0000-4000-8000-000000000002"}';
select is(
  (public.apply_operation(jsonb_build_object(
     'kind', 'record_expense', 'op_id', 'f0000000-0000-4000-8000-000000000009',
     'expense_id', 'b1000000-0000-4000-8000-000000000002',
     'category_id', (select id from public.expense_categories
                      where shop_id = 'a5555555-5555-4555-8555-555555555555'
                        and name = 'كهرباء'),
     'amount', 1000, 'business_date', '2026-12-24', 'note', null)))->>'reason',
  'category_inactive',
  'الفئة الموقوفة بترفض مصروف جديد'
);
reset role;
update public.expense_categories set active = true
 where shop_id = 'a5555555-5555-4555-8555-555555555555' and name = 'كهرباء';

-- ---------- 7. الهالك والتصحيح ----------
set local role authenticated;
set local request.jwt.claims = '{"sub":"d5555555-0000-4000-8000-000000000002"}';
select is(
  (public.apply_operation(jsonb_build_object(
     'kind', 'record_waste', 'op_id', 'f0000000-0000-4000-8000-000000000010',
     'waste_id', 'c1000000-0000-4000-8000-000000000001',
     'product_id', 'c5555555-0000-4000-8000-000000000001',
     'qty', 3000, 'unit', 'kg', 'note', null)))->>'status',
  'applied',
  'تسجيل هالك 3 كجم → applied'
);
select is(
  (public.apply_operation(jsonb_build_object(
     'kind', 'correct_waste', 'op_id', 'f0000000-0000-4000-8000-000000000011',
     'waste_id', 'c1000000-0000-4000-8000-000000000002',
     'correction_of', 'c1000000-0000-4000-8000-000000000001', 'base_rev', 0,
     'qty', 1000, 'unit', 'kg', 'note', 'اتسجل بالغلط')))->>'status',
  'applied',
  'تصحيح 1 كجم → applied'
);
select is(
  (public.apply_operation(jsonb_build_object(
     'kind', 'correct_waste', 'op_id', 'f0000000-0000-4000-8000-000000000012',
     'waste_id', 'c1000000-0000-4000-8000-000000000003',
     'correction_of', 'c1000000-0000-4000-8000-000000000001', 'base_rev', 1,
     'qty', 2500, 'unit', 'kg', 'note', null)))->>'reason',
  'over_correction',
  'تصحيح فوق كمية الأصل مرفوض'
);
reset role;
select is(
  (select sum(case when kind = 'waste' then qty else -qty end)::int
     from public.waste_logs
    where shop_id = 'a5555555-5555-4555-8555-555555555555'),
  2000,
  'صافي الهالك = 2 كجم'
);
select is(
  (select count(*)::int from public.op_log
    where id in ('f0000000-0000-4000-8000-000000000002',
                 'f0000000-0000-4000-8000-000000000010',
                 'f0000000-0000-4000-8000-000000000011')),
  3,
  'سجل العمليات بياخد صف لكل عملية ناجحة'
);

-- ---------- 8. الصلاحيات والملكية ----------
-- كاشير بلا منح: مراجعة بسبب الصلاحية. الصلاحيات على مستوى المحل (0011)،
-- فالحالة دي محتاجة محل تاني مفيهوش المنح — مش كاشير تاني في نفس المحل.
insert into public.shops (id, name) values
  ('a5555555-5555-4555-8555-555555555566', 'shop-p5-b');
-- مستخدم جديد: نفس المستخدم في محلين معناه «عضوية مكررة» مرفوضة (0031).
insert into auth.users (id, email) values
  ('d5555555-0000-4000-8000-000000000004', 'p5-nogrant-b@test.local');
insert into public.shop_members (id, user_id, shop_id, display_name, role) values
  ('e5555555-0000-4000-8000-000000000004', 'd5555555-0000-4000-8000-000000000004',
   'a5555555-5555-4555-8555-555555555566', 'كاشير بلا منح', 'cashier');
insert into public.suppliers (id, shop_id, name) values
  ('a1000000-0000-4000-8000-000000000009', 'a5555555-5555-4555-8555-555555555566', 'مورد المحل التاني');

set local role authenticated;
set local request.jwt.claims = '{"sub":"d5555555-0000-4000-8000-000000000004"}';
select is(
  (public.apply_operation(jsonb_build_object(
     'kind', 'record_supplier_payment', 'op_id', 'f0000000-0000-4000-8000-000000000013',
     'payment_id', 'a3000000-0000-4000-8000-000000000005',
     'supplier_id', 'a1000000-0000-4000-8000-000000000009', 'purchase_id', null,
     'amount', 1000, 'business_date', '2026-12-24', 'note', null)))->>'reason',
  'permission_pending',
  'كاشير بلا منح → مراجعة بانتظار قرار المالك'
);
reset role;

-- تعديل دين وافتتاحي للمالك بس.
set local role authenticated;
set local request.jwt.claims = '{"sub":"d5555555-0000-4000-8000-000000000002"}';
select is(
  (public.apply_operation(jsonb_build_object(
     'kind', 'adjust_supplier_debt', 'op_id', 'f0000000-0000-4000-8000-000000000014',
     'supplier_id', 'a1000000-0000-4000-8000-000000000001', 'amount', 5000,
     'reason', 'محاولة كاشير', 'business_date', '2026-12-24')))->>'reason',
  'owner_only',
  'تعديل الدين للمالك بس'
);
reset role;

-- ملكية: كاشير يعدّل شراء عمله مالك تاني → not_owner_row.
set local role authenticated;
set local request.jwt.claims = '{"sub":"d5555555-0000-4000-8000-000000000002"}';
select is(
  (public.apply_operation(jsonb_build_object(
     'kind', 'edit_purchase', 'op_id', 'f0000000-0000-4000-8000-000000000015',
     'purchase_id', 'a2000000-0000-4000-8000-000000000003', 'base_rev', 1,
     'supplier_id', null, 'heads', null, 'net_grams', null, 'price_per_kg', null,
     'total', 210000, 'settle', null, 'refund_amount', null, 'reason', 'تصحيح')))->>'reason',
  'not_owner_row',
  'الكاشير ما يعدّلش شراء عمله حد تاني'
);
reset role;

-- rev_conflict: تعديلين على نفس النسخة.
set local role authenticated;
set local request.jwt.claims = '{"sub":"d5555555-0000-4000-8000-000000000001"}';
select is(
  (public.apply_operation(jsonb_build_object(
     'kind', 'update_supplier', 'op_id', 'f0000000-0000-4000-8000-000000000016',
     'supplier_id', 'a1000000-0000-4000-8000-000000000001', 'base_rev', 0,
     'name', 'مورد تاني', 'phone', null, 'note', null)))->>'status',
  'applied',
  'أول تعديل على base_rev 0 → applied'
);
select is(
  (public.apply_operation(jsonb_build_object(
     'kind', 'update_supplier', 'op_id', 'f0000000-0000-4000-8000-000000000017',
     'supplier_id', 'a1000000-0000-4000-8000-000000000001', 'base_rev', 0,
     'name', 'مورد تالت', 'phone', null, 'note', null)))->>'reason',
  'rev_conflict',
  'التعديل التاني على نفس النسخة → rev_conflict'
);

-- افتتاحي مرة واحدة.
select is(
  (public.apply_operation(jsonb_build_object(
     'kind', 'record_supplier_opening_balance', 'op_id', 'f0000000-0000-4000-8000-000000000018',
     'entry_id', 'a4000000-0000-4000-8000-000000000001',
     'supplier_id', 'a1000000-0000-4000-8000-000000000001',
     'amount', 50000, 'business_date', '2026-12-24', 'note', null)))->>'status',
  'applied',
  'رصيد افتتاحي أول → applied'
);
select is(
  (public.apply_operation(jsonb_build_object(
     'kind', 'record_supplier_opening_balance', 'op_id', 'f0000000-0000-4000-8000-000000000019',
     'entry_id', 'a4000000-0000-4000-8000-000000000002',
     'supplier_id', 'a1000000-0000-4000-8000-000000000001',
     'amount', 60000, 'business_date', '2026-12-24', 'note', null)))->>'reason',
  'opening_exists',
  'رصيد افتتاحي تاني → opening_exists'
);
reset role;

-- ---------- 9. حمولات غلط ----------
set local role authenticated;
set local request.jwt.claims = '{"sub":"d5555555-0000-4000-8000-000000000001"}';
select is(
  (public.apply_operation(jsonb_build_object(
     'kind', 'void_purchase', 'op_id', 'f0000000-0000-4000-8000-000000000020',
     'purchase_id', 'a2000000-0000-4000-8000-000000000001', 'base_rev', 2,
     'settle', 'credit', 'refund_amount', null, 'reason', 'تصحيح')))->>'reason',
  'already_voided',
  'إلغاء شراء ملغي → already_voided'
);
select is(
  (public.apply_operation(jsonb_build_object(
     'kind', 'record_supplier_payment', 'op_id', 'f0000000-0000-4000-8000-000000000021',
     'payment_id', 'a3000000-0000-4000-8000-000000000002',
     'supplier_id', 'a1000000-0000-4000-8000-000000000001', 'purchase_id', null,
     'amount', 1000, 'business_date', '2026-12-24', 'note', null)))->>'reason',
  'duplicate_payment',
  'دفعة بنفس المعرّف → duplicate_payment'
);
select is(
  (public.apply_operation(jsonb_build_object(
     'kind', 'record_purchase', 'op_id', 'f0000000-0000-4000-8000-000000000022',
     'purchase_id', 'a2000000-0000-4000-8000-000000000004',
     'supplier_id', 'a1000000-0000-4000-8000-000000000001',
     'business_date', '2026-12-24', 'heads', null, 'net_grams', null,
     'price_per_kg', null, 'total', 0, 'paid', 0, 'payment_id', null, 'note', null)))->>'reason',
  'bad_amount',
  'شراء بإجمالي صفر → bad_amount'
);
select is(
  (public.apply_operation(jsonb_build_object(
     'kind', 'void_purchase', 'op_id', 'f0000000-0000-4000-8000-000000000023',
     'purchase_id', 'a2000000-0000-4000-8000-000000000003', 'base_rev', 1,
     'settle', 'cash', 'refund_amount', null, 'reason', 'تصحيح')))->>'reason',
  'bad_settle',
  'settle مش refund/credit → bad_settle'
);
select is(
  (public.apply_operation(jsonb_build_object(
     'kind', 'record_expense', 'op_id', 'f0000000-0000-4000-8000-000000000024',
     'expense_id', 'b1000000-0000-4000-8000-000000000003',
     'category_id', (select id from public.expense_categories
                      where shop_id = 'a5555555-5555-4555-8555-555555555555' and name = 'إيجار'),
     'amount', 1000, 'business_date', '2026-12-24', 'note', null, 'extra', 1)))->>'reason',
  'bad_payload',
  'مفتاح زيادة في الحمولة → bad_payload'
);
reset role;

-- ---------- 9ب. جولة موس 1: سقوف الرجوع وتحقق مورد الدفعة ----------
-- شراء جديد بإجمالي 1000 من غير أي دفعة: الرجوع النقدي عليه لازم يكون صفر.
set local role authenticated;
set local request.jwt.claims = '{"sub":"d5555555-0000-4000-8000-000000000001"}';
select is(
  (public.apply_operation(jsonb_build_object(
     'kind', 'record_purchase', 'op_id', 'f0000000-0000-4000-8000-000000000030',
     'purchase_id', 'a2000000-0000-4000-8000-000000000005',
     'supplier_id', 'a1000000-0000-4000-8000-000000000001',
     'business_date', '2026-12-24', 'heads', null, 'net_grams', null,
     'price_per_kg', null, 'total', 100000, 'paid', 0, 'payment_id', null,
     'note', null)))->>'status',
  'applied',
  'شراء 1000 من غير دفعة → applied'
);
select is(
  (public.apply_operation(jsonb_build_object(
     'kind', 'void_purchase', 'op_id', 'f0000000-0000-4000-8000-000000000031',
     'purchase_id', 'a2000000-0000-4000-8000-000000000005', 'base_rev', 0,
     'settle', 'refund', 'refund_amount', 50000, 'reason', 'تصحيح')))->>'reason',
  'refund_over_cap',
  'إلغاء برجوع نقدي أكبر من المدفوع → refund_over_cap'
);

-- مورد تاني في نفس المحل: دفعة عليه مربوطة بشراء المورد الأول مرفوضة.
select is(
  (public.apply_operation(jsonb_build_object(
     'kind', 'create_supplier', 'op_id', 'f0000000-0000-4000-8000-000000000032',
     'supplier_id', 'a1000000-0000-4000-8000-000000000002',
     'name', 'مورد تاني', 'phone', null, 'note', null)))->>'status',
  'applied',
  'مورد تاني في نفس المحل → applied'
);
select is(
  (public.apply_operation(jsonb_build_object(
     'kind', 'record_supplier_payment', 'op_id', 'f0000000-0000-4000-8000-000000000033',
     'payment_id', 'a3000000-0000-4000-8000-0000000000aa',
     'supplier_id', 'a1000000-0000-4000-8000-000000000002',
     'purchase_id', 'a2000000-0000-4000-8000-000000000005',
     'amount', 1000, 'business_date', '2026-12-24', 'note', null)))->>'reason',
  'supplier_mismatch',
  'دفعة على مورد مختلف عن مورد الشراء → supplier_mismatch'
);

-- صف الرجوع مش دفعة: إلغاؤه مرفوض.
set local role authenticated;
set local request.jwt.claims = '{"sub":"d5555555-0000-4000-8000-000000000001"}';
select is(
  (public.apply_operation(jsonb_build_object(
     'kind', 'void_supplier_payment', 'op_id', 'f0000000-0000-4000-8000-000000000034',
     'payment_id', (select id from public.supplier_payments
                     where shop_id = 'a5555555-5555-4555-8555-555555555555'
                       and kind = 'purchase_refund' limit 1),
     'base_rev', 0, 'reason', 'تصحيح')))->>'reason',
  'not_reversible',
  'إلغاء صف رجوع → not_reversible'
);
reset role;

-- متوسط-1: دفعة أكبر من الإجمالي مرفوضة.
select is(
  (public.apply_operation(jsonb_build_object(
     'kind', 'record_purchase', 'op_id', 'f0000000-0000-4000-8000-000000000035',
     'purchase_id', 'a2000000-0000-4000-8000-000000000006',
     'supplier_id', 'a1000000-0000-4000-8000-000000000001',
     'business_date', '2026-12-24', 'heads', null, 'net_grams', null,
     'price_per_kg', null, 'total', 10000, 'paid', 20000,
     'payment_id', 'a3000000-0000-4000-8000-0000000000ab', 'note', null)))->>'reason',
  'bad_amount',
  'شراء مدفوع أكتر من إجماليه → bad_amount'
);

-- متوسط-2: مورد موقوف ما يقبلش شراء جديد.
reset role;
update public.suppliers set active = false
 where id = 'a1000000-0000-4000-8000-000000000002';
set local role authenticated;
set local request.jwt.claims = '{"sub":"d5555555-0000-4000-8000-000000000001"}';
select is(
  (public.apply_operation(jsonb_build_object(
     'kind', 'record_purchase', 'op_id', 'f0000000-0000-4000-8000-000000000036',
     'purchase_id', 'a2000000-0000-4000-8000-000000000007',
     'supplier_id', 'a1000000-0000-4000-8000-000000000002',
     'business_date', '2026-12-24', 'heads', null, 'net_grams', null,
     'price_per_kg', null, 'total', 10000, 'paid', 0, 'payment_id', null,
     'note', null)))->>'reason',
  'supplier_inactive',
  'شراء على مورد موقوف → supplier_inactive'
);
reset role;

-- جولة موس 2 (عالي-1): الدفعة الأصلية على شراء ملغي ما تتنعكش تاني.
select is(
  (public.apply_operation(jsonb_build_object(
     'kind', 'void_supplier_payment', 'op_id', 'f0000000-0000-4000-8000-000000000037',
     'payment_id', (select id from public.supplier_payments
                     where shop_id = 'a5555555-5555-4555-8555-555555555555'
                       and purchase_id = 'a2000000-0000-4000-8000-000000000001'
                       and kind = 'payment' limit 1),
     'base_rev', 0, 'reason', 'تصحيح')))->>'reason',
  'purchase_voided',
  'إلغاء دفعة على شراء ملغي → purchase_voided'
);

-- حمولة متناقضة: إلغاء بـcredit مع مبلغ رجوع نقدي.
select is(
  (public.apply_operation(jsonb_build_object(
     'kind', 'void_purchase', 'op_id', 'f0000000-0000-4000-8000-000000000038',
     'purchase_id', 'a2000000-0000-4000-8000-000000000005', 'base_rev', 0,
     'settle', 'credit', 'refund_amount', 1000, 'reason', 'تصحيح')))->>'reason',
  'bad_payload',
  'إلغاء بـcredit مع refund_amount → bad_payload'
);

-- تغيير المورد مع settle في نفس الطلب (مورد مختلف فعلًا).
reset role;
update public.suppliers set active = true where id = 'a1000000-0000-4000-8000-000000000002';
set local role authenticated;
set local request.jwt.claims = '{"sub":"d5555555-0000-4000-8000-000000000001"}';
select is(
  (public.apply_operation(jsonb_build_object(
     'kind', 'edit_purchase', 'op_id', 'f0000000-0000-4000-8000-000000000039',
     'purchase_id', 'a2000000-0000-4000-8000-000000000005',
     'base_rev', (select rev from public.purchases where id = 'a2000000-0000-4000-8000-000000000005'),
     'supplier_id', 'a1000000-0000-4000-8000-000000000002',
     'settle', 'refund', 'refund_amount', null, 'reason', 'تصحيح')))->>'reason',
  'bad_payload',
  'تعديل بتغيير مورد مع settle → bad_payload'
);
reset role;

-- سقف الرجوع في التعديل (كان متغطي في الإلغاء بس).
select is(
  (public.apply_operation(jsonb_build_object(
     'kind', 'edit_purchase', 'op_id', 'f0000000-0000-4000-8000-000000000040',
     'purchase_id', 'a2000000-0000-4000-8000-000000000005',
     'base_rev', (select rev from public.purchases where id = 'a2000000-0000-4000-8000-000000000005'),
     'total', 80000, 'settle', 'refund', 'refund_amount', 30000, 'reason', 'تصحيح')))->>'reason',
  'refund_over_cap',
  'تعديل بتقليل الإجمالي مع رجوع أكبر من الفرق → refund_over_cap'
);

-- مورد من محل تاني: الدفعة مرفوضة.
reset role;
insert into public.shops (id, name) values
  ('a5555555-5555-4555-8555-5555555555ff', 'shop-other');
insert into public.suppliers (id, shop_id, name, active, rev) values
  ('a1000000-0000-4000-8000-0000000000ff', 'a5555555-5555-4555-8555-5555555555ff', 'مورد محل تاني', true, 0);
set local role authenticated;
set local request.jwt.claims = '{"sub":"d5555555-0000-4000-8000-000000000001"}';
select is(
  (public.apply_operation(jsonb_build_object(
     'kind', 'record_supplier_payment', 'op_id', 'f0000000-0000-4000-8000-000000000041',
     'payment_id', 'a3000000-0000-4000-8000-0000000000ac',
     'supplier_id', 'a1000000-0000-4000-8000-0000000000ff',
     'purchase_id', null, 'amount', 1000, 'business_date', '2026-12-24', 'note', null)))->>'reason',
  'not_found',
  'دفعة لمورد من محل تاني → not_found'
);

-- تعديل صف رجوع مرفوض (الإلغاء كان متغطي، التعديل لأ).
select is(
  (public.apply_operation(jsonb_build_object(
     'kind', 'edit_supplier_payment', 'op_id', 'f0000000-0000-4000-8000-000000000042',
     'payment_id', (select id from public.supplier_payments
                     where shop_id = 'a5555555-5555-4555-8555-555555555555'
                       and kind = 'purchase_refund' limit 1),
     'base_rev', 0, 'amount', 5000, 'reason', 'تصحيح')))->>'reason',
  'not_reversible',
  'تعديل صف رجوع → not_reversible'
);
reset role;

-- كاش `purchases.paid` بيتبع الدفعة المربوطة (جولة موس 3).
set local role authenticated;
set local request.jwt.claims = '{"sub":"d5555555-0000-4000-8000-000000000001"}';
select is(
  (public.apply_operation(jsonb_build_object(
     'kind', 'record_supplier_payment', 'op_id', 'f0000000-0000-4000-8000-000000000043',
     'payment_id', 'a3000000-0000-4000-8000-0000000000ad',
     'supplier_id', 'a1000000-0000-4000-8000-000000000001',
     'purchase_id', 'a2000000-0000-4000-8000-000000000005',
     'amount', 25000, 'business_date', '2026-12-24', 'note', null)))->>'status',
  'applied',
  'دفعة مربوطة بشراء → applied'
);
reset role;
select is(
  (select paid from public.purchases where id = 'a2000000-0000-4000-8000-000000000005'),
  25000,
  'كاش purchases.paid اتبع الدفعة المربوطة'
);

-- سبب إجباري في الإلغاء (قرار المالك، جولة موس 4).
select is(
  (public.apply_operation(jsonb_build_object(
     'kind', 'void_purchase', 'op_id', 'f0000000-0000-4000-8000-000000000044',
     'purchase_id', 'a2000000-0000-4000-8000-000000000005',
     'base_rev', (select rev from public.purchases where id = 'a2000000-0000-4000-8000-000000000005'),
     'settle', 'credit', 'refund_amount', null, 'reason', null)))->>'reason',
  'reason_required',
  'إلغاء شراء من غير سبب → reason_required'
);
reset role;

-- جولة موس 4: الحارس الجديد ما يقفلش تصحيحات مشروعة.
-- (أ) إلغاء دفعة على شراء فيه صف رجوع سابق (من إلغاء دفعة تانية) بيعدي.
select is(
  (public.apply_operation(jsonb_build_object(
     'kind', 'record_supplier_payment', 'op_id', 'f0000000-0000-4000-8000-000000000045',
     'payment_id', 'a3000000-0000-4000-8000-0000000000ae',
     'supplier_id', 'a1000000-0000-4000-8000-000000000001',
     'purchase_id', 'a2000000-0000-4000-8000-000000000005',
     'amount', 10000, 'business_date', '2026-12-24', 'note', null)))->>'status',
  'applied',
  'دفعة تانية على نفس الشراء → applied'
);
select is(
  (public.apply_operation(jsonb_build_object(
     'kind', 'void_supplier_payment', 'op_id', 'f0000000-0000-4000-8000-000000000046',
     'payment_id', 'a3000000-0000-4000-8000-0000000000ae', 'base_rev', 0,
     'reason', 'خطأ إدخال')))->>'status',
  'applied',
  'إلغاء الدفعة التانية بعد رجوع سابق → applied'
);
-- (ب) العكس عند سقف صافي المدفوع بالظبط مسموح (السقف مش حاجز على الحد).
select is(
  (public.apply_operation(jsonb_build_object(
     'kind', 'void_supplier_payment', 'op_id', 'f0000000-0000-4000-8000-000000000047',
     'payment_id', 'a3000000-0000-4000-8000-0000000000ad', 'base_rev', 0,
     'reason', 'خطأ إدخال')))->>'status',
  'applied',
  'إلغاء دفعة عند سقف صافي المدفوع → applied'
);
reset role;

-- جولة موس 5: بعد تغيير المورد، دفعة المورد القديم ما تتعكش (دين وهمي).
select is(
  (public.apply_operation(jsonb_build_object(
     'kind', 'edit_purchase', 'op_id', 'f0000000-0000-4000-8000-000000000048',
     'purchase_id', 'a2000000-0000-4000-8000-000000000005',
     'base_rev', (select rev from public.purchases where id = 'a2000000-0000-4000-8000-000000000005'),
     'supplier_id', 'a1000000-0000-4000-8000-000000000002',
     'reason', 'نقل الشراء للمورد التاني')))->>'status',
  'applied',
  'تغيير مورد الشراء → applied'
);
select is(
  (public.apply_operation(jsonb_build_object(
     'kind', 'void_supplier_payment', 'op_id', 'f0000000-0000-4000-8000-000000000049',
     'payment_id', 'a3000000-0000-4000-8000-0000000000ad', 'base_rev', 1,
     'reason', 'خطأ إدخال')))->>'reason',
  'supplier_mismatch',
  'إلغاء دفعة المورد القديم بعد تغيير المورد → supplier_mismatch'
);
select is(
  (public.apply_operation(jsonb_build_object(
     'kind', 'edit_supplier_payment', 'op_id', 'f0000000-0000-4000-8000-000000000050',
     'payment_id', 'a3000000-0000-4000-8000-0000000000ad', 'base_rev', 1,
     'amount', 5000, 'reason', 'تصحيح')))->>'reason',
  'supplier_mismatch',
  'تعديل دفعة المورد القديم بعد تغيير المورد → supplier_mismatch'
);
reset role;

-- دين اختبارات بعد حكم النشر (جولة 6): الدفعة حية وقت تغيير المورد،
-- وإلغاء دفعة المورد الجديد، وتعديل نفس الدفعة مرتين.
set local role authenticated;
set local request.jwt.claims = '{"sub":"d5555555-0000-4000-8000-000000000001"}';
select is(
  (public.apply_operation(jsonb_build_object(
     'kind', 'record_purchase', 'op_id', 'f0000000-0000-4000-8000-000000000051',
     'purchase_id', 'a2000000-0000-4000-8000-000000000010',
     'supplier_id', 'a1000000-0000-4000-8000-000000000001',
     'business_date', '2026-12-24', 'heads', null, 'net_grams', null,
     'price_per_kg', null, 'total', 100000, 'paid', 50000,
     'payment_id', 'a3000000-0000-4000-8000-0000000000b1', 'note', null)))->>'status',
  'applied',
  'شراء 1000 بدفعة حية 500 → applied'
);
select is(
  (public.apply_operation(jsonb_build_object(
     'kind', 'edit_purchase', 'op_id', 'f0000000-0000-4000-8000-000000000052',
     'purchase_id', 'a2000000-0000-4000-8000-000000000010', 'base_rev', 0,
     'supplier_id', 'a1000000-0000-4000-8000-000000000002',
     'reason', 'نقل الشراء')))->>'status',
  'applied',
  'تغيير المورد والدفعة القديمة حية → applied'
);
select is(
  (public.apply_operation(jsonb_build_object(
     'kind', 'void_supplier_payment', 'op_id', 'f0000000-0000-4000-8000-000000000053',
     'payment_id', 'a3000000-0000-4000-8000-0000000000b1', 'base_rev', 0,
     'reason', 'خطأ إدخال')))->>'reason',
  'supplier_mismatch',
  'إلغاء دفعة حية لمورد قديم → supplier_mismatch'
);
select is(
  (public.apply_operation(jsonb_build_object(
     'kind', 'void_supplier_payment', 'op_id', 'f0000000-0000-4000-8000-000000000054',
     'payment_id', (select id from public.supplier_payments
                     where purchase_id = 'a2000000-0000-4000-8000-000000000010'
                       and supplier_id = 'a1000000-0000-4000-8000-000000000002'
                       and kind = 'payment' and direction = 'out' limit 1),
     'base_rev', 0, 'reason', 'خطأ إدخال')))->>'status',
  'applied',
  'إلغاء دفعة المورد الجديد → applied'
);
-- تعديل نفس الدفعة مرتين على شراء نظيف: الأولى على الدفعة، والتانية على اللي
-- اتولدت من التعديل الأول.
set local role authenticated;
set local request.jwt.claims = '{"sub":"d5555555-0000-4000-8000-000000000001"}';
select is(
  (public.apply_operation(jsonb_build_object(
     'kind', 'record_purchase', 'op_id', 'f0000000-0000-4000-8000-000000000058',
     'purchase_id', 'a2000000-0000-4000-8000-000000000011',
     'supplier_id', 'a1000000-0000-4000-8000-000000000002',
     'business_date', '2026-12-24', 'heads', null, 'net_grams', null,
     'price_per_kg', null, 'total', 60000, 'paid', 0, 'payment_id', null,
     'note', null)))->>'status',
  'applied',
  'شراء 600 من غير دفعة → applied'
);
select is(
  (public.apply_operation(jsonb_build_object(
     'kind', 'record_supplier_payment', 'op_id', 'f0000000-0000-4000-8000-000000000059',
     'payment_id', 'a3000000-0000-4000-8000-0000000000b3',
     'supplier_id', 'a1000000-0000-4000-8000-000000000002',
     'purchase_id', 'a2000000-0000-4000-8000-000000000011',
     'amount', 30000, 'business_date', '2026-12-24', 'note', null)))->>'status',
  'applied',
  'دفعة 300 على الشراء الجديد → applied'
);
select is(
  (public.apply_operation(jsonb_build_object(
     'kind', 'edit_supplier_payment', 'op_id', 'f0000000-0000-4000-8000-000000000060',
     'payment_id', 'a3000000-0000-4000-8000-0000000000b3', 'base_rev', 0,
     'amount', 20000, 'reason', 'تصحيح')))->>'status',
  'applied',
  'تعديل الدفعة أول مرة → applied'
);
select is(
  (public.apply_operation(jsonb_build_object(
     'kind', 'edit_supplier_payment', 'op_id', 'f0000000-0000-4000-8000-000000000061',
     'payment_id', (select id from public.supplier_payments
                     where purchase_id = 'a2000000-0000-4000-8000-000000000011'
                       and kind = 'payment' and direction = 'out'
                       and id <> 'a3000000-0000-4000-8000-0000000000b3'
                     order by created_at desc limit 1),
     'base_rev', 0, 'amount', 15000, 'reason', 'تصحيح تاني')))->>'status',
  'applied',
  'تعديل نفس الدفعة تاني مرة → applied'
);
reset role;

-- ---------- 10. الأثر ----------
select is(
  (select count(*)::int from public.supplier_ledger
    where shop_id = 'a5555555-5555-4555-8555-555555555555' and reason = 'purchase_void'),
  2,
  'كل إلغاء شراء ليه قيد purchase_void واحد'
);
select is(
  (select count(*)::int from public.entity_revisions
    where shop_id = 'a5555555-5555-4555-8555-555555555555'
      and entity_type = 'supplier'
      and entity_id = 'a1000000-0000-4000-8000-000000000001'),
  2,
  'سجل مراجعات المورد اتكتب مرة للإنشاء ومرة للتعديل'
);

select * from finish();
rollback;

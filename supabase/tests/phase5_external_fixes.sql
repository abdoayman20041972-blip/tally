-- المرحلة 5: حراس جولة الفحص الخارجي (27 ديسمبر 2026).
--
-- كل اختبار هنا بيقفل بندًا اتصلح في نفس الجولة، والغرض إن البند ما يرجعش:
--   عالي-1  الخطأ في التنفيذ بيسيب applied_ops = 'review' مش 'applied'
--   متوسط-7 تعديل مصروف بفئة موقوفة غير متغيرة مسموح
--   متوسط-9 correct_waste بفحص ملكية، وصنف موقوف ما يقبلش هالك
--   متوسط-11 إلغاء المصروف بلا سبب مرفوض
--   عالي-2  سجل المراجعات ما بيتقراش لعضو موقوف
--   منخفض-9 set_supplier_active وcreate/set_expense_category بقوا مغطّيين
begin;
set search_path = public, extensions;
select plan(20);

-- ---------- التجهيز ----------
insert into public.shops (id, name) values
  ('a7777777-7777-4777-8777-777777777777', 'p5-fixes'),
  -- محل تاني للكاشير بلا منح: الصلاحيات على مستوى المحل (0011)، فكاشير في نفس
  -- المحل بياخد منح زمايله بالغلط.
  ('a7777777-7777-4777-8777-777777777778', 'p5-fixes-none');

insert into auth.users (id, email) values
  ('d7777777-0000-4000-8000-000000000001', 'p5f-owner@test.local'),
  ('d7777777-0000-4000-8000-000000000002', 'p5f-cashier@test.local'),
  ('d7777777-0000-4000-8000-000000000003', 'p5f-none@test.local'),
  ('d7777777-0000-4000-8000-000000000004', 'p5f-other@test.local');

insert into public.shop_members (id, user_id, shop_id, display_name, role) values
  ('e7777777-0000-4000-8000-000000000001', 'd7777777-0000-4000-8000-000000000001',
   'a7777777-7777-4777-8777-777777777777', 'مالك', 'owner'),
  ('e7777777-0000-4000-8000-000000000002', 'd7777777-0000-4000-8000-000000000002',
   'a7777777-7777-4777-8777-777777777777', 'كاشير ممنوح', 'cashier'),
  ('e7777777-0000-4000-8000-000000000003', 'd7777777-0000-4000-8000-000000000003',
   'a7777777-7777-4777-8777-777777777777', 'كاشير بلا منح', 'cashier'),
  ('e7777777-0000-4000-8000-000000000004', 'd7777777-0000-4000-8000-000000000004',
   'a7777777-7777-4777-8777-777777777778', 'كاشير محل تاني', 'cashier');

update public.cashier_permissions set allowed = true
 where shop_id = 'a7777777-7777-4777-8777-777777777777'
   and action in ('manage_suppliers_purchases', 'manage_expenses', 'manage_products');

insert into public.products (id, shop_id, name, unit, price, sort, active) values
  ('c7777777-0000-4000-8000-000000000001', 'a7777777-7777-4777-8777-777777777777',
   'فراخ', 'kg', 9000, 1, true),
  ('c7777777-0000-4000-8000-000000000002', 'a7777777-7777-4777-8777-777777777777',
   'صنف موقوف', 'piece', 1000, 2, false);

insert into public.suppliers (id, shop_id, name) values
  ('a7777777-0000-4000-8000-00000000000a', 'a7777777-7777-4777-8777-777777777777', 'مورد');

-- ---------- 1. set_supplier_active للمالك ----------
set local role authenticated;
set local request.jwt.claims = '{"sub":"d7777777-0000-4000-8000-000000000001"}';
select is(
  (public.apply_operation(jsonb_build_object(
     'kind', 'set_supplier_active', 'op_id', 'f7777777-0000-4000-8000-000000000001',
     'supplier_id', 'a7777777-0000-4000-8000-00000000000a', 'base_rev', 0,
     'active', false))->>'status'),
  'applied',
  'set_supplier_active: المالك يوقف مورد → applied'
);

-- ---------- 2. set_supplier_active للكاشير بلا منح ----------
reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub":"d7777777-0000-4000-8000-000000000004"}';
select is(
  (public.apply_operation(jsonb_build_object(
     'kind', 'set_supplier_active', 'op_id', 'f7777777-0000-4000-8000-000000000002',
     'supplier_id', 'a7777777-0000-4000-8000-00000000000a', 'base_rev', 1,
     'active', true))->>'reason'),
  'permission_pending',
  'set_supplier_active: كاشير بلا منح → مراجعة، مش تنفيذ'
);

-- ---------- 3. فئة مصروف جديدة ----------
reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub":"d7777777-0000-4000-8000-000000000001"}';
select is(
  (public.apply_operation(jsonb_build_object(
     'kind', 'create_expense_category', 'op_id', 'f7777777-0000-4000-8000-000000000003',
     'category_id', 'b7777777-0000-4000-8000-000000000001', 'name', 'صيانة'))->>'status'),
  'applied',
  'create_expense_category → applied'
);

-- ---------- 4. اسم فئة مكرر ----------
select is(
  (public.apply_operation(jsonb_build_object(
     'kind', 'create_expense_category', 'op_id', 'f7777777-0000-4000-8000-000000000004',
     'category_id', 'b7777777-0000-4000-8000-000000000002', 'name', ' صيانة '))->>'reason'),
  'duplicate_name',
  'فئة بنفس الاسم (بعد trim) → duplicate_name'
);

-- ---------- 5. فئة تانية، وإيقافها ----------
select is(
  (public.apply_operation(jsonb_build_object(
     'kind', 'create_expense_category', 'op_id', 'f7777777-0000-4000-8000-000000000005',
     'category_id', 'b7777777-0000-4000-8000-000000000003', 'name', 'صيانة 2'))->>'status'),
  'applied',
  'فئة تانية → applied'
);

select is(
  (public.apply_operation(jsonb_build_object(
     'kind', 'set_expense_category_active', 'op_id', 'f7777777-0000-4000-8000-000000000006',
     'category_id', 'b7777777-0000-4000-8000-000000000003', 'base_rev', 0,
     'active', false))->>'status'),
  'applied',
  'set_expense_category_active → applied'
);

-- ---------- 6. مصروف على الفئة الموقوفة مرفوض ----------
select is(
  (public.apply_operation(jsonb_build_object(
     'kind', 'record_expense', 'op_id', 'f7777777-0000-4000-8000-000000000007',
     'expense_id', 'c7777777-0000-4000-8000-00000000000a',
     'category_id', 'b7777777-0000-4000-8000-000000000003',
     'amount', 5000, 'business_date', '2026-12-24', 'note', null))->>'reason'),
  'category_inactive',
  'مصروف جديد على فئة موقوفة → category_inactive'
);

-- ---------- 7. مصروف على الفئة النشطة، وبعدها الفئة تتوقف ----------
select is(
  (public.apply_operation(jsonb_build_object(
     'kind', 'record_expense', 'op_id', 'f7777777-0000-4000-8000-000000000008',
     'expense_id', 'c7777777-0000-4000-8000-00000000000b',
     'category_id', 'b7777777-0000-4000-8000-000000000001',
     'amount', 5000, 'business_date', '2026-12-24', 'note', null))->>'status'),
  'applied',
  'مصروف على الفئة قبل إيقافها → applied'
);

reset role;
update public.expense_categories set active = false
 where id = 'b7777777-0000-4000-8000-000000000001';
set local role authenticated;

-- ---------- 8. تعديل مبلغ مصروف فئته بقت موقوفة (متوسط-7) ----------
select is(
  (public.apply_operation(jsonb_build_object(
     'kind', 'edit_expense', 'op_id', 'f7777777-0000-4000-8000-000000000009',
     'expense_id', 'c7777777-0000-4000-8000-00000000000b', 'base_rev', 0,
     'category_id', 'b7777777-0000-4000-8000-000000000001',
     'amount', 6000, 'business_date', '2026-12-24', 'note', null, 'reason', null))->>'status'),
  'applied',
  'تعديل مبلغ مصروف فئته موقوفة (نفس الفئة) → applied'
);

-- ---------- 9. إلغاء مصروف بلا سبب (متوسط-11) ----------
select is(
  (public.apply_operation(jsonb_build_object(
     'kind', 'void_expense', 'op_id', 'f7777777-0000-4000-8000-00000000000d',
     'expense_id', 'c7777777-0000-4000-8000-00000000000b', 'base_rev', 1,
     'reason', null))->>'reason'),
  'reason_required',
  'إلغاء مصروف بلا سبب → reason_required'
);

-- ---------- 10. إلغاء مصروف بسبب ----------
select is(
  (public.apply_operation(jsonb_build_object(
     'kind', 'void_expense', 'op_id', 'f7777777-0000-4000-8000-00000000000a',
     'expense_id', 'c7777777-0000-4000-8000-00000000000b', 'base_rev', 1,
     'reason', 'اتسجل بالغلط'))->>'status'),
  'applied',
  'إلغاء مصروف بسبب → applied'
);

select is(
  (select void_reason from public.expenses where id = 'c7777777-0000-4000-8000-00000000000b'),
  'اتسجل بالغلط',
  'سبب الإلغاء اتكتب على الصف'
);

-- ---------- 11. هالك على صنف موقوف ----------
select is(
  (public.apply_operation(jsonb_build_object(
     'kind', 'record_waste', 'op_id', 'f7777777-0000-4000-8000-00000000000b',
     'waste_id', 'd7777777-0000-4000-8000-000000000001',
     'product_id', 'c7777777-0000-4000-8000-000000000002', 'qty', 3, 'unit', 'piece',
     'note', null))->>'reason'),
  'product_inactive',
  'هالك على صنف موقوف → product_inactive'
);

-- ---------- 12. تصحيح هالك صف مش بتاع الكاشير (متوسط-9) ----------
reset role;
insert into public.waste_logs
  (id, shop_id, product_id, qty, unit, business_date, at, created_by, kind, rev)
values
  ('d7777777-0000-4000-8000-000000000002', 'a7777777-7777-4777-8777-777777777777',
   'c7777777-0000-4000-8000-000000000001', 3000, 'kg', '2026-12-24', now(),
   'd7777777-0000-4000-8000-000000000001', 'waste', 0);
set local role authenticated;
set local request.jwt.claims = '{"sub":"d7777777-0000-4000-8000-000000000002"}';
select is(
  (public.apply_operation(jsonb_build_object(
     'kind', 'correct_waste', 'op_id', 'f7777777-0000-4000-8000-00000000000c',
     'waste_id', 'd7777777-0000-4000-8000-000000000003',
     'correction_of', 'd7777777-0000-4000-8000-000000000002', 'base_rev', 0,
     'qty', 1000, 'unit', 'kg', 'note', null))->>'reason'),
  'not_owner_row',
  'تصحيح هالك سجّله غير الكاشير → not_owner_row'
);

-- ---------- 13. سجل المراجعات لعضو موقوف (عالي-2) ----------
reset role;
update public.shop_members set active = false
 where id = 'e7777777-0000-4000-8000-000000000002';
set local role authenticated;
set local request.jwt.claims = '{"sub":"d7777777-0000-4000-8000-000000000002"}';
select is(
  (select count(*)::int from public.entity_revisions
    where shop_id = 'a7777777-7777-4777-8777-777777777777'),
  0,
  'عضو موقوف ما بيقراش سجل المراجعات'
);

-- ---------- 14. الخطأ في التنفيذ ما بيسيبش applied_ops = 'applied' (عالي-1) ----------
-- القيد المؤقت بيرفض الصف جوه التنفيذ، فالاختبار بيمرّن مسار الاستثناء في
-- **البوابة** نفسها مش الدالة المساعدة بس (جولة موس).
reset role;
alter table public.suppliers add constraint tmp_phase5_boom check (name <> 'BOOM');
set local role authenticated;
set local request.jwt.claims = '{"sub":"d7777777-0000-4000-8000-000000000001"}';
select is(
  (public.apply_operation(jsonb_build_object(
     'kind', 'update_supplier', 'op_id', 'f7777777-0000-4000-8000-0000000000e2',
     'supplier_id', 'a7777777-0000-4000-8000-00000000000a', 'base_rev', 1,
     'name', 'BOOM', 'phone', null, 'note', null))->>'reason'),
  'server_error',
  'خطأ تنفيذ حقيقي → server_error'
);

-- applied_ops مش مقروء لـ authenticated (الجدول للـ service role)، فالقراءة
-- بترجع لدور postgres وبعدها بنرجع لدور المستخدم.
reset role;
select is(
  (select status from public.applied_ops where id = 'f7777777-0000-4000-8000-0000000000e2'),
  'review',
  'العملية الفاشلة بقت review مش applied'
);
set local role authenticated;
set local request.jwt.claims = '{"sub":"d7777777-0000-4000-8000-000000000001"}';

select is(
  (public.apply_operation(jsonb_build_object(
     'kind', 'update_supplier', 'op_id', 'f7777777-0000-4000-8000-0000000000e2',
     'supplier_id', 'a7777777-0000-4000-8000-00000000000a', 'base_rev', 1,
     'name', 'BOOM', 'phone', null, 'note', null))->>'reason'),
  'already_review',
  'إعادة إرسالها → already_review مش already_applied'
);

reset role;
alter table public.suppliers drop constraint tmp_phase5_boom;

-- ---------- 15. حارسا القاعدة (منخفض-1): اتجاه الدفعة وإلغاء الشراء مرة واحدة ----------
select throws_ok(
  $$insert into public.supplier_payments
      (id, shop_id, supplier_id, kind, direction, amount, business_date)
    values (gen_random_uuid(), 'a7777777-7777-4777-8777-777777777777',
            'a7777777-0000-4000-8000-00000000000a', 'payment', 'in', 100, current_date)$$,
  '23514',
  null,
  'دفعة باتجاه in مرفوضة بقيد الاتجاه'
);

insert into public.supplier_ledger
  (id, shop_id, supplier_id, amount, reason, ref_id, business_date, at)
values
  (gen_random_uuid(), 'a7777777-7777-4777-8777-777777777777',
   'a7777777-0000-4000-8000-00000000000a', -1000, 'purchase_void',
   'a7777777-0000-4000-8000-0000000000f1', current_date, now());

select throws_ok(
  $$insert into public.supplier_ledger
      (id, shop_id, supplier_id, amount, reason, ref_id, business_date, at)
    values (gen_random_uuid(), 'a7777777-7777-4777-8777-777777777777',
            'a7777777-0000-4000-8000-00000000000a', -1000, 'purchase_void',
            'a7777777-0000-4000-8000-0000000000f1', current_date, now())$$,
  '23505',
  null,
  'إلغاء تاني لنفس الشراء مرفوض بالفهرس الفريد'
);

select * from finish();
rollback;

-- المرحلة 4 (بند 1 و4): مهلة التراجع — استدعاء مباشر لـ`validate_edit_operation`.
--
-- الملف ده بمعزل عن `phase4_edit_contract.sql` عمدًا: المحل والفاتورة والمستخدمين
-- والعمليات كلها هنا، ومفيش أي اعتماد على تسلسل المصفوفة. السبب إن اختبار المهلة
-- في الملف التاني كان بيتأثر بعمليات سابقة (op_id متكرر وحالة فاتورة)، وده كان
-- بيخلي «تعديل بعد المهلة» يعدّي من غير ما حد ياخد باله.
begin;
set search_path = public, extensions;
select plan(13);

insert into public.shops (id, name) values
  ('a5a5a5a5-0000-4000-8000-000000000001', 'shop-p4-window');

insert into auth.users (id, email) values
  ('e5e5e5e5-0000-4000-8000-000000000001', 'p4w-owner@test.local'),
  ('e5e5e5e5-0000-4000-8000-000000000002', 'p4w-cash@test.local'),
  ('e5e5e5e5-0000-4000-8000-000000000003', 'p4w-cash2@test.local');

insert into public.shop_members (id, user_id, shop_id, display_name, role) values
  ('f5f5f5f5-0000-4000-8000-000000000001', 'e5e5e5e5-0000-4000-8000-000000000001',
   'a5a5a5a5-0000-4000-8000-000000000001', 'مالك', 'owner'),
  ('f5f5f5f5-0000-4000-8000-000000000002', 'e5e5e5e5-0000-4000-8000-000000000002',
   'a5a5a5a5-0000-4000-8000-000000000001', 'كاشير', 'cashier'),
  ('f5f5f5f5-0000-4000-8000-000000000003', 'e5e5e5e5-0000-4000-8000-000000000003',
   'a5a5a5a5-0000-4000-8000-000000000001', 'كاشير 2', 'cashier');

insert into public.products (id, shop_id, name, unit, price, sort) values
  ('b5b5b5b5-0000-4000-8000-000000000001', 'a5a5a5a5-0000-4000-8000-000000000001',
   'لحمة', 'kg', 10000, 1);

-- فاتورة نقدية اتثبتت من 30 دقيقة، لصاحبها الكاشير على جهاز C1.
insert into public.sales
  (id, shop_id, receipt_no, business_date, status, customer_id, owner_device_code,
   finalized_at, total, paid_cash, on_credit, rev, created_by)
values
  ('d5d5d5d5-0000-4000-8000-000000000001', 'a5a5a5a5-0000-4000-8000-000000000001', 'W-1',
   current_date, 'final', null, 'C1', now() - interval '30 minutes',
   10000, 10000, 0, 0, 'e5e5e5e5-0000-4000-8000-000000000002');

insert into public.sale_lines
  (id, shop_id, sale_id, product_id, name_snapshot, unit, qty, original_price_snapshot,
   price_snapshot, line_total)
values
  ('d5d5d5d5-0000-4000-8000-000000000011', 'a5a5a5a5-0000-4000-8000-000000000001',
   'd5d5d5d5-0000-4000-8000-000000000001', 'b5b5b5b5-0000-4000-8000-000000000001',
   'لحمة', 'kg', 1000, 10000, 10000, 10000);

insert into public.sale_payments
  (id, shop_id, sale_id, amount, kind, business_date, at, created_by)
values
  ('d5d5d5d5-0000-4000-8000-000000000021', 'a5a5a5a5-0000-4000-8000-000000000001',
   'd5d5d5d5-0000-4000-8000-000000000001', 10000, 'sale_cash', current_date,
   now() - interval '30 minutes', 'e5e5e5e5-0000-4000-8000-000000000002');

-- الكاشير هنا كامل الصلاحيات عمدًا: الملف بيقيس المهلة بس، ومصفوفة الصلاحيات
-- لها ملفها. من غير كده الرد بيبقى permission_denied قبل ما نوصل للمهلة.
update public.cashier_permissions set allowed = true
where shop_id = 'a5a5a5a5-0000-4000-8000-000000000001';

-- شيم للاختبار بس: `sale_base_snapshot` مقفولة على العميل (بترجع أرقام أي فاتورة)،
-- والاختبار بيدخل بدور authenticated في اختبار التسريب، فبيقراها من هنا.
create or replace function public.test_window_base(p_sale uuid)
returns jsonb
language sql
security definer
set search_path = public, pg_temp
as $$
  select public.sale_base_snapshot(
    (select s.shop_id from public.sales s where s.id = p_sale), p_sale
  )
$$;

grant execute on function public.test_window_base(uuid) to authenticated;

-- المهلة دقيقة واحدة، مكتوبة مباشرة (الـtrigger في 0077 بيصون الشكل).
insert into public.settings (id, shop_id, key, value, created_by) values
  ('f5f5f5f5-0000-4000-8000-0000000000f1', 'a5a5a5a5-0000-4000-8000-000000000001',
   'cashier_undo_minutes', jsonb_build_object('minutes', 1),
   'e5e5e5e5-0000-4000-8000-000000000001');

-- الحمولة: نفس السطور بإجمالي أقل، والدفع النقدي بينزل معاها.
create or replace function public.test_window_payload(
  p_sale uuid, p_qty int, p_total int, p_paid int, p_performed timestamptz
)
returns jsonb
language sql
stable
as $$
  select jsonb_build_object(
    'kind', 'edit_sale',
    'op_id', gen_random_uuid(),
    'performed_at', p_performed,
    'sale_id', p_sale,
    'device_code', 'C1',
    'base_snapshot', public.test_window_base(p_sale),
    'lines', jsonb_build_array(jsonb_build_object(
      'line_id', 'd5d5d5d5-0000-4000-8000-000000000011',
      'product_id', 'b5b5b5b5-0000-4000-8000-000000000001',
      'qty', p_qty, 'unit', 'kg', 'price', 10000, 'original_price', 10000,
      'removed', false)),
    'total', p_total, 'paid_cash', p_paid, 'on_credit', 0,
    'customer_id', null, 'settle', 'credit'
  )::jsonb
$$;

-- (1) الكاشير: تعديل اتعمل بعد المهلة (دقيقة) → past_window.
select is(
  public.validate_edit_operation(
    'a5a5a5a5-0000-4000-8000-000000000001',
    'e5e5e5e5-0000-4000-8000-000000000002',
    'cashier',
    'edit_sale',
    public.test_window_payload('d5d5d5d5-0000-4000-8000-000000000001',
                               500, 5000, 5000, now() - interval '5 minutes')
  ),
  'past_window',
  'كاشير عدّل بعد ما المهلة خلصت (30 دقيقة على مهلة دقيقة) → past_window'
);

-- (2) الكاشير: اتعمل جوه المهلة ووصل بعدها → late_arrival مش past_window.
select is(
  public.validate_edit_operation(
    'a5a5a5a5-0000-4000-8000-000000000001',
    'e5e5e5e5-0000-4000-8000-000000000002',
    'cashier',
    'edit_sale',
    public.test_window_payload('d5d5d5d5-0000-4000-8000-000000000001',
                               500, 5000, 5000, now() - interval '30 minutes')
  ),
  'late_arrival',
  'تعديل اتعمل جوه المهلة ووصل بعدها → late_arrival'
);

-- (3) المالك بلا مهلة (بند 1): نفس الحمولة المتأخرة مش past_window.
select isnt(
  public.validate_edit_operation(
    'a5a5a5a5-0000-4000-8000-000000000001',
    'e5e5e5e5-0000-4000-8000-000000000001',
    'owner',
    'edit_sale',
    public.test_window_payload('d5d5d5d5-0000-4000-8000-000000000001',
                               500, 5000, 5000, now() - interval '5 minutes')
  ),
  'past_window',
  'المالك بلا حد زمني → مش past_window'
);

-- (4) إلغاء فاتورة من غير صلاحية void_sale → permission_denied (بند 6).
-- الاختبار ده كان في المصفوفة وبقى هنا: المحل هنا مستقل، فمفيش عملية تانية
-- بتشارك نفس op_id ولا فاتورة سابقة بتغيّر النتيجة.
-- المهلة ترجع يوم كامل هنا: الاختبار ده بيقيس الصلاحية، والفاتورة دي قديمة
-- فالمهلة كانت هترفض قبلها.
update public.settings set value = jsonb_build_object('minutes', 1440)
where shop_id = 'a5a5a5a5-0000-4000-8000-000000000001'
  and key = 'cashier_undo_minutes';

update public.cashier_permissions set allowed = false
where shop_id = 'a5a5a5a5-0000-4000-8000-000000000001' and action = 'void_sale';

select is(
  public.validate_edit_operation(
    'a5a5a5a5-0000-4000-8000-000000000001',
    'e5e5e5e5-0000-4000-8000-000000000002',
    'cashier',
    'void_sale',
    jsonb_build_object(
      'kind', 'void_sale',
      'op_id', gen_random_uuid(),
      'performed_at', now(),
      'sale_id', 'd5d5d5d5-0000-4000-8000-000000000001',
      'device_code', 'C1',
      'base_snapshot', public.test_window_base('d5d5d5d5-0000-4000-8000-000000000001'),
      'settle', 'credit'
    )
  ),
  'permission_denied',
  'إلغاء فاتورة من غير صلاحية void_sale → permission_denied'
);

-- ---------- تغيير العميل: الفائض بيرد لصاحب الدين القديم (بند 4) ----------
insert into public.customers (id, shop_id, name) values
  ('c5c5c5c5-0000-4000-8000-000000000001', 'a5a5a5a5-0000-4000-8000-000000000001', 'قديم'),
  ('c5c5c5c5-0000-4000-8000-000000000002', 'a5a5a5a5-0000-4000-8000-000000000001', 'جديد');

-- فاتورة آجلة 100 جنيه على العميل القديم، ودفع 40 منها قبل التغيير.
insert into public.sales
  (id, shop_id, receipt_no, business_date, status, customer_id, owner_device_code,
   finalized_at, total, paid_cash, on_credit, rev, created_by)
values
  ('d5d5d5d5-0000-4000-8000-000000000002', 'a5a5a5a5-0000-4000-8000-000000000001', 'W-2',
   current_date, 'final', 'c5c5c5c5-0000-4000-8000-000000000001', 'C1',
   now() - interval '10 minutes', 10000, 0, 10000, 0, 'e5e5e5e5-0000-4000-8000-000000000002');

insert into public.sale_lines
  (id, shop_id, sale_id, product_id, name_snapshot, unit, qty, original_price_snapshot,
   price_snapshot, line_total)
values
  ('d5d5d5d5-0000-4000-8000-000000000012', 'a5a5a5a5-0000-4000-8000-000000000001',
   'd5d5d5d5-0000-4000-8000-000000000002', 'b5b5b5b5-0000-4000-8000-000000000001',
   'لحمة', 'kg', 1000, 10000, 10000, 10000);

insert into public.customer_ledger
  (id, shop_id, customer_id, amount, reason, ref_id, business_date, at, created_by)
values
  ('d5d5d5d5-0000-4000-8000-000000000031', 'a5a5a5a5-0000-4000-8000-000000000001',
   'c5c5c5c5-0000-4000-8000-000000000001', 10000, 'sale_credit',
   'd5d5d5d5-0000-4000-8000-000000000002', current_date, now() - interval '10 minutes',
   'e5e5e5e5-0000-4000-8000-000000000002'),
  ('d5d5d5d5-0000-4000-8000-000000000032', 'a5a5a5a5-0000-4000-8000-000000000001',
   'c5c5c5c5-0000-4000-8000-000000000001', -4000, 'collection',
   'd5d5d5d5-0000-4000-8000-0000000000aa', current_date, now() - interval '5 minutes',
   'e5e5e5e5-0000-4000-8000-000000000002');

select is(
  public.validate_edit_operation(
    'a5a5a5a5-0000-4000-8000-000000000001',
    'e5e5e5e5-0000-4000-8000-000000000001',
    'owner',
    'change_customer',
    jsonb_build_object(
      'kind', 'change_customer',
      'op_id', 'a5a5a5a5-0000-4000-8000-0000000000a1',
      'performed_at', now(),
      'sale_id', 'd5d5d5d5-0000-4000-8000-000000000002',
      'device_code', 'C1',
      'base_snapshot', public.test_window_base('d5d5d5d5-0000-4000-8000-000000000002'),
      'customer_id', 'c5c5c5c5-0000-4000-8000-000000000002',
      'settle', 'refund', 'refund_amount', 4000
    )
  ),
  null,
  'تغيير العميل لعميل من نفس المحل → مقبول'
);

select public.execute_edit_operation(
  'a5a5a5a5-0000-4000-8000-000000000001',
  'e5e5e5e5-0000-4000-8000-000000000001',
  'owner',
  'change_customer',
  jsonb_build_object(
    'kind', 'change_customer',
    'op_id', 'a5a5a5a5-0000-4000-8000-0000000000a1',
    'performed_at', now(),
    'sale_id', 'd5d5d5d5-0000-4000-8000-000000000002',
    'device_code', 'C1',
    'base_snapshot', public.test_window_base('d5d5d5d5-0000-4000-8000-000000000002'),
    'customer_id', 'c5c5c5c5-0000-4000-8000-000000000002',
    'settle', 'refund', 'refund_amount', 4000
  ),
  'a5a5a5a5-0000-4000-8000-0000000000a1'
);

select is(
  (select l.customer_id::text from public.customer_ledger l
   where l.ref_id = 'a5a5a5a5-0000-4000-8000-0000000000a1' and l.amount = 4000),
  'c5c5c5c5-0000-4000-8000-000000000001',
  'رد الفائض اتحسب على العميل القديم اللي كان عليه الدين'
);

-- ---------- السطور الناقصة والمشالة (بند 1) ----------
-- فاتورة بسطرين مفتوحين، وحمولة فيها سطر واحد بس: الشيل لازم يكون صريح.
insert into public.sales
  (id, shop_id, receipt_no, business_date, status, customer_id, owner_device_code,
   finalized_at, total, paid_cash, on_credit, rev, created_by)
values
  ('d5d5d5d5-0000-4000-8000-000000000003', 'a5a5a5a5-0000-4000-8000-000000000001', 'W-3',
   current_date, 'final', null, 'C1', now(), 20000, 20000, 0, 0,
   'e5e5e5e5-0000-4000-8000-000000000002'),
  ('d5d5d5d5-0000-4000-8000-000000000004', 'a5a5a5a5-0000-4000-8000-000000000001', 'W-4',
   current_date, 'final', null, 'C1', now(), 10000, 10000, 0, 0,
   'e5e5e5e5-0000-4000-8000-000000000002');

insert into public.sale_lines
  (id, shop_id, sale_id, product_id, name_snapshot, unit, qty, original_price_snapshot,
   price_snapshot, line_total, removed_at)
values
  ('d5d5d5d5-0000-4000-8000-000000000013', 'a5a5a5a5-0000-4000-8000-000000000001',
   'd5d5d5d5-0000-4000-8000-000000000003', 'b5b5b5b5-0000-4000-8000-000000000001',
   'لحمة', 'kg', 1000, 10000, 10000, 10000, null),
  ('d5d5d5d5-0000-4000-8000-000000000014', 'a5a5a5a5-0000-4000-8000-000000000001',
   'd5d5d5d5-0000-4000-8000-000000000003', 'b5b5b5b5-0000-4000-8000-000000000001',
   'لحمة', 'kg', 1000, 10000, 10000, 10000, null),
  ('d5d5d5d5-0000-4000-8000-000000000015', 'a5a5a5a5-0000-4000-8000-000000000001',
   'd5d5d5d5-0000-4000-8000-000000000004', 'b5b5b5b5-0000-4000-8000-000000000001',
   'لحمة', 'kg', 1000, 10000, 10000, 10000, now());

select is(
  public.validate_edit_operation(
    'a5a5a5a5-0000-4000-8000-000000000001',
    'e5e5e5e5-0000-4000-8000-000000000001',
    'owner',
    'edit_sale',
    jsonb_build_object(
      'kind', 'edit_sale',
      'op_id', gen_random_uuid(),
      'performed_at', now(),
      'sale_id', 'd5d5d5d5-0000-4000-8000-000000000003',
      'device_code', 'C1',
      'base_snapshot', public.test_window_base('d5d5d5d5-0000-4000-8000-000000000003'),
      'lines', jsonb_build_array(jsonb_build_object(
        'line_id', 'd5d5d5d5-0000-4000-8000-000000000013',
        'product_id', 'b5b5b5b5-0000-4000-8000-000000000001',
        'qty', 1000, 'unit', 'kg', 'price', 10000, 'original_price', 10000,
        'removed', false)),
      'total', 10000, 'paid_cash', 10000, 'on_credit', 0,
      'customer_id', null, 'settle', 'credit'
    )
  ),
  'lines_incomplete',
  'سطر حيّ غايب من الحمولة → lines_incomplete بدل حذف صامت'
);

-- فاتورة فيها سطر مشال أصلًا: الحمولة اللي بتجيبه «مشال» مش بترجع line_removed.
select isnt(
  public.validate_edit_operation(
    'a5a5a5a5-0000-4000-8000-000000000001',
    'e5e5e5e5-0000-4000-8000-000000000001',
    'owner',
    'edit_sale',
    jsonb_build_object(
      'kind', 'edit_sale',
      'op_id', gen_random_uuid(),
      'performed_at', now(),
      'sale_id', 'd5d5d5d5-0000-4000-8000-000000000004',
      'device_code', 'C1',
      'base_snapshot', public.test_window_base('d5d5d5d5-0000-4000-8000-000000000004'),
      'lines', jsonb_build_array(
        jsonb_build_object(
          'line_id', 'd5d5d5d5-0000-4000-8000-000000000015',
          'product_id', 'b5b5b5b5-0000-4000-8000-000000000001',
          'qty', 1000, 'unit', 'kg', 'price', 10000, 'original_price', 10000,
          'removed', true),
        jsonb_build_object(
          'line_id', 'd5d5d5d5-0000-4000-8000-000000000016',
          'product_id', 'b5b5b5b5-0000-4000-8000-000000000001',
          'qty', 500, 'unit', 'kg', 'price', 10000, 'original_price', 10000,
          'removed', false)),
      'total', 5000, 'paid_cash', 5000, 'on_credit', 0,
      'customer_id', null, 'settle', 'credit'
    )
  ),
  'line_removed',
  'فاتورة فيها سطر مشال تقبل تعديل لاحق (الحمولة بتبعت المشال معاها)'
);

-- ---------- كاشير مايشوفش فاتورة زميله في الرد (بند 1) ----------
set local role authenticated;
set local request.jwt.claims = '{"sub":"e5e5e5e5-0000-4000-8000-000000000003"}';
select is(
  public.apply_operation(jsonb_build_object(
    'kind', 'edit_sale',
    'op_id', 'a5a5a5a5-0000-4000-8000-0000000000b1',
    'performed_at', now(),
    'sale_id', 'd5d5d5d5-0000-4000-8000-000000000001',
    'device_code', 'C1',
    'base_snapshot', public.test_window_base('d5d5d5d5-0000-4000-8000-000000000001'),
    'lines', jsonb_build_array(jsonb_build_object(
      'line_id', 'd5d5d5d5-0000-4000-8000-000000000011',
      'product_id', 'b5b5b5b5-0000-4000-8000-000000000001',
      'qty', 500, 'unit', 'kg', 'price', 10000, 'original_price', 10000,
      'removed', false)),
    'total', 5000, 'paid_cash', 5000, 'on_credit', 0,
    'customer_id', null, 'settle', 'credit'
  ))->>'reason',
  'not_sale_owner',
  'كاشير يعدّل فاتورة زميله → not_sale_owner'
);

select is(
  (public.apply_operation(jsonb_build_object(
    'kind', 'edit_sale',
    'op_id', 'a5a5a5a5-0000-4000-8000-0000000000b2',
    'performed_at', now(),
    'sale_id', 'd5d5d5d5-0000-4000-8000-000000000001',
    'device_code', 'C1',
    'base_snapshot', public.test_window_base('d5d5d5d5-0000-4000-8000-000000000001'),
    'lines', jsonb_build_array(jsonb_build_object(
      'line_id', 'd5d5d5d5-0000-4000-8000-000000000011',
      'product_id', 'b5b5b5b5-0000-4000-8000-000000000001',
      'qty', 500, 'unit', 'kg', 'price', 10000, 'original_price', 10000,
      'removed', false)),
    'total', 5000, 'paid_cash', 5000, 'on_credit', 0,
    'customer_id', null, 'settle', 'credit'
  ))->'current'),
  'null'::jsonb,
  'رد الرفض مافيهوش حالة الفاتورة لكاشير مش صاحبها'
);

reset role;

-- ---------- حمولة شكلها غلط بترفض بدل ما تعلّق الطابور (بند 1) ----------
select is(
  public.validate_edit_operation(
    'a5a5a5a5-0000-4000-8000-000000000001',
    'e5e5e5e5-0000-4000-8000-000000000001',
    'owner',
    'edit_sale',
    jsonb_build_object(
      'kind', 'edit_sale',
      'op_id', gen_random_uuid(),
      'performed_at', now(),
      'sale_id', 'd5d5d5d5-0000-4000-8000-000000000001',
      'device_code', 'C1',
      'base_snapshot', public.test_window_base('d5d5d5d5-0000-4000-8000-000000000001'),
      'lines', jsonb_build_array(jsonb_build_object(
        'line_id', 'd5d5d5d5-0000-4000-8000-000000000011',
        'product_id', 'b5b5b5b5-0000-4000-8000-000000000001',
        'qty', 1000, 'unit', 'kg', 'price', 10000, 'original_price', 10000,
        'removed', false)),
      'total', 10000, 'paid_cash', 'abc', 'on_credit', 0,
      'customer_id', null, 'settle', 'credit'
    )
  ),
  'bad_payload',
  'paid_cash غير رقمي → bad_payload مش استثناء بيعلّق الطابور'
);

-- ---------- الاعتمادية المعلّقة ما تحرقش op_id (بند 1) ----------
set local role authenticated;
set local request.jwt.claims = '{"sub":"e5e5e5e5-0000-4000-8000-000000000001"}';
select is(
  public.apply_operation(jsonb_build_object(
    'kind', 'edit_sale',
    'op_id', 'a5a5a5a5-0000-4000-8000-0000000000c1',
    'performed_at', now(),
    'sale_id', 'd5d5d5d5-0000-4000-8000-000000000001',
    'device_code', 'C1',
    'base_snapshot', public.test_window_base('d5d5d5d5-0000-4000-8000-000000000001'),
    'lines', jsonb_build_array(jsonb_build_object(
      'line_id', 'd5d5d5d5-0000-4000-8000-000000000011',
      'product_id', 'b5b5b5b5-0000-4000-8000-000000000001',
      'qty', 1000, 'unit', 'kg', 'price', 10000, 'original_price', 10000,
      'removed', false)),
    'total', 10000, 'paid_cash', 10000, 'on_credit', 0,
    'customer_id', null, 'settle', 'credit',
    'depends_on', jsonb_build_array('a5a5a5a5-0000-4000-8000-0000000000ff')
  ))->>'status',
  'deferred',
  'اعتمادية لسه ما اترفعتش → deferred مش rejected'
);

reset role;

select is(
  (select count(*) from public.applied_ops a
   where a.id = 'a5a5a5a5-0000-4000-8000-0000000000c1'),
  0::bigint,
  'op_id اتحرر: إعادة الإرسال مش هترجع already_rejected'
);

select * from finish();
rollback;

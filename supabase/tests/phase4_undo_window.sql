-- المرحلة 4 (بند 1 و4): مهلة التراجع — استدعاء مباشر لـ`validate_edit_operation`.
--
-- الملف ده بمعزل عن `phase4_edit_contract.sql` عمدًا: المحل والفاتورة والمستخدمين
-- والعمليات كلها هنا، ومفيش أي اعتماد على تسلسل المصفوفة. السبب إن اختبار المهلة
-- في الملف التاني كان بيتأثر بعمليات سابقة (op_id متكرر وحالة فاتورة)، وده كان
-- بيخلي «تعديل بعد المهلة» يعدّي من غير ما حد ياخد باله.
begin;
set search_path = public, extensions;
select plan(4);

insert into public.shops (id, name) values
  ('a5a5a5a5-0000-4000-8000-000000000001', 'shop-p4-window');

insert into auth.users (id, email) values
  ('e5e5e5e5-0000-4000-8000-000000000001', 'p4w-owner@test.local'),
  ('e5e5e5e5-0000-4000-8000-000000000002', 'p4w-cash@test.local');

insert into public.shop_members (id, user_id, shop_id, display_name, role) values
  ('f5f5f5f5-0000-4000-8000-000000000001', 'e5e5e5e5-0000-4000-8000-000000000001',
   'a5a5a5a5-0000-4000-8000-000000000001', 'مالك', 'owner'),
  ('f5f5f5f5-0000-4000-8000-000000000002', 'e5e5e5e5-0000-4000-8000-000000000002',
   'a5a5a5a5-0000-4000-8000-000000000001', 'كاشير', 'cashier');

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

-- المهلة دقيقة واحدة، مكتوبة مباشرة (الـtrigger في 0068 بيصون الشكل).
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
    'base_snapshot', public.sale_base_snapshot(p_sale),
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
      'base_snapshot', public.sale_base_snapshot('d5d5d5d5-0000-4000-8000-000000000001'),
      'settle', 'credit'
    )
  ),
  'permission_denied',
  'إلغاء فاتورة من غير صلاحية void_sale → permission_denied'
);

select * from finish();
rollback;

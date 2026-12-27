-- المرحلة 4 (بند 7): معاينة التسوية على بطاقة المراجعة (0079).
--
-- بيقيس: حساب الفائض ومستلمه بنفس قواعد التحقق والتنفيذ، وقصّ الرد على الفائض،
-- وختم المعاينة في `before_snapshot` من أي مسار إدخال، ومنع anon من الدالة.
begin;
set search_path = public, extensions;
select plan(15);

insert into public.shops (id, name) values
  ('a9a9a9a9-0000-4000-8000-000000000001', 'shop-p4s');

insert into auth.users (id, email) values
  ('e9e9e9e9-0000-4000-8000-000000000001', 'p4s-owner@test.local'),
  ('e9e9e9e9-0000-4000-8000-000000000002', 'p4s-cash@test.local');

insert into public.shop_members (id, user_id, shop_id, display_name, role) values
  ('f9f9f9f9-0000-4000-8000-000000000001', 'e9e9e9e9-0000-4000-8000-000000000001',
   'a9a9a9a9-0000-4000-8000-000000000001', 'مالك', 'owner'),
  ('f9f9f9f9-0000-4000-8000-000000000002', 'e9e9e9e9-0000-4000-8000-000000000002',
   'a9a9a9a9-0000-4000-8000-000000000001', 'كاشير', 'cashier');

insert into public.products (id, shop_id, name, unit, price, sort) values
  ('b9b9b9b9-0000-4000-8000-000000000001', 'a9a9a9a9-0000-4000-8000-000000000001',
   'لحمة', 'kg', 10000, 1);

insert into public.customers (id, shop_id, name) values
  ('c9c9c9c9-0000-4000-8000-000000000001', 'a9a9a9a9-0000-4000-8000-000000000001', 'أحمد'),
  ('c9c9c9c9-0000-4000-8000-000000000002', 'a9a9a9a9-0000-4000-8000-000000000001', 'منى');

-- فاتورة آجلة للعميل أحمد، وفاتورة نقدية بلا عميل.
insert into public.sales
  (id, shop_id, receipt_no, business_date, status, customer_id, owner_device_code,
   finalized_at, total, paid_cash, on_credit, rev, created_by)
values
  ('d9d9d9d9-0000-4000-8000-000000000001', 'a9a9a9a9-0000-4000-8000-000000000001', 'P4S-1',
   current_date, 'final', 'c9c9c9c9-0000-4000-8000-000000000001', 'A1', now(),
   10000, 0, 10000, 1, 'e9e9e9e9-0000-4000-8000-000000000002'),
  ('d9d9d9d9-0000-4000-8000-000000000002', 'a9a9a9a9-0000-4000-8000-000000000001', 'P4S-2',
   current_date, 'final', null, 'A1', now(),
   5000, 5000, 0, 1, 'e9e9e9e9-0000-4000-8000-000000000002');

-- أحمد دفع 25000 تحصيل، فرصيده بعد شيل دين الفاتورة سالب: 10000 − 25000 − 10000.
insert into public.customer_ledger
  (id, shop_id, customer_id, amount, reason, ref_id, business_date, at, created_by)
values
  ('d9d9d9d9-0000-4000-8000-000000000031', 'a9a9a9a9-0000-4000-8000-000000000001',
   'c9c9c9c9-0000-4000-8000-000000000001', 10000, 'sale_credit',
   'd9d9d9d9-0000-4000-8000-000000000001', current_date, now(),
   'e9e9e9e9-0000-4000-8000-000000000002'),
  ('d9d9d9d9-0000-4000-8000-000000000032', 'a9a9a9a9-0000-4000-8000-000000000001',
   'c9c9c9c9-0000-4000-8000-000000000001', -25000, 'collection', null, current_date, now(),
   'e9e9e9e9-0000-4000-8000-000000000002');

-- (١) تغيير العميل: الفائض على العميل القديم ومستلمه هو هو.
select is(
  public.settlement_preview(
    'a9a9a9a9-0000-4000-8000-000000000001', 'change_customer',
    jsonb_build_object('sale_id', 'd9d9d9d9-0000-4000-8000-000000000001',
                       'customer_id', 'c9c9c9c9-0000-4000-8000-000000000002',
                       'settle', 'credit')
  ),
  jsonb_build_object('blocked', null, 'surplus', 25000, 'refund', 0,
                     'refund_requested', 0, 'credit_left', 25000, 'settle', 'credit',
                     'customer_id', 'c9c9c9c9-0000-4000-8000-000000000001'),
  'تغيير العميل: الفائض بيتحسب على العميل القديم وهو مستلمه'
);

-- (٢) تعديل بيغيّر العميل: نفس القاعدة.
select is(
  public.settlement_preview(
    'a9a9a9a9-0000-4000-8000-000000000001', 'edit_sale',
    jsonb_build_object('sale_id', 'd9d9d9d9-0000-4000-8000-000000000001',
                       'customer_id', 'c9c9c9c9-0000-4000-8000-000000000002',
                       'on_credit', 10000, 'settle', 'credit')
  )->>'surplus',
  '25000',
  'تعديل بيغيّر العميل: الفائض على العميل القديم'
);

-- (٣) رد نقدي جزئي: الرد بيتقصّ على الفائض والباقي بيفضل رصيدًا دائنًا.
select is(
  public.settlement_preview(
    'a9a9a9a9-0000-4000-8000-000000000001', 'change_customer',
    jsonb_build_object('sale_id', 'd9d9d9d9-0000-4000-8000-000000000001',
                       'customer_id', 'c9c9c9c9-0000-4000-8000-000000000002',
                       'settle', 'refund', 'refund_amount', 40000)
  ),
  -- (م-3/م-4) السيرفر بيرفض الرد الأكبر من الفائض (`refund_exceeds_surplus`)،
  -- فالمعاينة بتقول كده بدل ما تعرض رقمًا مقصوصًا التنفيذ ما بيعملوش.
  jsonb_build_object('blocked', 'refund_exceeds_surplus', 'surplus', 25000, 'refund', 0,
                     'refund_requested', 40000, 'credit_left', 0, 'settle', 'refund',
                     'customer_id', 'c9c9c9c9-0000-4000-8000-000000000001'),
  'رد أكبر من الفائض: البطاقة بتتحسب ممنوعة مش مقصوصة'
);

select is(
  public.settlement_preview(
    'a9a9a9a9-0000-4000-8000-000000000001', 'change_customer',
    jsonb_build_object('sale_id', 'd9d9d9d9-0000-4000-8000-000000000001',
                       'customer_id', 'c9c9c9c9-0000-4000-8000-000000000002',
                       'settle', 'refund', 'refund_amount', 10000)
  )->>'credit_left',
  '15000',
  'رد جزئي: الباقي بيفضل رصيدًا دائنًا'
);

-- (٤) فاتورة نقدية بلا عميل: مفيش فائض.
select is(
  public.settlement_preview(
    'a9a9a9a9-0000-4000-8000-000000000001', 'void_sale',
    jsonb_build_object('sale_id', 'd9d9d9d9-0000-4000-8000-000000000002')
  )->>'surplus',
  '0',
  'فاتورة نقدية بلا عميل: مفيش فائض'
);

-- (٥) أنواع الدفتر مالهاش تسوية.
select is(
  public.settlement_preview(
    'a9a9a9a9-0000-4000-8000-000000000001', 'void_collection',
    jsonb_build_object('entry_id', 'd9d9d9d9-0000-4000-8000-000000000032')
  ),
  null,
  'إلغاء التحصيل: مفيش معاينة تسوية'
);

-- (٦) الختم على صف المراجعة، من أي مسار إدخال.
insert into public.applied_ops (id, status) values
  ('09999999-0000-4000-8000-000000000001', 'review'),
  ('09999999-0000-4000-8000-000000000002', 'review');

insert into public.review_queue
  (id, shop_id, op_id, kind, payload, before_snapshot, "by", performed_at, reason, status)
values
  ('08999999-0000-4000-8000-000000000001', 'a9a9a9a9-0000-4000-8000-000000000001',
   '09999999-0000-4000-8000-000000000001', 'change_customer',
   jsonb_build_object('sale_id', 'd9d9d9d9-0000-4000-8000-000000000001',
                      'customer_id', 'c9c9c9c9-0000-4000-8000-000000000002',
                      'settle', 'credit'),
   null, 'e9e9e9e9-0000-4000-8000-000000000002', now(), 'late_arrival', 'pending');

select is(
  (select before_snapshot->'settlement' from public.review_queue
    where op_id = '09999999-0000-4000-8000-000000000001'),
  jsonb_build_object('blocked', null, 'surplus', 25000, 'refund', 0,
                     'refund_requested', 0, 'credit_left', 25000, 'settle', 'credit',
                     'customer_id', 'c9c9c9c9-0000-4000-8000-000000000001'),
  'البطاقة بتتخزن وفيها معاينة التسوية'
);

-- (٧) وفاتورة آجلة بإلغاء: الفائض على عميل الفاتورة.
select is(
  public.settlement_preview(
    'a9a9a9a9-0000-4000-8000-000000000001', 'void_sale',
    jsonb_build_object('sale_id', 'd9d9d9d9-0000-4000-8000-000000000001')
  )->>'surplus',
  '25000',
  'إلغاء فاتورة آجلة: الفائض على عميلها'
);

-- (٨) والختم حتى بفائض صفر.
insert into public.review_queue
  (id, shop_id, op_id, kind, payload, before_snapshot, "by", performed_at, reason, status)
values
  ('08999999-0000-4000-8000-000000000002', 'a9a9a9a9-0000-4000-8000-000000000001',
   '09999999-0000-4000-8000-000000000002', 'void_sale',
   jsonb_build_object('sale_id', 'd9d9d9d9-0000-4000-8000-000000000002'),
   null, 'e9e9e9e9-0000-4000-8000-000000000002', now(), 'late_arrival', 'pending');

select is(
  (select coalesce(before_snapshot ? 'settlement', false) from public.review_queue
    where op_id = '09999999-0000-4000-8000-000000000002'),
  true,
  'الختم موجود حتى بفائض صفر'
);

-- (٩) حمولة مشوّهة ما تكسرش إدخال البطاقة، والختم بيتحسب بالآمن.
insert into public.applied_ops (id, status) values
  ('09999999-0000-4000-8000-000000000003', 'review');

insert into public.review_queue
  (id, shop_id, op_id, kind, payload, before_snapshot, "by", performed_at, reason, status)
values
  ('08999999-0000-4000-8000-000000000003', 'a9a9a9a9-0000-4000-8000-000000000001',
   '09999999-0000-4000-8000-000000000003', 'edit_sale',
   jsonb_build_object('sale_id', 'd9d9d9d9-0000-4000-8000-000000000001',
                      'customer_id', 'c9c9c9c9-0000-4000-8000-000000000001',
                      'on_credit', 'abc', 'refund_amount', 1.5, 'settle', 'refund'),
   null, 'e9e9e9e9-0000-4000-8000-000000000002', now(), 'member_inactive', 'pending');

select is(
  (select before_snapshot->'settlement'->>'surplus' from public.review_queue
    where op_id = '09999999-0000-4000-8000-000000000003'),
  '25000',
  'حمولة مشوّهة: البطاقة اتخزنت والمعاينة اتحسبت من غير رمي'
);

-- (٩) و(١٠) الدالة مش متاحة للعميل.
select is(
  has_function_privilege('anon', 'public.settlement_preview(uuid, text, jsonb)', 'execute'),
  false,
  'anon ما بينفذش settlement_preview'
);

select is(
  has_function_privilege('authenticated', 'public.settlement_preview(uuid, text, jsonb)',
                         'execute'),
  false,
  'authenticated ما بينفذش settlement_preview'
);

-- (١٢) فائض صفر مع رد مطلوب: البطاقة ممنوعة (ل-19: الترقيم كان قافز).
select is(
  public.settlement_preview(
    'a9a9a9a9-0000-4000-8000-000000000001', 'void_sale',
    jsonb_build_object('sale_id', 'd9d9d9d9-0000-4000-8000-000000000002',
                       'settle', 'refund', 'refund_amount', 700)
  ),
  -- (م-4) رد مطلوب أكبر من فائض صفر: 0076 بيرفضه refund_exceeds_surplus، فالبطاقة
  -- بتقول ممنوعة بدل ما تعد بأرقام تنفيذ.
  jsonb_build_object('blocked', 'refund_exceeds_surplus', 'surplus', 0, 'refund', 0,
                     'credit_left', 0, 'refund_requested', 700,
                     'settle', 'refund', 'customer_id', null),
  'فائض صفر مع رد مطلوب: البطاقة ممنوعة مش ناجحة'
);

-- (١٣) و(١٤) نوع مش تسوية ما بيتختمش أصلًا.
insert into public.applied_ops (id, status) values
  ('09999999-0000-4000-8000-000000000004', 'review');

insert into public.review_queue
  (id, shop_id, op_id, kind, payload, before_snapshot, "by", performed_at, reason, status)
values
  ('08999999-0000-4000-8000-000000000004', 'a9a9a9a9-0000-4000-8000-000000000001',
   '09999999-0000-4000-8000-000000000004', 'void_collection',
   jsonb_build_object('entry_id', 'd9d9d9d9-0000-4000-8000-000000000032'),
   null, 'e9e9e9e9-0000-4000-8000-000000000002', now(), 'late_arrival', 'pending');

select is(
  (select coalesce(before_snapshot ? 'settlement', false) from public.review_queue
    where op_id = '09999999-0000-4000-8000-000000000004'),
  false,
  'نوع مش تسوية ما بيتختمش'
);

select is(
  public.settlement_preview(
    'a9a9a9a9-0000-4000-8000-000000000001', 'edit_sale',
    jsonb_build_object('sale_id', 'd9d9d9d9-0000-4000-8000-000000000001',
                       'customer_id', 'c9c9c9c9-0000-4000-8000-000000000001',
                       'on_credit', 0, 'settle', 'credit', 'refund_amount', 40000)
  )->>'refund_requested',
  '40000',
  'credit: المطلوب بيتسجل للعرض والسيرفر بينفذ صفر رد'
);

select * from finish();
rollback;

-- المرحلة 3 (بند 12) — فجوة صلاحيات الكاشير: 0034.
--
-- اللي بيتقاس هنا هو الاتجاه اللي المشروع اتقرر فيه: الشاشات كانت أضيق من
-- السيرفر، فالسيرفر بيتضيّق عليها. الأصناف وحد الدين وتعديل العميل وإيقافه
-- بقت `owner_only` حتى لو مفتاح الكاشير مفتوح، و`add_customer` فضل يفتح
-- الإضافة بس. والرفض نهائي (مش مراجعة) لأن ده مش مفتاح ناقص يتفتح بقرار.
begin;
set search_path = public, extensions;
select plan(18);

insert into public.shops (id, name) values
  ('33333333-3333-4333-8333-333333333333', 'shop-scope');

insert into auth.users (id, email) values
  ('aaaa0000-0000-4000-8000-000000000001', 'scope-owner@test.local'),
  ('aaaa0000-0000-4000-8000-000000000002', 'scope-cashier@test.local');

insert into public.shop_members (id, user_id, shop_id, display_name, role) values
  ('bbbb0000-0000-4000-8000-000000000001', 'aaaa0000-0000-4000-8000-000000000001',
   '33333333-3333-4333-8333-333333333333', 'مالك', 'owner'),
  ('bbbb0000-0000-4000-8000-000000000002', 'aaaa0000-0000-4000-8000-000000000002',
   '33333333-3333-4333-8333-333333333333', 'كاشير', 'cashier');

-- المالك بيمنح الكاشير المفتاحين اللي كانوا بيفتحوا الشاشات المقفولة.
update public.cashier_permissions set allowed = true
 where shop_id = '33333333-3333-4333-8333-333333333333'
   and action in ('manage_products', 'set_credit_limit');

insert into public.products (id, shop_id, name, unit, price, sort) values
  ('cccc0000-0000-4000-8000-000000000001', '33333333-3333-4333-8333-333333333333',
   'لحمة', 'kg', 12000, 1);

insert into public.customers (id, shop_id, name) values
  ('dddd0000-0000-4000-8000-000000000001', '33333333-3333-4333-8333-333333333333', 'أحمد');

-- ---------- كاشير عنده المفتاحين: كل الأنواع دي مرفوضة ----------

set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaa0000-0000-4000-8000-000000000002"}';

-- 1. إضافة صنف.
select is(
  (public.apply_operation('{"kind":"create_product","op_id":"a3000000-0000-4000-8000-000000000001","name":"بصل","unit":"kg"}'::jsonb))->>'reason',
  'owner_only',
  'كاشير بـmanage_products ما يضيفش صنف'
);

-- 1ب. والحالة نفسها: رفض نهائي، مش صف مراجعة.
select is(
  (public.apply_operation('{"kind":"create_product","op_id":"a3000000-0000-4000-8000-000000000001","name":"بصل","unit":"kg"}'::jsonb))->>'status',
  'rejected',
  'إعادة نفس العملية بترجّع الحالة المخزنة rejected، مش review'
);

-- 2. تعديل صنف.
select is(
  (public.apply_operation('{"kind":"update_product","op_id":"a3000000-0000-4000-8000-000000000002","product_id":"cccc0000-0000-4000-8000-000000000001","name":"لحمة بلدي"}'::jsonb))->>'reason',
  'owner_only',
  'كاشير بـmanage_products ما يعدّلش صنف'
);

-- 3. إيقاف صنف.
select is(
  (public.apply_operation('{"kind":"set_product_active","op_id":"a3000000-0000-4000-8000-000000000003","product_id":"cccc0000-0000-4000-8000-000000000001","active":false}'::jsonb))->>'reason',
  'owner_only',
  'كاشير بـmanage_products ما يوقفش صنف'
);

-- 4. ترتيب الأصناف.
select is(
  (public.apply_operation('{"kind":"reorder_products","op_id":"a3000000-0000-4000-8000-000000000004","items":[{"product_id":"cccc0000-0000-4000-8000-000000000001","sort":2}]}'::jsonb))->>'reason',
  'owner_only',
  'كاشير بـmanage_products ما يرتّبش الأصناف'
);

-- 5. حد الدين.
select is(
  (public.apply_operation('{"kind":"set_credit_limit","op_id":"a3000000-0000-4000-8000-000000000005","customer_id":"dddd0000-0000-4000-8000-000000000001","credit_limit":5000,"base_credit_limit":null}'::jsonb))->>'reason',
  'owner_only',
  'كاشير بـset_credit_limit ما يحددش الحد'
);

-- 6. تعديل العميل.
select is(
  (public.apply_operation('{"kind":"update_customer","op_id":"a3000000-0000-4000-8000-000000000006","customer_id":"dddd0000-0000-4000-8000-000000000001","name":"أحمد علي"}'::jsonb))->>'reason',
  'owner_only',
  'كاشير ما يعدّلش بيانات عميل'
);

-- 7. إيقاف العميل.
select is(
  (public.apply_operation('{"kind":"set_customer_active","op_id":"a3000000-0000-4000-8000-000000000007","customer_id":"dddd0000-0000-4000-8000-000000000001","active":false}'::jsonb))->>'reason',
  'owner_only',
  'كاشير ما يوقفش عميل'
);

-- 8. اللي فضل مفتوح للكاشير: إضافة عميل (add_customer).
select is(
  (public.apply_operation('{"kind":"create_customer","op_id":"a3000000-0000-4000-8000-000000000008","name":"منى","phone":"01111111111"}'::jsonb))->>'status',
  'applied',
  'كاشير يضيف عميل → applied'
);

-- 9. وأسعار اليوم (daily_prices) لسه مفتوحة.
select is(
  (public.apply_operation('{"kind":"set_prices","op_id":"a3000000-0000-4000-8000-000000000009","items":[{"product_id":"cccc0000-0000-4000-8000-000000000001","price":13000,"base_price":12000}]}'::jsonb))->>'status',
  'applied',
  'كاشير يغيّر سعر اليوم → applied'
);

-- 10. ولا واحدة من العمليات المرفوضة عملت صف مراجعة.
reset role;
select is(
  (select count(*)::int from public.review_queue q
   where q."by" = 'aaaa0000-0000-4000-8000-000000000002'),
  0,
  'الرفض نهائي: مفيش صفوف مراجعة للأنواع المالك-بس'
);

-- 11. ولا واحدة منهم غيّرت الجداول.
select is(
  (select count(*)::text || '|' || bool_and(p.active)::text
   from public.products p where p.shop_id = '33333333-3333-4333-8333-333333333333'),
  '1|true',
  'الأصناف ما اتلمستش من طلبات الكاشير'
);

select is(
  (select coalesce(c.credit_limit::text, 'NULL') || '|' || c.name || '|' || c.active::text
   from public.customers c where c.id = 'dddd0000-0000-4000-8000-000000000001'),
  'NULL|أحمد|true',
  'العميل ما اتلمسش: لا حد دين ولا اسم ولا إيقاف'
);

-- ---------- المالك بيعمل نفس الحاجات عادي ----------

set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaa0000-0000-4000-8000-000000000001"}';

select is(
  (public.apply_operation('{"kind":"update_product","op_id":"a3000000-0000-4000-8000-000000000010","product_id":"cccc0000-0000-4000-8000-000000000001","name":"لحمة بلدي"}'::jsonb))->>'status',
  'applied',
  'المالك يعدّل الصنف → applied'
);

select is(
  (public.apply_operation('{"kind":"set_credit_limit","op_id":"a3000000-0000-4000-8000-000000000011","customer_id":"dddd0000-0000-4000-8000-000000000001","credit_limit":5000,"base_credit_limit":null}'::jsonb))->>'status',
  'applied',
  'المالك يحدد حد الدين → applied'
);

-- ---------- والمفتاح الغايب لسه بيروح مراجعة (مش رفض) ----------

reset role;
update public.cashier_permissions set allowed = false
 where shop_id = '33333333-3333-4333-8333-333333333333' and action = 'add_customer';

set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaa0000-0000-4000-8000-000000000002"}';
select is(
  (public.apply_operation('{"kind":"create_customer","op_id":"a3000000-0000-4000-8000-000000000012","name":"سعيد"}'::jsonb))->>'reason',
  'permission_pending',
  'كاشير من غير add_customer: مراجعة، لأن ده مفتاح بيتفتح بقرار المالك'
);

-- ---------- مراجعة قديمة سببها permission_pending ----------
-- صف اتزرع كأنه اتعمل قبل 0034 وقت ما الكاشير كان معاه المفتاح. المالك
-- بيوافق عليه، والقرار بيتحقق بسلطته هو (مش بمفاتيح الكاشير الحالية).
reset role;
insert into public.review_queue
  (id, shop_id, op_id, kind, payload, before_snapshot, base_rev, "by",
   performed_at, received_at, reason, status)
values
  (gen_random_uuid(), '33333333-3333-4333-8333-333333333333',
   'a3000000-0000-4000-8000-000000000020', 'update_customer',
   '{"kind":"update_customer","op_id":"a3000000-0000-4000-8000-000000000020","customer_id":"dddd0000-0000-4000-8000-000000000001","name":"أحمد محمد"}'::jsonb,
   null, null, 'aaaa0000-0000-4000-8000-000000000002',
   now(), now(), 'permission_pending', 'pending');

set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaa0000-0000-4000-8000-000000000001"}';
select is(
  (public.decide_review('a3000000-0000-4000-8000-000000000020', 'approve', null))->>'status',
  'decided',
  'مراجعة permission_pending قديمة: المالك بيوافق فبتتنفّذ'
);

reset role;
select is(
  (select c.name from public.customers c where c.id = 'dddd0000-0000-4000-8000-000000000001'),
  'أحمد محمد',
  'القرار نفّذ العملية القديمة بسلطة المالك'
);

select * from finish();
rollback;

-- المرحلة 5 — دليل إن قواعد 0034 لسه شغالة بعد ترحيلات المرحلة 5.
--
-- المشكلة اللي الاختبار ده بيحرسها: `validate_operation` و`execute_operation`
-- و`apply_operation` بيتعاد تعريفهم في كل مرحلة. لو مرحلة كتبت النسخة على
-- أساس جسم قديم (0031) بدل اللي قبلها، قواعد 0034 (الأصناف وحد الدين مالك-بس)
-- بترجع للخلف في صمت — والملفات بتعدي، والقاعدة بتوسّع.
--
-- 0058 بينقل الاسم الحالي لـ`validate_operation_core` وبيفوّض له، فالمفروض
-- النسخة اللي بتتنفّذ على الأنواع القديمة هي 0034 بالحرف. الاختبار ده بيقيس
-- السلوك مش النص: كاشير ممنوح المفتاحين وبيرفض برضه.
begin;
set search_path = public, extensions;
select plan(3);

insert into public.shops (id, name) values
  ('55555555-5555-4555-8555-555555555555', 'shop-after-phase5');

insert into auth.users (id, email) values
  ('eeee0000-0000-4000-8000-000000000001', 'after-owner@test.local'),
  ('eeee0000-0000-4000-8000-000000000002', 'after-cashier@test.local');

insert into public.shop_members (id, user_id, shop_id, display_name, role) values
  ('ffff0000-0000-4000-8000-000000000001', 'eeee0000-0000-4000-8000-000000000001',
   '55555555-5555-4555-8555-555555555555', 'مالك', 'owner'),
  ('ffff0000-0000-4000-8000-000000000002', 'eeee0000-0000-4000-8000-000000000002',
   '55555555-5555-4555-8555-555555555555', 'كاشير', 'cashier');

-- الكاشير معاه المفتاحين اللي كانوا بيفتحوا الشاشات المقفولة قبل 0034.
update public.cashier_permissions set allowed = true
 where shop_id = '55555555-5555-4555-8555-555555555555'
   and action in ('manage_products', 'set_credit_limit');

insert into public.customers (id, shop_id, name) values
  ('dddd0000-0000-4000-8000-0000000000aa', '55555555-5555-4555-8555-555555555555', 'سعيد');

set local role authenticated;
set local request.jwt.claims = '{"sub":"eeee0000-0000-4000-8000-000000000002"}';

-- 1. الأصناف لسه مالك-بس بعد 0058–0064.
select is(
  (public.apply_operation(
     '{"kind":"create_product","op_id":"a4000000-0000-4000-8000-000000000001",
       "name":"بصل","unit":"kg"}'::jsonb))->>'reason',
  'owner_only',
  'بعد ترحيلات المرحلة 5: كاشير بـmanage_products ما يضيفش صنف'
);

-- 2. حد الدين لسه مالك-بس.
select is(
  (public.apply_operation(
     '{"kind":"set_credit_limit","op_id":"a4000000-0000-4000-8000-000000000002",
       "customer_id":"dddd0000-0000-4000-8000-0000000000aa","limit":50000}'::jsonb))->>'reason',
  'owner_only',
  'بعد ترحيلات المرحلة 5: كاشير بـset_credit_limit ما يحددش حد دين'
);

-- 3. والمالك بيفتح الشراء (نوع المرحلة 5) عادي — يعني التضييق على القديم مش
--    على الجديد، والتفويض لـ`validate_operation_core` شغال في الاتجاهين.
reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub":"eeee0000-0000-4000-8000-000000000001"}';
select is(
  (public.apply_operation(
     '{"kind":"create_supplier","op_id":"a4000000-0000-4000-8000-000000000003",
       "supplier_id":"a1000000-0000-4000-8000-0000000000cc","name":"مورد",
       "phone":null,"note":null}'::jsonb))->>'status',
  'applied',
  'المالك بيسجّل مورد جديد (نوع المرحلة 5) عادي'
);
reset role;

select * from finish();
rollback;

-- المرحلة 3: إعادة ربط الجهاز بعضو (0075، قرار عبده 27 ديسمبر).
--
-- الهدف: جهاز مربوط بعضو اتشال أو ساب المحل ما يفضلش ميت. المالك بس يقدر
-- ينقله، والعضو الجديد لازم يكون نشط في نفس المحل، والربط بيتكتب في `op_log`.
-- مسار «كود جهاز مدّعى» ما اترجعش: الفحص `device_member_ok` لسه بيمنع الجهاز
-- المربوط إنه يشتغل باسم عضو تاني.
begin;
set search_path = public, extensions;
select plan(9);

insert into public.shops (id, name) values
  ('a5555555-5555-4555-8555-555555555555', 'shop-rebind');

insert into auth.users (id, email) values
  ('b5555555-0000-4000-8000-000000000031', 'rb-owner@test.local'),
  ('b5555555-0000-4000-8000-000000000032', 'rb-gone@test.local'),
  ('b5555555-0000-4000-8000-000000000033', 'rb-new@test.local'),
  ('b5555555-0000-4000-8000-000000000034', 'rb-cashier@test.local');

insert into public.shop_members (id, user_id, shop_id, display_name, role, active, removed_at) values
  ('c5555555-0000-4000-8000-000000000031', 'b5555555-0000-4000-8000-000000000031',
   'a5555555-5555-4555-8555-555555555555', 'مالك', 'owner', true, null),
  -- العضو القديم: اتشال. الجهاز مربوط بيه، وده بالظبط اللي بيسيب الجهاز ميت.
  ('c5555555-0000-4000-8000-000000000032', 'b5555555-0000-4000-8000-000000000032',
   'a5555555-5555-4555-8555-555555555555', 'مشى', 'cashier', false, now()),
  ('c5555555-0000-4000-8000-000000000033', 'b5555555-0000-4000-8000-000000000033',
   'a5555555-5555-4555-8555-555555555555', 'كاشير جديد', 'cashier', true, null),
  ('c5555555-0000-4000-8000-000000000034', 'b5555555-0000-4000-8000-000000000034',
   'a5555555-5555-4555-8555-555555555555', 'كاشير', 'cashier', true, null);

insert into public.devices (id, shop_id, code, name, member_id) values
  ('d5555555-0000-4000-8000-000000000001', 'a5555555-5555-4555-8555-555555555555',
   'A1', 'جهاز أول', 'c5555555-0000-4000-8000-000000000032');

-- 1. الكاشير مش مالك: ممنوع.
select is(
  public.validate_operation('a5555555-5555-4555-8555-555555555555', 'cashier', 'rebind_device',
    '{"device_code":"A1","member_id":"c5555555-0000-4000-8000-000000000033"}'::jsonb),
  'owner_only', 'الكاشير ما يقدرش يعيد ربط جهاز'
);

-- 2. المفتاح الزيادة بيترفض (عقد مغلق).
select is(
  public.validate_operation('a5555555-5555-4555-8555-555555555555', 'owner', 'rebind_device',
    '{"device_code":"A1","member_id":"c5555555-0000-4000-8000-000000000033","x":1}'::jsonb),
  'bad_payload', 'مفتاح زيادة = bad_payload'
);

-- 3. جهاز مش موجود.
select is(
  public.validate_operation('a5555555-5555-4555-8555-555555555555', 'owner', 'rebind_device',
    '{"device_code":"Z9","member_id":"c5555555-0000-4000-8000-000000000033"}'::jsonb),
  'device_not_found', 'جهاز مش موجود في المحل'
);

-- 4. عضو مش نشط (اللي مشي) مش هدف صالح.
select is(
  public.validate_operation('a5555555-5555-4555-8555-555555555555', 'owner', 'rebind_device',
    '{"device_code":"A1","member_id":"c5555555-0000-4000-8000-000000000032"}'::jsonb),
  'member_not_found', 'العضو المشال مش هدف ربط'
);

-- 5. المالك + عضو نشط: يعدي.
select is(
  public.validate_operation('a5555555-5555-4555-8555-555555555555', 'owner', 'rebind_device',
    '{"device_code":"A1","member_id":"c5555555-0000-4000-8000-000000000033"}'::jsonb),
  null, 'المالك بيعيد الربط لعضو نشط'
);

-- 6. التنفيذ بيكتب الربط وسطر في السجل.
select public.execute_operation(
  'a5555555-5555-4555-8555-555555555555',
  'b5555555-0000-4000-8000-000000000031', 'owner', 'rebind_device',
  '{"device_code":"A1","member_id":"c5555555-0000-4000-8000-000000000033"}'::jsonb,
  'f5555555-0000-4000-8000-000000000001'
);

select is(
  (select member_id from public.devices
    where shop_id = 'a5555555-5555-4555-8555-555555555555' and code = 'A1'),
  'c5555555-0000-4000-8000-000000000033'::uuid,
  'الجهاز بقى مربوط بالعضو الجديد'
);

select is(
  (select count(*)::int from public.op_log
    where shop_id = 'a5555555-5555-4555-8555-555555555555'
      and kind = 'rebind_device' and ref_type = 'device'),
  1, 'الربط اتكتب في سجل العمليات'
);

-- 8-9. قرار المراجعة بيوصل الأجهزة لكل الأنواع (تريجر جولة 12): صف
-- `create_customer` في المراجعة، لما المالك يوافق، لازم يطلع صف قرار للجهاز
-- حتى لو العملية مش على فاتورة.
insert into public.review_queue (id, shop_id, op_id, kind, payload, status)
values (
  'f5555555-0000-4000-8000-000000000008',
  'a5555555-5555-4555-8555-555555555555',
  'f5555555-0000-4000-8000-000000000009', 'create_customer',
  '{"name":"عميل مراجعة"}'::jsonb, 'pending'
);

update public.review_queue
set status = 'approved', decided_by = 'b5555555-0000-4000-8000-000000000031'
where op_id = 'f5555555-0000-4000-8000-000000000009';

select is(
  (select count(*)::int from public.review_decisions
    where op_id = 'f5555555-0000-4000-8000-000000000009'),
  1, 'قرار الموافقة اتحفظ في review_decisions'
);

select is(
  (select decision from public.review_decisions
    where op_id = 'f5555555-0000-4000-8000-000000000009'),
  'approved', 'القرار صح والمحجوز بيتفك على الأجهزة'
);

select * from finish();
rollback;

-- المرحلة 1 (إصلاح مراجعة): عملية العضو الموقوف بتروح review_queue، وأجهزة مقيدة.
begin;
set search_path = public, extensions;
select plan(4);

insert into public.shops (id, name) values
  ('55555555-5555-4555-8555-555555555555', 'shop-review');

insert into auth.users (id, email) values
  ('dddddddd-5555-4000-8000-000000000001', 'owner-r@test.local'),
  ('dddddddd-5555-4000-8000-000000000002', 'cashier-r@test.local'),
  ('dddddddd-5555-4000-8000-000000000003', 'blocked-r@test.local');

insert into public.shop_members (id, user_id, shop_id, display_name, role, active) values
  ('eeeeeeee-5555-4000-8000-000000000001', 'dddddddd-5555-4000-8000-000000000001',
   '55555555-5555-4555-8555-555555555555', 'مالك', 'owner', true),
  ('eeeeeeee-5555-4000-8000-000000000002', 'dddddddd-5555-4000-8000-000000000002',
   '55555555-5555-4555-8555-555555555555', 'كاشير', 'cashier', true),
  ('eeeeeeee-5555-4000-8000-000000000003', 'dddddddd-5555-4000-8000-000000000003',
   '55555555-5555-4555-8555-555555555555', 'موقوف', 'cashier', false);

insert into public.devices (id, shop_id, code, name, created_by) values
  ('ffffffff-5555-4000-8000-000000000001', '55555555-5555-4555-8555-555555555555',
   'A1', 'جهاز المالك', 'dddddddd-5555-4000-8000-000000000001');

-- 1. عضو موقوف: العملية بتتحفظ للمراجعة، مش بتترفض وتضيع.
set local role authenticated;
set local request.jwt.claims = '{"sub":"dddddddd-5555-4000-8000-000000000003"}';
select is(
  (public.apply_operation('{"kind":"register_device","op_id":"99999999-5555-4000-8000-000000000001","device_code":"A9","name":"جهاز موقوف","performed_at":"2026-12-22T10:00:00Z"}'::jsonb))->>'status',
  'review',
  'عملية العضو الموقوف بترجع review مش rejected'
);

-- القراءة كـsuperuser: RLS على review_queue مش بتسمح للكاشير يقرا صفوف المراجعة.
reset role;
select is(
  (select count(*)::int from public.review_queue
   where op_id = '99999999-5555-4000-8000-000000000001'
     and reason = 'member_inactive' and status = 'pending'),
  1,
  'وفي صف pending في review_queue بسبب member_inactive'
);

-- 2. كود جهاز مش على الشكل المحدد → rejected.
set local role authenticated;
set local request.jwt.claims = '{"sub":"dddddddd-5555-4000-8000-000000000002"}';
select is(
  (public.apply_operation('{"kind":"register_device","op_id":"99999999-5555-4000-8000-000000000002","device_code":"X99","name":"جهاز"}'::jsonb))->>'reason',
  'bad_device_code',
  'كود جهاز مش على شكل A<رقم> بيترفض'
);

-- 3. كاشير بيغيّر اسم جهاز المالك → مرفوض ومفيش تغيير في الجدول.
select is(
  (public.apply_operation('{"kind":"rename_device","op_id":"99999999-5555-4000-8000-000000000003","device_code":"A1","name":"اسم تاني"}'::jsonb))->>'reason',
  'device_not_found',
  'كاشير مش صاحب الجهاز ما بيغيّرش اسمه'
);

select * from finish();
rollback;

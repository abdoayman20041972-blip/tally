-- المرحلة 1 (إصلاح تحقق 20 و21): العضو المشال بيشوف صفوفه في الطابور.
--
-- قبل 0028 كانت سياسة القراءة بتشترط عضوية نشطة، فالعضو المشال ما كانش يشوف ولا
-- صف من صفوفه ولا قرار المالك، فما كانش يعرف إن عمليته اتحفظت ولا اترفضت ليه.
-- السياسة بقت: صفوفه هو بأي حالة، أو المالك النشط للمحل — ومفيش توسيع تاني.
begin;
set search_path = public, extensions;
select plan(9);

insert into public.shops (id, name) values
  ('77777777-7777-4777-8777-777777777777', 'shop-visibility'),
  ('77777777-7777-4777-8777-777777777778', 'shop-other');

insert into auth.users (id, email) values
  ('aaaaaaaa-7777-4000-8000-000000000001', 'owner-v@test.local'),
  ('aaaaaaaa-7777-4000-8000-000000000002', 'removed-v@test.local'),
  ('aaaaaaaa-7777-4000-8000-000000000003', 'cashier-v@test.local'),
  ('aaaaaaaa-7777-4000-8000-000000000004', 'owner-other-v@test.local');

insert into public.shop_members (id, user_id, shop_id, display_name, role, active, removed_at) values
  ('bbbbbbbb-7777-4000-8000-000000000001', 'aaaaaaaa-7777-4000-8000-000000000001',
   '77777777-7777-4777-8777-777777777777', 'مالك', 'owner', true, null),
  ('bbbbbbbb-7777-4000-8000-000000000002', 'aaaaaaaa-7777-4000-8000-000000000002',
   '77777777-7777-4777-8777-777777777777', 'كاشير مشال', 'cashier', false, now()),
  ('bbbbbbbb-7777-4000-8000-000000000003', 'aaaaaaaa-7777-4000-8000-000000000003',
   '77777777-7777-4777-8777-777777777777', 'كاشير نشط', 'cashier', true, null),
  ('bbbbbbbb-7777-4000-8000-000000000004', 'aaaaaaaa-7777-4000-8000-000000000004',
   '77777777-7777-4777-8777-777777777778', 'مالك محل تاني', 'owner', true, null);

insert into public.review_queue
  (id, shop_id, op_id, kind, payload, "by", performed_at, received_at, reason, status)
values
  -- صف العضو المشال
  ('cccccccc-7777-4000-8000-000000000001', '77777777-7777-4777-8777-777777777777',
   'dddddddd-7777-4000-8000-000000000001', 'register_device',
   '{"kind":"register_device","op_id":"dddddddd-7777-4000-8000-000000000001","device_code":"Z8","name":"جهاز"}'::jsonb,
   'aaaaaaaa-7777-4000-8000-000000000002', now(), now(), 'member_inactive', 'pending'),
  -- صف الكاشير النشط
  ('cccccccc-7777-4000-8000-000000000002', '77777777-7777-4777-8777-777777777777',
   'dddddddd-7777-4000-8000-000000000002', 'register_device',
   '{"kind":"register_device","op_id":"dddddddd-7777-4000-8000-000000000002","device_code":"Z6","name":"جهاز"}'::jsonb,
   'aaaaaaaa-7777-4000-8000-000000000003', now(), now(), 'server_error', 'pending'),
  -- صف المالك
  ('cccccccc-7777-4000-8000-000000000003', '77777777-7777-4777-8777-777777777777',
   'dddddddd-7777-4000-8000-000000000003', 'register_device',
   '{"kind":"register_device","op_id":"dddddddd-7777-4000-8000-000000000003","device_code":"Z5","name":"جهاز"}'::jsonb,
   'aaaaaaaa-7777-4000-8000-000000000001', now(), now(), 'server_error', 'pending');

-- 1. العضو المشال بيشوف صفوفه هو.
set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-7777-4000-8000-000000000002"}';
select is(
  (select count(*)::int from public.review_queue),
  1,
  'العضو المشال بيشوف صف واحد: صفه هو'
);

select is(
  (select op_id from public.review_queue),
  'dddddddd-7777-4000-8000-000000000001'::uuid,
  'والصف الظاهر هو صفه هو'
);

-- 2. ومش بيشوف صفوف زمايله ولا صف المالك.
select is(
  (select count(*)::int from public.review_queue
   where op_id <> 'dddddddd-7777-4000-8000-000000000001'),
  0,
  'ومش شايف صفوف حد تاني'
);

-- 3. وبيتهيأله بيانات المحل لسه مقفولة (السياسة بتوسّعت لصفوفه بس).
select is(
  (select format('%s/%s/%s',
     (select count(*) from public.devices),
     (select count(*) from public.settings),
     (select count(*) from public.op_log))),
  '0/0/0',
  'ومفيش بيانات محل زيادة اتفتحت له'
);

-- 4. الكاشير النشط بيشوف صفوفه هو بس.
set local request.jwt.claims = '{"sub":"aaaaaaaa-7777-4000-8000-000000000003"}';
select is(
  (select count(*)::int from public.review_queue),
  1,
  'الكاشير النشط بيشوف صفوفه هو بس'
);

-- 5. المالك بيشوف صفوف محله كلها.
set local request.jwt.claims = '{"sub":"aaaaaaaa-7777-4000-8000-000000000001"}';
select is(
  (select count(*)::int from public.review_queue),
  3,
  'المالك بيشوف صفوف محله كلها'
);

-- 6. ومالك محل تاني ما بيشوفش ولا صف.
set local request.jwt.claims = '{"sub":"aaaaaaaa-7777-4000-8000-000000000004"}';
select is(
  (select count(*)::int from public.review_queue),
  0,
  'مالك محل تاني ما بيشوفش صفوف المحل ده'
);

-- 7. وبعد قرار المالك، العضو المشال بيشوف الرفض والسبب.
set local request.jwt.claims = '{"sub":"aaaaaaaa-7777-4000-8000-000000000001"}';
select is(
  (public.decide_review('dddddddd-7777-4000-8000-000000000001', 'reject', 'مش من حقه'))->>'decision',
  'reject',
  'المالك رفض العملية بملاحظة'
);

set local request.jwt.claims = '{"sub":"aaaaaaaa-7777-4000-8000-000000000002"}';
select is(
  (select status || '|' || decision_note from public.review_queue
   where op_id = 'dddddddd-7777-4000-8000-000000000001'),
  'rejected|مش من حقه',
  'والعضو المشال بيشوف القرار والملاحظة على صفه'
);

reset role;

select * from finish();
rollback;

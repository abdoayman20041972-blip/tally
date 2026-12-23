-- المرحلة 1 (إصلاح تحقق 20 و21): الموافقة بتعدّي على نفس تحقق النوع.
--
-- قبل 0028 كان المالك يقدر يوافق على عملية في الطابور بحمولة مش سليمة (كود جهاز
-- مش على الشكل، أو مفتاح إعداد عشوائي) وتتنفذ. هنا بنقيس إنها بترفض بنفس كود
-- الرفض اللي apply_operation بيرجعه، وإن الصف بيتقفل مرفوض بدل ما يفضل pending.
begin;
set search_path = public, extensions;
select plan(10);

insert into public.shops (id, name) values
  ('88888888-8888-4888-8888-888888888888', 'shop-approval');

insert into auth.users (id, email) values
  ('aaaaaaaa-8888-4000-8000-000000000001', 'owner-a@test.local'),
  ('aaaaaaaa-8888-4000-8000-000000000002', 'removed-a@test.local');

insert into public.shop_members (id, user_id, shop_id, display_name, role, active, removed_at) values
  ('bbbbbbbb-8888-4000-8000-000000000001', 'aaaaaaaa-8888-4000-8000-000000000001',
   '88888888-8888-4888-8888-888888888888', 'مالك', 'owner', true, null),
  ('bbbbbbbb-8888-4000-8000-000000000002', 'aaaaaaaa-8888-4000-8000-000000000002',
   '88888888-8888-4888-8888-888888888888', 'كاشير مشال', 'cashier', false, now());

-- عمليات زي ما العضو المشال بيسيبها في الطابور، وعملية للمالك نفسه وقعت في
-- المراجعة بخطأ سيرفر (server_error).
insert into public.review_queue
  (id, shop_id, op_id, kind, payload, "by", performed_at, received_at, reason, status)
values
  ('cccccccc-8888-4000-8000-000000000001', '88888888-8888-4888-8888-888888888888',
   'dddddddd-8888-4000-8000-000000000001', 'register_device',
   '{"kind":"register_device","op_id":"dddddddd-8888-4000-8000-000000000001","device_code":"bad","name":"جهاز"}'::jsonb,
   'aaaaaaaa-8888-4000-8000-000000000002', now(), now(), 'member_inactive', 'pending'),
  ('cccccccc-8888-4000-8000-000000000002', '88888888-8888-4888-8888-888888888888',
   'dddddddd-8888-4000-8000-000000000002', 'update_setting',
   '{"kind":"update_setting","op_id":"dddddddd-8888-4000-8000-000000000002","key":"arbitrary_key","value":{"v":1}}'::jsonb,
   'aaaaaaaa-8888-4000-8000-000000000002', now(), now(), 'member_inactive', 'pending'),
  ('cccccccc-8888-4000-8000-000000000003', '88888888-8888-4888-8888-888888888888',
   'dddddddd-8888-4000-8000-000000000003', 'register_device',
   '{"kind":"register_device","op_id":"dddddddd-8888-4000-8000-000000000003","device_code":"Z9","name":"جهاز سليم"}'::jsonb,
   'aaaaaaaa-8888-4000-8000-000000000002', now(), now(), 'member_inactive', 'pending'),
  ('cccccccc-8888-4000-8000-000000000004', '88888888-8888-4888-8888-888888888888',
   'dddddddd-8888-4000-8000-000000000004', 'update_setting',
   '{"kind":"update_setting","op_id":"dddddddd-8888-4000-8000-000000000004","key":"arbitrary_key","value":{"v":2}}'::jsonb,
   'aaaaaaaa-8888-4000-8000-000000000001', now(), now(), 'server_error', 'pending');

-- apply_operation بيكتب صف applied_ops قبل ما يحوّل العملية للمراجعة.
insert into public.applied_ops (id, status, at) values
  ('dddddddd-8888-4000-8000-000000000001', 'review', now()),
  ('dddddddd-8888-4000-8000-000000000002', 'review', now()),
  ('dddddddd-8888-4000-8000-000000000003', 'review', now()),
  ('dddddddd-8888-4000-8000-000000000004', 'review', now());

-- 1. كود جهاز مش على الشكل: الموافقة بترفض بنفس كود apply_operation.
set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-8888-4000-8000-000000000001"}';
with r as (
  select public.decide_review('dddddddd-8888-4000-8000-000000000001', 'approve', null) as res
)
select is(
  (select (res->>'status') || '|' || (res->>'reason') from r),
  'rejected|bad_device_code',
  'الموافقة على كود جهاز غلط بترفض بـbad_device_code'
);
reset role;

-- 2. مفيش جهاز اتكتب بكود غلط.
select is(
  (select count(*)::int from public.devices
   where shop_id = '88888888-8888-4888-8888-888888888888' and code = 'bad'),
  0,
  'مفيش جهاز اتسجل بالكود الغلط'
);

-- 3. الصف اتقفل مرفوض بالسبب، مش فضل pending.
select is(
  (select status || '|' || (decided_by = 'aaaaaaaa-8888-4000-8000-000000000001')::text
          || '|' || (decision_note like '%bad_device_code%')::text
   from public.review_queue
   where op_id = 'dddddddd-8888-4000-8000-000000000001'),
  'rejected|true|true',
  'صف الطابور بقى rejected بقرار المالك وبملاحظة فيها السبب'
);

-- 4. وapplied_ops كمان rejected (مش applied).
select is(
  (select status from public.applied_ops where id = 'dddddddd-8888-4000-8000-000000000001'),
  'rejected',
  'applied_ops بقى rejected'
);

-- 5. إعداد من كاشير: مرفوض بـowner_only — نفس ترتيب التحقق في apply_operation
--    (فحص الدور بيسبق فحص المفتاح)، فالكاشير ما يقدرش يغيّر إعداد بأي مفتاح.
set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-8888-4000-8000-000000000001"}';
select is(
  (public.decide_review('dddddddd-8888-4000-8000-000000000002', 'approve', null))->>'reason',
  'owner_only',
  'إعداد من كاشير بترفض عند الموافقة بـowner_only'
);

-- 6. إعداد من المالك بمفتاح عشوائي: مرفوض بـbad_setting (نفس كود apply_operation).
select is(
  (public.decide_review('dddddddd-8888-4000-8000-000000000004', 'approve', null))->>'reason',
  'bad_setting',
  'مفتاح إعداد عشوائي بترفض عند الموافقة بـbad_setting'
);
reset role;

select is(
  (select count(*)::int from public.settings
   where shop_id = '88888888-8888-4888-8888-888888888888' and key = 'arbitrary_key'),
  0,
  'مفيش إعداد اتكتب بالمفتاح العشوائي'
);

-- 7. الحمولة السليمة بتتنفذ عادي.
set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-8888-4000-8000-000000000001"}';
select is(
  (public.decide_review('dddddddd-8888-4000-8000-000000000003', 'approve', null))->>'status',
  'decided',
  'الحمولة السليمة بتتنفذ عند الموافقة'
);
reset role;

select is(
  (select count(*)::int from public.devices
   where shop_id = '88888888-8888-4888-8888-888888888888' and code = 'Z9'),
  1,
  'والجهاز السليم اتسجل'
);

-- 8. قرار الرفض عند الموافقة بيتسجل في op_log بالسبب.
select is(
  (select flags->>'decision' || '|' || (flags->>'reason')
   from public.op_log
   where ref_id = 'dddddddd-8888-4000-8000-000000000001'
     and kind = 'review_decision'),
  'rejected|bad_device_code',
  'قرار الرفض عند الموافقة اتسجل بالسبب في op_log'
);

select * from finish();
rollback;

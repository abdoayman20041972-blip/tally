-- المرحلة 1 (إصلاح مراجعة 13): idempotency للرفض، مفاتيح الإعدادات،
-- entity_revisions، op_log.id، وحارس طابور العضو الموقوف.
begin;
set search_path = public, extensions;
select plan(10);

insert into public.shops (id, name) values
  ('88888888-8888-4888-8888-888888888888', 'shop-gaps');

insert into auth.users (id, email) values
  ('dddddddd-8888-4000-8000-000000000001', 'owner-g@test.local'),
  ('dddddddd-8888-4000-8000-000000000002', 'removed-g@test.local');

insert into public.shop_members (id, user_id, shop_id, display_name, role, active, removed_at) values
  ('eeeeeeee-8888-4000-8000-000000000001', 'dddddddd-8888-4000-8000-000000000001',
   '88888888-8888-4888-8888-888888888888', 'مالك', 'owner', true, null),
  ('eeeeeeee-8888-4000-8000-000000000002', 'dddddddd-8888-4000-8000-000000000002',
   '88888888-8888-4888-8888-888888888888', 'مشال', 'cashier', false,
   '2026-12-20T10:00:00Z');

-- 1. عملية مرفوضة (نوع مش معروف) بتتسجل rejected.
set local role authenticated;
set local request.jwt.claims = '{"sub":"dddddddd-8888-4000-8000-000000000001"}';
select is(
  (public.apply_operation('{"kind":"nonsense","op_id":"99999999-8888-4000-8000-000000000001"}'::jsonb))->>'reason',
  'unknown_kind',
  'نوع مش معروف بيترفض'
);

-- 2. إعادة إرسال نفس العملية بترجع الحالة المخزنة مش رفض جديد، ومعاها سبب
--    الرفض الأصلي (مراجعة جيمناي هليوم، عالي-8 — 0032).
select is(
  (public.apply_operation('{"kind":"nonsense","op_id":"99999999-8888-4000-8000-000000000001"}'::jsonb))->>'reason',
  'unknown_kind',
  'إعادة الرفض بترجع سبب الرفض الأصلي'
);

-- 3. مفتاح إعداد مش في القائمة → rejected.
select is(
  (public.apply_operation('{"kind":"update_setting","op_id":"99999999-8888-4000-8000-000000000002","key":"owner_private_note","value":{"v":"x"}}'::jsonb))->>'reason',
  'bad_setting',
  'مفتاح إعداد مش في القائمة بيترفض'
);

-- 4. مفتاح مسموح → applied.
select is(
  (public.apply_operation('{"kind":"update_setting","op_id":"99999999-8888-4000-8000-000000000003","key":"shop_name","value":{"v":"محل جديد"}}'::jsonb))->>'status',
  'applied',
  'مفتاح أساسي مسموح بيتطبق'
);

-- 5. op_log.id = op_id، وصف entity_revisions اتكتب.
-- القراءة كـsuperuser: RLS على entity_revisions مش بتسمح للعميل يقراها.
reset role;
select is(
  (
    select count(*)::int from public.op_log
    where id = '99999999-8888-4000-8000-000000000003'
  ),
  1,
  'op_log.id هو نفسه op_id'
);

select is(
  (
    select count(*)::int from public.entity_revisions
    where shop_id = '88888888-8888-4888-8888-888888888888' and entity_type = 'setting'
  ),
  1,
  'تغيير الإعداد ساب صف في entity_revisions'
);

-- 7. عضو مشال بحمولة مش من الأنواع المسموحة → bad_payload (مش طابور).
set local role authenticated;
set local request.jwt.claims = '{"sub":"dddddddd-8888-4000-8000-000000000002"}';
select is(
  (public.apply_operation('{"kind":"nonsense","op_id":"99999999-8888-4000-8000-000000000004"}'::jsonb))->>'reason',
  'bad_payload',
  'عضو مشال بحمولة غلط بيترفض مش بيتطابور'
);

-- 8. سقف 20 صف pending: العضو الـ21 بيترفض queue_full.
reset role;
insert into public.review_queue
  (id, shop_id, op_id, kind, payload, "by", performed_at, reason, status)
select gen_random_uuid(), '88888888-8888-4888-8888-888888888888', gen_random_uuid(),
       'update_setting', '{}'::jsonb, 'dddddddd-8888-4000-8000-000000000002',
       now(), 'member_inactive', 'pending'
from generate_series(1, 20);
set local role authenticated;
set local request.jwt.claims = '{"sub":"dddddddd-8888-4000-8000-000000000002"}';
select is(
  (public.apply_operation('{"kind":"update_setting","op_id":"99999999-8888-4000-8000-000000000005","key":"shop_name","value":{"v":"x"}}'::jsonb))->>'reason',
  'queue_full',
  'العضو المشال ما بيعديش سقف 20 صف مراجعة'
);

-- 9. حمولة بلا kind: بترفض missing_kind، والصف بيتعلّم rejected والسجل بيتكتب.
set local role authenticated;
set local request.jwt.claims = '{"sub":"dddddddd-8888-4000-8000-000000000001"}';
select is(
  (public.apply_operation('{"op_id":"99999999-8888-4000-8000-000000000006"}'::jsonb))->>'reason',
  'missing_kind',
  'حمولة بلا kind بترفض من غير ما العملية تتعلق'
);

reset role;
select is(
  (
    select a.status from public.applied_ops a
    where a.id = '99999999-8888-4000-8000-000000000006'
  ),
  'rejected',
  'صف العملية اللي بلا kind اتعلّم rejected'
);

select * from finish();
rollback;

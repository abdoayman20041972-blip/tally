-- المرحلة 2 (مراجعة خارجية، 24 ديسمبر): إعادة إرسال عملية سبق حسمها (0032).
--
-- اللي بيتقاس: op_id غايب/فاسد بيرجع bad_op_id مش 400، إعادة إرسال عملية في
-- المراجعة بترجع `current` من لقطة السيرفر، وإعادة إرسال عملية مرفوضة بترجع
-- سبب الرفض الأصلي.
begin;
set search_path = public, extensions;
select plan(6);

insert into public.shops (id, name) values
  ('c1c1c1c1-1111-4111-8111-111111111111', 'shop-replay');

insert into auth.users (id, email) values
  ('dddddddd-0000-4000-8000-0000000000c1', 'replay-owner@test.local'),
  ('dddddddd-0000-4000-8000-0000000000c2', 'replay-other@test.local');

-- محل تاني: op_id مالوش قيمة برّه محله.
insert into public.shops (id, name) values
  ('c2c2c2c2-2222-4222-8222-222222222222', 'shop-other');

insert into public.shop_members (id, user_id, shop_id, display_name, role) values
  ('eeeeeeee-0000-4000-8000-0000000000c2', 'dddddddd-0000-4000-8000-0000000000c2',
   'c2c2c2c2-2222-4222-8222-222222222222', 'مالك تاني', 'owner');

insert into public.shop_members (id, user_id, shop_id, display_name, role) values
  ('eeeeeeee-0000-4000-8000-0000000000c1', 'dddddddd-0000-4000-8000-0000000000c1',
   'c1c1c1c1-1111-4111-8111-111111111111', 'مالك', 'owner');

-- صف مراجعة جاهز: العملية دخلت مراجعة والسيرفر رجّع القيمة الحقيقية وقتها.
insert into public.applied_ops (id, status, at) values
  ('f1000000-0000-4000-8000-000000000001', 'review', now());

insert into public.review_queue
  (id, shop_id, op_id, kind, payload, before_snapshot, base_rev, "by",
   performed_at, received_at, reason, status)
values
  (gen_random_uuid(), 'c1c1c1c1-1111-4111-8111-111111111111',
   'f1000000-0000-4000-8000-000000000001', 'set_credit_limit', '{}'::jsonb,
   '{"credit_limit":5000}'::jsonb, null, 'dddddddd-0000-4000-8000-0000000000c1',
   now(), now(), 'credit_limit_conflict', 'pending');

set local role authenticated;
set local request.jwt.claims = '{"sub":"dddddddd-0000-4000-8000-0000000000c1"}';

-- 1. op_id غايب.
select is(
  (public.apply_operation('{"kind":"create_customer","name":"س"}'::jsonb))->>'reason',
  'bad_op_id',
  'op_id غايب بيرجع bad_op_id مش خطأ 400'
);

-- 2. op_id صريح null.
select is(
  (public.apply_operation('{"kind":"create_customer","op_id":null,"name":"س"}'::jsonb))->>'reason',
  'bad_op_id',
  'op_id null بيرجع bad_op_id'
);

-- 3. إعادة إرسال عملية في المراجعة: السبب already_review.
select is(
  (public.apply_operation(
     '{"kind":"set_credit_limit","op_id":"f1000000-0000-4000-8000-000000000001","customer_id":"00000000-0000-4000-8000-000000000000","credit_limit":9000,"base_credit_limit":5000}'::jsonb
   ))->>'reason',
  'already_review',
  'إعادة المراجعة سببها already_review'
);

-- 4. ونفس الإعادة بترجع القيمة الحقيقية من لقطة السيرفر (مش من غير current).
select is(
  (public.apply_operation(
     '{"kind":"set_credit_limit","op_id":"f1000000-0000-4000-8000-000000000001","customer_id":"00000000-0000-4000-8000-000000000000","credit_limit":9000,"base_credit_limit":5000}'::jsonb
   ))->'current'->>'credit_limit',
  '5000',
  'إعادة المراجعة بترجع current من لقطة السيرفر'
);

-- 5. إعادة إرسال عملية مرفوضة بترجع سبب الرفض الأصلي مش already_rejected.
select public.apply_operation(
  '{"kind":"create_customer","op_id":"f1000000-0000-4000-8000-000000000002","credit_limit":100}'::jsonb
);
select is(
  (public.apply_operation(
     '{"kind":"create_customer","op_id":"f1000000-0000-4000-8000-000000000002","credit_limit":100}'::jsonb
   ))->>'reason',
  'credit_limit_not_allowed',
  'إعادة المرفوض بترجع سبب الرفض الأصلي'
);

-- 6. عضو من محل تاني بيعيد إرسال نفس المعرّف → bad_op_id من غير current.
set local request.jwt.claims = '{"sub":"dddddddd-0000-4000-8000-0000000000c2"}';
select is(
  (public.apply_operation(
     '{"kind":"set_credit_limit","op_id":"f1000000-0000-4000-8000-000000000001","customer_id":"00000000-0000-4000-8000-000000000000","credit_limit":9000,"base_credit_limit":5000}'::jsonb
   ))->>'reason',
  'bad_op_id',
  'إعادة إرسال من محل تاني بترجع bad_op_id'
);

select * from finish();
rollback;

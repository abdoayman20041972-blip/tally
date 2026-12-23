-- المرحلة 1 (إصلاح تحقق 20 و21): العملية الموافق عليها بتسيب نفس أثر العملية
-- المطبقة مباشرة.
--
-- قبل 0028: الموافقة كانت بتنفّذ العملية وتكتب صف قرار بس — مفيش entity_revisions،
-- مفيش صف op_log للعملية نفسها، وcreated_by كان المالك. هنا بنقيس التلاتة، وإن
-- المنفّذ هو صاحب العملية في الطابور والقرار بيتسجل لوحده للموافق.
begin;
set search_path = public, extensions;
select plan(12);

insert into public.shops (id, name) values
  ('99999999-9999-4999-8999-999999999999', 'shop-trail');

insert into auth.users (id, email) values
  ('aaaaaaaa-9999-4000-8000-000000000001', 'owner-t@test.local'),
  ('aaaaaaaa-9999-4000-8000-000000000002', 'removed-t@test.local');

insert into public.shop_members (id, user_id, shop_id, display_name, role, active, removed_at) values
  ('bbbbbbbb-9999-4000-8000-000000000001', 'aaaaaaaa-9999-4000-8000-000000000001',
   '99999999-9999-4999-8999-999999999999', 'مالك', 'owner', true, null),
  ('bbbbbbbb-9999-4000-8000-000000000002', 'aaaaaaaa-9999-4000-8000-000000000002',
   '99999999-9999-4999-8999-999999999999', 'كاشير مشال', 'cashier', false, now());

insert into public.settings (id, shop_id, key, value) values
  ('eeeeeeee-9999-4000-8000-000000000001', '99999999-9999-4999-8999-999999999999',
   'shop_name', '{"v":"قديم"}'::jsonb);

-- (أ) جهاز من العضو المشال — المنفّذ المفروض يبقى هو مش المالك.
-- (ب) إعداد من جلسة المالك نفسها وقع في المراجعة (server_error) — المنفّذ المالك.
insert into public.review_queue
  (id, shop_id, op_id, kind, payload, "by", performed_at, received_at, reason, status)
values
  ('cccccccc-9999-4000-8000-000000000001', '99999999-9999-4999-8999-999999999999',
   'dddddddd-9999-4000-8000-000000000001', 'register_device',
   '{"kind":"register_device","op_id":"dddddddd-9999-4000-8000-000000000001","device_code":"Z7","name":"جهاز الكاشير"}'::jsonb,
   'aaaaaaaa-9999-4000-8000-000000000002', now(), now(), 'member_inactive', 'pending'),
  ('cccccccc-9999-4000-8000-000000000002', '99999999-9999-4999-8999-999999999999',
   'dddddddd-9999-4000-8000-000000000002', 'update_setting',
   '{"kind":"update_setting","op_id":"dddddddd-9999-4000-8000-000000000002","key":"shop_name","value":{"v":"جديد"}}'::jsonb,
   'aaaaaaaa-9999-4000-8000-000000000001', now(), now(), 'server_error', 'pending');

set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-9999-4000-8000-000000000001"}';
select is(
  (public.decide_review('dddddddd-9999-4000-8000-000000000001', 'approve', null))->>'status',
  'decided',
  'موافقة المالك على عملية الجهاز تمت'
);
select is(
  (public.decide_review('dddddddd-9999-4000-8000-000000000002', 'approve', null))->>'status',
  'decided',
  'موافقة المالك على عملية الإعداد تمت'
);
reset role;

-- 1-4. أثر الجهاز: صف تعديل واحد، للمنفّذ، والصف نفسه منسوب للمنفّذ.
select is(
  (select count(*)::int from public.entity_revisions
   where entity_type = 'device'
     and entity_id = (select id from public.devices
                      where shop_id = '99999999-9999-4999-8999-999999999999' and code = 'Z7')),
  1,
  'العملية الموافق عليها كتبت صف entity_revisions'
);

select is(
  (select r."by" || '|' || r.action
   from public.entity_revisions r
   where r.entity_type = 'device'
     and r.entity_id = (select id from public.devices
                        where shop_id = '99999999-9999-4999-8999-999999999999' and code = 'Z7')),
  'aaaaaaaa-9999-4000-8000-000000000002|register_device',
  'صف التعديل منسوب للمنفّذ (العضو) مش للموافق'
);

select is(
  (select created_by from public.devices
   where shop_id = '99999999-9999-4999-8999-999999999999' and code = 'Z7'),
  'aaaaaaaa-9999-4000-8000-000000000002'::uuid,
  'created_by للجهاز هو المنفّذ'
);

select is(
  (select o.kind || '|' || o.scope || '|' || o."by"
   from public.op_log o
   where o.id = 'dddddddd-9999-4000-8000-000000000001'),
  'register_device|shared|aaaaaaaa-9999-4000-8000-000000000002',
  'صف op_log للعملية نفسها: مشترك، ومنسوب للمنفّذ'
);

-- 5. والقرار مسجل لوحده للموافق على نفس العملية.
select is(
  (select count(*)::int from public.op_log
   where ref_id = 'dddddddd-9999-4000-8000-000000000001'
     and kind = 'review_decision'
     and "by" = 'aaaaaaaa-9999-4000-8000-000000000001'
     and scope = 'owner'),
  1,
  'قرار المالك مسجل كصف تاني على نفس العملية'
);

select is(
  (select count(*)::int from public.op_log
   where ref_id = 'dddddddd-9999-4000-8000-000000000001'),
  2,
  'للعملية صفين بس: العملية والقرار'
);

-- 6-7. أثر الإعداد: before/after، والـscope للمالك.
select is(
  (select (r.before_json->'value'->>'v') || '|' || (r.after_json->>'key') || '|' || (r.after_json->'value'->>'v')
   from public.entity_revisions r
   where r.entity_type = 'setting'
     and r.entity_id = (select id from public.settings
                        where shop_id = '99999999-9999-4999-8999-999999999999' and key = 'shop_name')),
  'قديم|shop_name|جديد',
  'صف تعديل الإعداد فيه القيمة قبل وبعد'
);

select is(
  (select o.scope || '|' || o."by"
   from public.op_log o
   where o.id = 'dddddddd-9999-4000-8000-000000000002'),
  'owner|aaaaaaaa-9999-4000-8000-000000000001',
  'صف op_log للإعداد بنفس نطاق العملية المطبقة مباشرة'
);

-- 8. والتنفيذ نفسه حصل مرة واحدة.
select is(
  (select count(*)::int from public.devices
   where shop_id = '99999999-9999-4999-8999-999999999999' and code = 'Z7'),
  1,
  'الجهاز اتسجل مرة واحدة'
);

select is(
  (select value->>'v' from public.settings
   where shop_id = '99999999-9999-4999-8999-999999999999' and key = 'shop_name'),
  'جديد',
  'قيمة الإعداد اتحدثت'
);

select * from finish();
rollback;

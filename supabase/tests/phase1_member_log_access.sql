-- المرحلة 1 (قرار عبده، 23 ديسمبر): سجل العمليات لكل كاشير لوحده، ورؤية سجلات
-- الآخرين صلاحية يمنحها المالك لكاشير معيّن (0028).
--
-- الافتراضي مرفوض: عمود `can_view_all_logs` على `shop_members` بيبدأ false،
-- والمالك دايمًا شايف الكل، والكاشير الممنوح بيشوف كل صفوف المحل.
-- يتشغّل بـsupabase test db مع باقي الملفات (begin/rollback).
begin;
set search_path = public, extensions;
select plan(15);

-- ---------- التجهيز ----------

insert into public.shops (id, name) values
  ('c1111111-1111-4111-8111-111111111111', 'shop-log-a'),
  ('c2222222-2222-4222-8222-222222222222', 'shop-log-b');

insert into auth.users (id, email) values
  ('c0000000-0000-4000-8000-000000000001', 'owner-a@test.local'),
  ('c0000000-0000-4000-8000-000000000002', 'cashier-a1@test.local'),
  ('c0000000-0000-4000-8000-000000000003', 'cashier-a2@test.local'),
  ('c0000000-0000-4000-8000-000000000004', 'owner-b@test.local'),
  ('c0000000-0000-4000-8000-000000000005', 'cashier-b1@test.local');

insert into public.shop_members (id, user_id, shop_id, display_name, role) values
  ('cbbbbbbb-0000-4000-8000-000000000001', 'c0000000-0000-4000-8000-000000000001',
   'c1111111-1111-4111-8111-111111111111', 'مالك أ', 'owner'),
  ('cbbbbbbb-0000-4000-8000-000000000002', 'c0000000-0000-4000-8000-000000000002',
   'c1111111-1111-4111-8111-111111111111', 'كاشير 1', 'cashier'),
  ('cbbbbbbb-0000-4000-8000-000000000003', 'c0000000-0000-4000-8000-000000000003',
   'c1111111-1111-4111-8111-111111111111', 'كاشير 2', 'cashier'),
  ('cbbbbbbb-0000-4000-8000-000000000004', 'c0000000-0000-4000-8000-000000000004',
   'c2222222-2222-4222-8222-222222222222', 'مالك ب', 'owner'),
  ('cbbbbbbb-0000-4000-8000-000000000005', 'c0000000-0000-4000-8000-000000000005',
   'c2222222-2222-4222-8222-222222222222', 'كاشير ب', 'cashier');

-- عمليات المحل أ: واحدة للمالك، وواحدة لكل كاشير. وعملية في المحل ب.
insert into public.op_log (id, shop_id, at, "by", kind, scope) values
  ('c5000000-0000-4000-8000-000000000001', 'c1111111-1111-4111-8111-111111111111',
   now() - interval '3 hours', 'c0000000-0000-4000-8000-000000000001', 'update_setting', 'owner'),
  ('c5000000-0000-4000-8000-000000000002', 'c1111111-1111-4111-8111-111111111111',
   now() - interval '2 hours', 'c0000000-0000-4000-8000-000000000002', 'rename_device', 'shared'),
  ('c5000000-0000-4000-8000-000000000003', 'c1111111-1111-4111-8111-111111111111',
   now() - interval '1 hour', 'c0000000-0000-4000-8000-000000000003', 'rename_device', 'shared'),
  ('c5000000-0000-4000-8000-000000000004', 'c2222222-2222-4222-8222-222222222222',
   now() - interval '30 minutes', 'c0000000-0000-4000-8000-000000000004', 'rename_device', 'shared');

-- 1. الافتراضي: مرفوض لكل الكاشيرين (العمود بيتولد false).
select is(
  (select count(*)::int from public.shop_members
   where shop_id = 'c1111111-1111-4111-8111-111111111111'
     and role = 'cashier' and can_view_all_logs),
  0,
  'صلاحية رؤية سجل الآخرين مرفوضة افتراضيًا لكل الكاشيرين'
);

-- ---------- القراءة: كاشير من غير صلاحية ----------

-- 2. الكاشير بيشوف عملياته هو بس (ولا صف مشترك ولا صف مالك).
set local role authenticated;
set local request.jwt.claims = '{"sub":"c0000000-0000-4000-8000-000000000002"}';
select is(
  (select array_agg(id::text order by id) from public.op_log
   where shop_id = 'c1111111-1111-4111-8111-111111111111'),
  array['c5000000-0000-4000-8000-000000000002']::text[],
  'الكاشير من غير الصلاحية بيشوف عملياته هو بس'
);

-- 3. وصف العضوية بتاعه هو بس (أسماء الزمايل ما تنزلش لجهازه).
select is(
  (select count(*)::int from public.shop_members
   where shop_id = 'c1111111-1111-4111-8111-111111111111'),
  1,
  'الكاشير من غير الصلاحية بيشوف صف عضويته هو بس'
);
reset role;

-- 4. المالك بيشوف كل عمليات المحل (تلاتة).
set local role authenticated;
set local request.jwt.claims = '{"sub":"c0000000-0000-4000-8000-000000000001"}';
select is(
  (select count(*)::int from public.op_log
   where shop_id = 'c1111111-1111-4111-8111-111111111111'),
  3,
  'المالك بيشوف كل عمليات المحل'
);

-- 5. وعضو محل تاني ما بيشوفش عمليات المحل أ.
set local request.jwt.claims = '{"sub":"c0000000-0000-4000-8000-000000000004"}';
select is(
  (select count(*)::int from public.op_log
   where shop_id = 'c1111111-1111-4111-8111-111111111111'),
  0,
  'عضو محل تاني ما بيشوفش عمليات المحل أ'
);
reset role;

-- ---------- المنح: نوع set_member_log_access ----------

-- 6. المالك بيمنح كاشير 1 الصلاحية، والعملية بتتطبق.
set local role authenticated;
set local request.jwt.claims = '{"sub":"c0000000-0000-4000-8000-000000000001"}';
select is(
  public.apply_operation(jsonb_build_object(
    'kind', 'set_member_log_access',
    'op_id', 'c7000000-0000-4000-8000-000000000001',
    'member_id', 'cbbbbbbb-0000-4000-8000-000000000002',
    'allowed', true
  ))->>'status',
  'applied',
  'المالك بيمنح كاشير 1 صلاحية سجل العمليات'
);

-- 7. التغيير اتحفظ على صف العضوية فعلًا.
select is(
  (select can_view_all_logs from public.shop_members
   where id = 'cbbbbbbb-0000-4000-8000-000000000002'),
  true,
  'الصلاحية اتكتبت على صف الكاشير'
);

-- 8. واتسجلت في سجل العمليات زي أي عملية إدارية.
select is(
  (select count(*)::int from public.op_log
   where kind = 'set_member_log_access'
     and ref_id = 'c7000000-0000-4000-8000-000000000001'),
  1,
  'منح الصلاحية اتسجل في سجل العمليات'
);
reset role;

-- 9. الكاشير الممنوح بيشوف العمليات المشتركة بس + عملياته هو (الخطة، بند 4):
--    عمليتين مشتركتين (كاشير 1 وكاشير 2). عملية المالك `owner` وعملية المنح
--    (`owner`) ما بتنزلوش جهازه — فيها مبالغ المشتريات والمصروفات في المرحلة 5.
set local role authenticated;
set local request.jwt.claims = '{"sub":"c0000000-0000-4000-8000-000000000002"}';
select is(
  (select count(*)::int from public.op_log
   where shop_id = 'c1111111-1111-4111-8111-111111111111'),
  2,
  'الكاشير الممنوح بيشوف المشتركة وعملياته هو بس'
);

-- 9ب. وعملية المالك (scope = owner) ما بتظهرش له حتى لو ممنوح.
select is(
  (select count(*)::int from public.op_log
   where id = 'c5000000-0000-4000-8000-000000000001'),
  0,
  'صفوف المالك ما بتظهرش للكاشير الممنوح'
);

-- 10. وصفوف الزمايل بتنزل معاها (اسم القسم في الشاشة من display_name).
select is(
  (select count(*)::int from public.shop_members
   where shop_id = 'c1111111-1111-4111-8111-111111111111'),
  3,
  'الكاشير الممنوح بيشوف صفوف زمايله (الأسماء)'
);

-- 11. والكاشير التاني اللي مش ممنوح لسه بيشوف عملياته هو بس.
set local request.jwt.claims = '{"sub":"c0000000-0000-4000-8000-000000000003"}';
select is(
  (select array_agg(id::text order by id) from public.op_log
   where shop_id = 'c1111111-1111-4111-8111-111111111111'),
  array['c5000000-0000-4000-8000-000000000003']::text[],
  'الكاشير التاني (من غير صلاحية) لسه بيشوف عملياته هو بس'
);

-- 12. الكاشير ما ينفعش يمنح نفسه ولا غيره (owner_only).
select is(
  public.apply_operation(jsonb_build_object(
    'kind', 'set_member_log_access',
    'op_id', 'c7000000-0000-4000-8000-000000000002',
    'member_id', 'cbbbbbbb-0000-4000-8000-000000000003',
    'allowed', true
  ))->>'reason',
  'owner_only',
  'الكاشير ما يقدرش يمنح صلاحية السجل'
);
reset role;

-- 13. كاشير من محل تاني: العملية مرفوضة (مش موجود في المحل).
set local role authenticated;
set local request.jwt.claims = '{"sub":"c0000000-0000-4000-8000-000000000001"}';
select is(
  public.apply_operation(jsonb_build_object(
    'kind', 'set_member_log_access',
    'op_id', 'c7000000-0000-4000-8000-000000000003',
    'member_id', 'cbbbbbbb-0000-4000-8000-000000000005',
    'allowed', true
  ))->>'reason',
  'member_not_found',
  'كاشير من محل تاني مرفوض'
);

-- 14. والقيمة اللي مش boolean مرفوضة قبل أي كتابة.
select is(
  public.apply_operation(jsonb_build_object(
    'kind', 'set_member_log_access',
    'op_id', 'c7000000-0000-4000-8000-000000000004',
    'member_id', 'cbbbbbbb-0000-4000-8000-000000000003',
    'allowed', 'yes'
  ))->>'reason',
  'bad_allowed',
  'قيمة الصلاحية لازم تكون boolean'
);
reset role;

select * from finish();
rollback;

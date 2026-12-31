-- المرحلة 1 (بند 4): decide_review — المالك بس، مرة واحدة، والموافقة بتنفّذ مرة واحدة.
begin;
-- pgTAP متثبّت في extensions (شوف supabase/seed.sql).
set search_path = public, extensions;
select plan(6);

insert into public.shops (id, name) values ('66666666-6666-4666-8666-666666666666', 'shop-review');
insert into auth.users (id, email) values
  ('cccccccc-1111-4000-8000-000000000001', 'owner-r@test.local'),
  ('cccccccc-1111-4000-8000-000000000002', 'cashier-r@test.local');
insert into public.shop_members (id, user_id, shop_id, display_name, role) values
  ('dddddddd-1111-4000-8000-000000000001', 'cccccccc-1111-4000-8000-000000000001',
   '66666666-6666-4666-8666-666666666666', 'مالك', 'owner'),
  ('dddddddd-1111-4000-8000-000000000002', 'cccccccc-1111-4000-8000-000000000002',
   '66666666-6666-4666-8666-666666666666', 'كاشير', 'cashier');

-- عملية مستنية المراجعة (زي ما apply_operation بيسجلها لما يحصل خطأ).
-- المنفّذ هنا المالك نفسه: من 0029 الموافقة بتعدّي على نفس تحقق apply_operation،
-- وset_cashier_permission من كاشير بترجع owner_only حتى عند الموافقة.
insert into public.review_queue (id, shop_id, op_id, kind, payload, "by", performed_at, received_at, reason, status)
values ('eeeeeeee-1111-4000-8000-000000000001', '66666666-6666-4666-8666-666666666666',
        'ffffffff-1111-4000-8000-000000000001', 'set_cashier_permission',
        '{"kind":"set_cashier_permission","op_id":"ffffffff-1111-4000-8000-000000000001","action":"manage_expenses","allowed":true}'::jsonb,
        'cccccccc-1111-4000-8000-000000000001', now(), now(), 'server_error', 'pending');

-- 1. الكاشير ما يقدرش يقرر.
set local role authenticated;
set local request.jwt.claims = '{"sub":"cccccccc-1111-4000-8000-000000000002"}';
select is(
  (public.decide_review('ffffffff-1111-4000-8000-000000000001', 'approve', null))->>'reason',
  'owner_only',
  'الكاشير مرفوض على قرار المراجعة'
);

-- 2. المالك يوافق → decided.
set local request.jwt.claims = '{"sub":"cccccccc-1111-4000-8000-000000000001"}';
select is(
  (public.decide_review('ffffffff-1111-4000-8000-000000000001', 'approve', 'تمام'))->>'status',
  'decided',
  'المالك يوافق → decided'
);

-- 3. الأثر حصل مرة واحدة (الصلاحية اتغيرت).
reset role;
select is(
  (select allowed from public.cashier_permissions
   where shop_id = '66666666-6666-4666-8666-666666666666' and action = 'manage_expenses'),
  true,
  'الموافقة نفّذت العملية'
);

-- 4. القرار ما يتكررش.
set local role authenticated;
set local request.jwt.claims = '{"sub":"cccccccc-1111-4000-8000-000000000001"}';
select is(
  (public.decide_review('ffffffff-1111-4000-8000-000000000001', 'reject', 'تغيير رأي'))->>'reason',
  'already_decided',
  'القرار ما يتكررش'
);

-- 5. رفض بدون ملاحظة مسموح (بند 1 و7 من خطة المرحلة 4: الملاحظة اختيارية).
reset role;
insert into public.review_queue (id, shop_id, op_id, kind, payload, "by", performed_at, received_at, reason, status)
values ('eeeeeeee-1111-4000-8000-000000000002', '66666666-6666-4666-8666-666666666666',
        'ffffffff-1111-4000-8000-000000000002', 'rename_device',
        '{"kind":"rename_device","op_id":"ffffffff-1111-4000-8000-000000000002","device_code":"B1","name":"جهاز"}'::jsonb,
        'cccccccc-1111-4000-8000-000000000002', now(), now(), 'server_error', 'pending');
set local role authenticated;
set local request.jwt.claims = '{"sub":"cccccccc-1111-4000-8000-000000000001"}';
select is(
  (public.decide_review('ffffffff-1111-4000-8000-000000000002', 'reject', '  '))->>'decision',
  'reject',
  'الرفض بدون ملاحظة مسموح'
);

-- 6. الرفض بينفّذ ولا حاجة.
select is(
  (public.decide_review('ffffffff-1111-4000-8000-000000000002', 'reject', 'مش وقته'))->>'decision',
  'reject',
  'الرفض اتسجل'
);
reset role;

select * from finish();
rollback;

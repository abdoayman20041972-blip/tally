-- المرحلة 1 (بند 3): apply_operation — idempotency، العضوية، الصلاحيات، والتحقق بصف اتكتب.
-- يتشغّل يدويًا (قرار عبده 22 ديسمبر) جوّا transaction ويرجع.

begin;
-- pgTAP متثبّت في extensions (شوف supabase/seed.sql).
set search_path = public, extensions;
select plan(16);

insert into public.shops (id, name) values
  ('44444444-4444-4444-8444-444444444444', 'shop-apply');

insert into auth.users (id, email) values
  ('dddddddd-0000-4000-8000-000000000001', 'owner-a@test.local'),
  ('dddddddd-0000-4000-8000-000000000002', 'cashier-a@test.local');

insert into public.shop_members (id, user_id, shop_id, display_name, role) values
  ('eeeeeeee-0000-4000-8000-000000000001', 'dddddddd-0000-4000-8000-000000000001',
   '44444444-4444-4444-8444-444444444444', 'مالك', 'owner'),
  ('eeeeeeee-0000-4000-8000-000000000002', 'dddddddd-0000-4000-8000-000000000002',
   '44444444-4444-4444-8444-444444444444', 'كاشير', 'cashier');

insert into public.devices (id, shop_id, code, name, created_by) values
  ('ffffffff-0000-4000-8000-000000000001', '44444444-4444-4444-8444-444444444444', 'A1', 'جهاز 1',
   'dddddddd-0000-4000-8000-000000000001'),
  ('ffffffff-0000-4000-8000-000000000002', '44444444-4444-4444-8444-444444444444', 'A2', 'جهاز الكاشير',
   'dddddddd-0000-4000-8000-000000000002');

-- 1. المالك يعدّل صلاحية → applied.
set local role authenticated;
set local request.jwt.claims = '{"sub":"dddddddd-0000-4000-8000-000000000001"}';
select is(
  (public.apply_operation('{"kind":"set_cashier_permission","op_id":"99999999-0000-4000-8000-000000000001","action":"manage_expenses","allowed":true}'::jsonb))->>'status',
  'applied',
  'المالك يعدّل صلاحية → applied'
);

-- 2. الصف اتغيّر فعلًا في الجدول (مش بحالة الرد).
select is(
  (select allowed from public.cashier_permissions
   where shop_id = '44444444-4444-4444-8444-444444444444' and action = 'manage_expenses'),
  true,
  'الصلاحية اتغيرت فعلًا في الجدول'
);

-- 3. نفس op_id تاني → applied بدون تنفيذ جديد.
select is(
  (public.apply_operation('{"kind":"set_cashier_permission","op_id":"99999999-0000-4000-8000-000000000001","action":"manage_expenses","allowed":false}'::jsonb))->>'reason',
  'already_applied',
  'نفس op_id ما بيتنفّذش مرتين'
);

-- 4. الصف لسه على القيمة الأولى (مفيش تنفيذ تاني).
select is(
  (select allowed from public.cashier_permissions
   where shop_id = '44444444-4444-4444-8444-444444444444' and action = 'manage_expenses'),
  true,
  'القيمة ما اتغيرتش من المحاولة المكررة'
);

-- 5. الكاشير يحاول يعدّل صلاحية → rejected owner_only.
set local request.jwt.claims = '{"sub":"dddddddd-0000-4000-8000-000000000002"}';
select is(
  (public.apply_operation('{"kind":"set_cashier_permission","op_id":"99999999-0000-4000-8000-000000000002","action":"manage_expenses","allowed":false}'::jsonb))->>'reason',
  'owner_only',
  'الكاشير مرفوض على الصلاحيات'
);

-- 6. الكاشير يغيّر اسم جهازه هو → applied (اسم جهاز المالك مش من حقه، عالي-5).
select is(
  (public.apply_operation('{"kind":"rename_device","op_id":"99999999-0000-4000-8000-000000000003","device_code":"A2","name":"جهاز الكاشير 2"}'::jsonb))->>'status',
  'applied',
  'الكاشير يغيّر اسم جهازه هو'
);

-- 7. صف op_log اتكتب لكل عملية مطبقة (بنعدّ بصلاحية السيرفر: الكاشير مش بيشوف سجل المالك).
reset role;
select ok(
  (select count(*) from public.op_log
   where shop_id = '44444444-4444-4444-8444-444444444444') >= 3,
  'صف op_log لكل قبول ورفض (مش القبول بس)'
);

-- 8. مستخدم من غير عضوية → rejected no_membership.
set local role authenticated;
set local request.jwt.claims = '{"sub":"dddddddd-0000-4000-8000-0000000000ff"}';
select is(
  (public.apply_operation('{"kind":"rename_device","op_id":"99999999-0000-4000-8000-000000000004","device_code":"A1","name":"x"}'::jsonb))->>'reason',
  'no_membership',
  'من غير عضوية مرفوض'
);
reset role;

-- 9. register_device بيعمل صف جهاز جديد (والـrename مش بيعمل صف — اختبار 15).
set local role authenticated;
set local request.jwt.claims = '{"sub":"dddddddd-0000-4000-8000-000000000001"}';
select is(
  (public.apply_operation('{"kind":"register_device","op_id":"99999999-0000-4000-8000-000000000005","device_code":"A9","name":"جهاز جديد"}'::jsonb))->>'status',
  'applied',
  'register_device بيعمل جهاز جديد'
);
select is(
  (select name from public.devices
   where shop_id = '44444444-4444-4444-8444-444444444444' and code = 'A9'),
  'جهاز جديد',
  'صف الجهاز الجديد اتكتب فعلًا'
);

-- 10. قراءة العضوية: الكاشير بيشوف صفه بس (مفيش recursion تحت force RLS).
set local request.jwt.claims = '{"sub":"dddddddd-0000-4000-8000-000000000002"}';
select is(
  (select count(*)::int from public.shop_members),
  1,
  'الكاشير بيشوف صفه بس في shop_members'
);

-- 11. المالك بيشوف كل صفوف محله.
set local request.jwt.claims = '{"sub":"dddddddd-0000-4000-8000-000000000001"}';
select is(
  (select count(*)::int from public.shop_members),
  2,
  'المالك بيشوف كل صفوف المحل'
);

-- 12. register_device على كود مش موجود → applied وبيعمل صف.
set local role authenticated;
set local request.jwt.claims = '{"sub":"dddddddd-0000-4000-8000-000000000001"}';
select is(
  (public.apply_operation('{"kind":"register_device","op_id":"99999999-0000-4000-8000-000000000006","device_code":"C1","name":"جهاز 3"}'::jsonb))->>'status',
  'applied',
  'register_device بيعمل جهاز جديد'
);

-- 13. register_device على كود محجوز → rejected device_code_taken (مش upsert).
select is(
  (public.apply_operation('{"kind":"register_device","op_id":"99999999-0000-4000-8000-000000000007","device_code":"C1","name":"جهاز تاني"}'::jsonb))->>'reason',
  'device_code_taken',
  'كود محجوز بيرفض مش بيتسرق'
);

-- 14. الاسم القديم ما اتغيرش من المحاولة المرفوضة.
select is(
  (select name from public.devices
   where shop_id = '44444444-4444-4444-8444-444444444444' and code = 'C1'),
  'جهاز 3',
  'المحاولة المرفوضة ما غيرتش الاسم'
);

-- 15. rename_device على كود مش موجود → rejected device_not_found (مش بيعمل صف).
select is(
  (public.apply_operation('{"kind":"rename_device","op_id":"99999999-0000-4000-8000-000000000008","device_code":"Z9","name":"مش موجود"}'::jsonb))->>'reason',
  'device_not_found',
  'rename_device مش بيعمل صف جديد'
);

select * from finish();
rollback;

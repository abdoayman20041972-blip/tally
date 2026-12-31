-- المرحلة 1 (بند 1): قيود العضوية، حارس آخر مالك، والـ21 صلاحية الافتراضية (19 + مفتاحين المرحلة 4).
-- يتشغّل يدويًا (قرار عبده 22 ديسمبر): supabase test db — مفيش مشروع اختبار منفصل.
-- محتاج مخطط auth موجود (بيتحقق منه auth.users) زي باقي الاختبارات.

begin;
-- pgTAP متثبّت في extensions (شوف supabase/seed.sql).
set search_path = public, extensions;
select plan(10);

-- محلات ومستخدمين للاختبار (rollback في الآخر).
insert into public.shops (id, name) values
  ('11111111-1111-4111-8111-111111111111', 'shop-test-1');

insert into auth.users (id, email) values
  ('aaaaaaaa-0000-4000-8000-000000000001', 'owner1@test.local'),
  ('aaaaaaaa-0000-4000-8000-000000000002', 'owner2@test.local'),
  ('aaaaaaaa-0000-4000-8000-000000000003', 'cashier1@test.local'),
  ('aaaaaaaa-0000-4000-8000-000000000004', 'blank-name@test.local');

insert into public.shop_members (id, user_id, shop_id, display_name, role) values
  ('bbbbbbbb-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000001',
   '11111111-1111-4111-8111-111111111111', 'مالك 1', 'owner'),
  ('bbbbbbbb-0000-4000-8000-000000000002', 'aaaaaaaa-0000-4000-8000-000000000002',
   '11111111-1111-4111-8111-111111111111', 'مالك 2', 'owner'),
  ('bbbbbbbb-0000-4000-8000-000000000003', 'aaaaaaaa-0000-4000-8000-000000000003',
   '11111111-1111-4111-8111-111111111111', 'كاشير', 'cashier');

-- 1. اسم فاضي مرفوض.
select throws_ok(
  $$ insert into public.shop_members (id, user_id, shop_id, display_name, role)
     values ('cccccccc-0000-4000-8000-000000000001',
             'aaaaaaaa-0000-4000-8000-000000000004',
             '11111111-1111-4111-8111-111111111111', '   ', 'cashier') $$::text,
  '23514'::char(5),
  null::text,
  'display_name الفاضي مرفوض'::text
);

-- 2. قيد الدور موجود (من 0001) — بنتأكد إنه لسه موجود.
select ok(
  exists (
    select 1 from pg_constraint
    where conrelid = 'public.shop_members'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) like '%owner%cashier%'
  ),
  'قيد الدور owner/cashier موجود'
);

-- 3. إيقاف مالك واحد مسموح (فيه مالك تاني نشط).
select lives_ok(
  $$ update public.shop_members set active = false
     where id = 'bbbbbbbb-0000-4000-8000-000000000002' $$::text,
  'إيقاف مالك مش الأخير مسموح'::text
);

-- 4. إيقاف آخر مالك مرفوض.
select throws_ok(
  $$ update public.shop_members set active = false
     where id = 'bbbbbbbb-0000-4000-8000-000000000001' $$::text,
  '23514'::char(5),
  null::text,
  'إيقاف آخر مالك مرفوض'::text
);

-- 5. الـseed عمل 21 مفتاح للمحل (19 من المرحلة 1 + change_customer وrefund_customer_credit).
select is(
  (select count(*)::int from public.cashier_permissions
   where shop_id = '11111111-1111-4111-8111-111111111111'),
  21,
  'المحل عنده 21 مفتاح'
);

-- 6. القيم الافتراضية مطابقة لخطة 7.7.
select is(
  (select string_agg(action || '=' || allowed::text, ',' order by action)
   from public.cashier_permissions
   where shop_id = '11111111-1111-4111-8111-111111111111'
     and action in ('sale_open', 'set_credit_limit', 'monthly_report')),
  'monthly_report=false,sale_open=true,set_credit_limit=false',
  'القيم الافتراضية مطابقة للخطة'
);

-- 7. تشغيل الـseed تاني ما بيضاعفش، وأي محل جديد بياخد مفاتيحه لوحده.
select public.seed_cashier_permissions('11111111-1111-4111-8111-111111111111');
insert into public.shops (id, name) values
  ('33333333-3333-4333-8333-333333333333', 'shop-test-2');
select is(
  (select count(*)::int from public.cashier_permissions
   where shop_id in ('11111111-1111-4111-8111-111111111111',
                     '33333333-3333-4333-8333-333333333333')),
  42,
  'الـseed idempotent والمحل الجديد بياخد 21'
);

-- 8. تنزيل دور آخر مالك لكاشير مرفوض.
select throws_ok(
  $$ update public.shop_members set role = 'cashier'
     where id = 'bbbbbbbb-0000-4000-8000-000000000001' $$::text,
  '23514'::char(5),
  null::text,
  'تنزيل دور آخر مالك مرفوض'::text
);

-- 9. تعيين removed_at على آخر مالك مرفوض.
select throws_ok(
  $$ update public.shop_members set removed_at = now()
     where id = 'bbbbbbbb-0000-4000-8000-000000000001' $$::text,
  '23514'::char(5),
  null::text,
  'إزالة آخر مالك مرفوضة'::text
);

-- 10. حذف آخر مالك من القاعدة مرفوض كمان (مش بس من التطبيق).
select throws_ok(
  $$ delete from public.shop_members
     where id = 'bbbbbbbb-0000-4000-8000-000000000001' $$::text,
  '23514'::char(5),
  null::text,
  'حذف آخر مالك مرفوض'::text
);

select * from finish();
rollback;

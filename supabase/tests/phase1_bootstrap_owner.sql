-- المرحلة 1 (بند 9): أول مالك — محل + عضوية مالك مع بعض، وidempotent.
begin;
-- pgTAP متثبّت في extensions (شوف supabase/seed.sql).
set search_path = public, extensions;
select plan(9);

insert into auth.users (id, email) values
  ('dddddddd-3333-4000-8000-000000000001', 'first-owner@test.local'),
  ('dddddddd-3333-4000-8000-000000000002', 'second-owner@test.local');

-- 1. بيرجّع معرّف محل.
select ok(
  public.bootstrap_owner('محل الدجاج', 'dddddddd-3333-4000-8000-000000000001', 'عبده') is not null,
  'bootstrap_owner returns a shop id'
);

-- 2. المحل اتعمل بالاسم اللي اتبعت.
select is(
  (select s.name from public.shops s
   join public.shop_members m on m.shop_id = s.id
   where m.user_id = 'dddddddd-3333-4000-8000-000000000001'),
  'محل الدجاج',
  'shop is created with the given name'
);

-- 3. العضوية مالك نشط وغير مشال. (format بيرندر البوليان t/f)
select is(
  (select format('%s/%s/%s', m.role, m.active, m.removed_at is null) from public.shop_members m
   where m.user_id = 'dddddddd-3333-4000-8000-000000000001'),
  'owner/t/t',
  'membership is an active, not-removed owner'
);

-- 4. الاسم الظاهر مكتوب.
select is(
  (select m.display_name from public.shop_members m
   where m.user_id = 'dddddddd-3333-4000-8000-000000000001'),
  'عبده',
  'display_name is stored'
);

-- 5. الـ21 صلاحية الافتراضية اتكتبت للمحل الجديد (19 + مفتاحين المرحلة 4).
select is(
  (select count(*)::int from public.cashier_permissions p
   join public.shop_members m on m.shop_id = p.shop_id
   where m.user_id = 'dddddddd-3333-4000-8000-000000000001'),
  21,
  'the 21 default cashier permissions are seeded'
);

-- 6. idempotent: نداء تاني بيرجّع نفس المحل.
select is(
  public.bootstrap_owner('محل تاني', 'dddddddd-3333-4000-8000-000000000001', 'عبده'),
  (select m.shop_id from public.shop_members m
   where m.user_id = 'dddddddd-3333-4000-8000-000000000001'),
  'second call returns the same shop instead of creating another'
);

-- 7. ومفيش محل زيادة.
select is(
  (select count(*)::int from public.shops where name = 'محل تاني'),
  0,
  'no second shop was created'
);

-- 8. اسم محل فاضي مرفوض.
select throws_ok(
  $$ select public.bootstrap_owner('  ', 'dddddddd-3333-4000-8000-000000000002', 'حد') $$::text,
  '23514'::char(5),
  null::text,
  'blank shop name is rejected'::text
);

-- 9. anon ما يقدرش ينفّذها.
select ok(
  not has_function_privilege('anon', 'public.bootstrap_owner(text, uuid, text)', 'execute')
  and not has_function_privilege('authenticated', 'public.bootstrap_owner(text, uuid, text)', 'execute'),
  'bootstrap_owner is not executable by client roles'
);

select * from finish();
rollback;

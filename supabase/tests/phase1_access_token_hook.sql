-- المرحلة 1 (بند 8): Access Token Hook — المحل والدور من العضوية الفعلية.
begin;
-- pgTAP متثبّت في extensions (شوف supabase/seed.sql).
set search_path = public, extensions;
select plan(8);

insert into public.shops (id, name) values
  ('77777777-7777-4777-8777-777777777777', 'shop-hook');

insert into auth.users (id, email) values
  ('dddddddd-2222-4000-8000-000000000001', 'owner-h@test.local'),
  ('dddddddd-2222-4000-8000-000000000002', 'cashier-h@test.local'),
  ('dddddddd-2222-4000-8000-000000000003', 'disabled-h@test.local'),
  ('dddddddd-2222-4000-8000-000000000004', 'removed-h@test.local'),
  ('dddddddd-2222-4000-8000-000000000005', 'nobody-h@test.local'),
  ('dddddddd-2222-4000-8000-000000000006', 'twice-h@test.local');

insert into public.shop_members (id, user_id, shop_id, display_name, role, active, removed_at) values
  ('eeeeeeee-2222-4000-8000-000000000001', 'dddddddd-2222-4000-8000-000000000001',
   '77777777-7777-4777-8777-777777777777', 'مالك', 'owner', true, null),
  ('eeeeeeee-2222-4000-8000-000000000002', 'dddddddd-2222-4000-8000-000000000002',
   '77777777-7777-4777-8777-777777777777', 'كاشير', 'cashier', true, null),
  ('eeeeeeee-2222-4000-8000-000000000003', 'dddddddd-2222-4000-8000-000000000003',
   '77777777-7777-4777-8777-777777777777', 'موقوف', 'cashier', false, null),
  ('eeeeeeee-2222-4000-8000-000000000004', 'dddddddd-2222-4000-8000-000000000004',
   '77777777-7777-4777-8777-777777777777', 'مشال', 'cashier', true, now());

-- عضو في محلين: الحالة اللي apply_operation بيرفضها، والهوك ما بيحطش محل.
insert into public.shops (id, name) values
  ('88888888-8888-4888-8888-888888888888', 'shop-hook-2');
insert into public.shop_members (id, user_id, shop_id, display_name, role, active, removed_at) values
  ('eeeeeeee-2222-4000-8000-000000000006', 'dddddddd-2222-4000-8000-000000000006',
   '77777777-7777-4777-8777-777777777777', 'مكرر 1', 'cashier', true, null),
  ('eeeeeeee-2222-4000-8000-000000000007', 'dddddddd-2222-4000-8000-000000000006',
   '88888888-8888-4888-8888-888888888888', 'مكرر 2', 'cashier', true, null);

-- 1. المالك: المحل والدور والتفعيل.
select is(
  (public.custom_access_token_hook(
    '{"user_id":"dddddddd-2222-4000-8000-000000000001","claims":{"app_metadata":{}}}'::jsonb
  ) -> 'claims' -> 'app_metadata'),
  '{"shop_id":"77777777-7777-4777-8777-777777777777","shop_role":"owner","member_active":true}'::jsonb,
  'owner gets shop_id, shop_role=owner and member_active=true'
);

-- 2. الكاشير: نفس الحاجة بدور cashier.
select is(
  (public.custom_access_token_hook(
    '{"user_id":"dddddddd-2222-4000-8000-000000000002","claims":{"app_metadata":{}}}'::jsonb
  ) -> 'claims' -> 'app_metadata' ->> 'shop_role'),
  'cashier',
  'cashier gets shop_role=cashier'
);

-- 3. الموقوف: المحل موجود، والتفعيل false (الشاشة بتقول موقوف، والـRLS بتقفل).
select is(
  (public.custom_access_token_hook(
    '{"user_id":"dddddddd-2222-4000-8000-000000000003","claims":{"app_metadata":{}}}'::jsonb
  ) -> 'claims' -> 'app_metadata'),
  '{"shop_id":"77777777-7777-4777-8777-777777777777","shop_role":"cashier","member_active":false}'::jsonb,
  'disabled member keeps shop_id but member_active=false'
);

-- 4. المشال: مفيش محل ولا دور خالص (زي is_active_member بعد 0015).
select is(
  (public.custom_access_token_hook(
    '{"user_id":"dddddddd-2222-4000-8000-000000000004","claims":{"app_metadata":{}}}'::jsonb
  ) -> 'claims' -> 'app_metadata'),
  '{"member_active":false}'::jsonb,
  'removed member gets no shop_id and no role'
);

-- 5. من غير عضوية: مفيش محل، والتفعيل false.
select is(
  (public.custom_access_token_hook(
    '{"user_id":"dddddddd-2222-4000-8000-000000000005","claims":{"app_metadata":{}}}'::jsonb
  ) -> 'claims' -> 'app_metadata'),
  '{"member_active":false}'::jsonb,
  'user without membership gets no shop_id'
);

-- 6. أكتر من عضوية: مفيش محل (الحالة مرفوضة أصلًا في apply_operation).
select is(
  (public.custom_access_token_hook(
    '{"user_id":"dddddddd-2222-4000-8000-000000000006","claims":{"app_metadata":{}}}'::jsonb
  ) -> 'claims' -> 'app_metadata'),
  '{"member_active":false}'::jsonb,
  'duplicate membership gets no shop_id'
);

-- 7. claim قديم متسجل بالإيد بيتشال لما العضوية تختفي.
select is(
  (public.custom_access_token_hook(
    '{"user_id":"dddddddd-2222-4000-8000-000000000005","claims":{"app_metadata":{"shop_id":"88888888-8888-4888-8888-888888888888","shop_role":"owner","keep":"me"}}}'::jsonb
  ) -> 'claims' -> 'app_metadata'),
  '{"keep":"me","member_active":false}'::jsonb,
  'stale shop_id and shop_role are dropped, other app_metadata kept'
);

-- 8. باقي الـclaims ما بتتلمسش (sub وaud مثلاً).
select is(
  ((public.custom_access_token_hook(
    '{"user_id":"dddddddd-2222-4000-8000-000000000002","claims":{"sub":"dddddddd-2222-4000-8000-000000000002","aud":"authenticated","app_metadata":{}}}'::jsonb
  ) -> 'claims') - 'app_metadata'),
  '{"sub":"dddddddd-2222-4000-8000-000000000002","aud":"authenticated"}'::jsonb,
  'other claims are preserved'
);

select * from finish();
rollback;

-- المرحلة ٢ (بند ٣ — القراءة والمزامنة): سياسات قراءة 0030.
--
-- اللي بيتقاس هنا هو السيرفر: كاشير بيقرا أصناف وعملاء ودفتر محلّه، صفر من محل
-- تاني، وصفر من `entity_revisions`؛ والمالك بيقرا مراجعات محلّه بس؛ و`anon`
-- مرفوض؛ والكتابة المباشرة لسه مقفولة (الكتابة من `apply_operation` في 0031).
--
-- الملف ده ما بيقيسش الاستريمات — دي في `tests/unit/phase2-streams.test.ts`،
-- والنسخ الفعلي على جهاز كاشير بيتأكد على جهاز حقيقي (شوف تقرير البند).

begin;
set search_path = public, extensions;
select plan(26);

-- ---------- الصلاحيات والسياسات ----------

-- 1. الصلاحية الممنوحة للكلاينت على الجداول الأربعة: SELECT بس، على الأربعة.
select is(
  (select array_agg((table_name || ':' || privilege_type)::text order by table_name)
   from information_schema.table_privileges
   where table_schema = 'public' and grantee = 'authenticated'
     and table_name in ('products', 'customers', 'customer_ledger', 'entity_revisions')),
  array[
    'customer_ledger:SELECT',
    'customers:SELECT',
    'entity_revisions:SELECT',
    'products:SELECT'
  ]::text[],
  'the four phase-2 tables grant SELECT only, to authenticated'
);

-- 2. ومفيش كتابة مباشرة من أي دور عميل على أي واحدة منهم.
select ok(
  not exists (
    select 1 from information_schema.table_privileges
    where table_schema = 'public'
      and grantee in ('anon', 'authenticated')
      and privilege_type in ('INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER')
      and table_name in ('products', 'customers', 'customer_ledger', 'entity_revisions')
  ),
  'no direct write privilege on the four tables for client roles'
);

-- 3. السياسات الأربعة بالاسم والأمر والدور.
select is(
  (select array_agg((tablename || '.' || policyname || ':' || cmd || ':' || array_to_string(roles, ','))::text
                    order by tablename, policyname)
   from pg_policies
   where schemaname = 'public'
     and tablename in ('products', 'customers', 'customer_ledger', 'entity_revisions')),
  array[
    'customer_ledger.customer_ledger_select:SELECT:authenticated',
    'customers.customers_select:SELECT:authenticated',
    'entity_revisions.entity_revisions_select:SELECT:authenticated',
    'products.products_select:SELECT:authenticated'
  ]::text[],
  'exactly four SELECT policies on the phase-2 tables'
);

-- 4-7. كل سياسة لوحدها.
select is(
  (select (cmd || ':' || array_to_string(roles, ','))::text from pg_policies
   where schemaname = 'public' and tablename = 'products' and policyname = 'products_select'),
  'SELECT:authenticated',
  'products_select is SELECT to authenticated'
);

select is(
  (select (cmd || ':' || array_to_string(roles, ','))::text from pg_policies
   where schemaname = 'public' and tablename = 'customers' and policyname = 'customers_select'),
  'SELECT:authenticated',
  'customers_select is SELECT to authenticated'
);

select is(
  (select (cmd || ':' || array_to_string(roles, ','))::text from pg_policies
   where schemaname = 'public' and tablename = 'customer_ledger' and policyname = 'customer_ledger_select'),
  'SELECT:authenticated',
  'customer_ledger_select is SELECT to authenticated'
);

select is(
  (select (cmd || ':' || array_to_string(roles, ','))::text from pg_policies
   where schemaname = 'public' and tablename = 'entity_revisions' and policyname = 'entity_revisions_select'),
  'SELECT:authenticated',
  'entity_revisions_select is SELECT to authenticated'
);

-- ---------- بيانات الاختبار ----------

insert into public.shops (id, name) values
  ('a1111111-1111-4111-8111-111111111111', 'shop-a'),
  ('b2222222-2222-4222-8222-222222222222', 'shop-b');

insert into auth.users (id, email) values
  ('a0000000-0000-4000-8000-000000000001', 'owner-a@test.local'),
  ('a0000000-0000-4000-8000-000000000002', 'cashier-a@test.local'),
  ('a0000000-0000-4000-8000-000000000003', 'disabled-a@test.local'),
  ('a0000000-0000-4000-8000-000000000006', 'removed-active-a@test.local'),
  ('b0000000-0000-4000-8000-000000000005', 'owner-b@test.local');

insert into public.shop_members (id, user_id, shop_id, display_name, role, active, removed_at) values
  ('a2000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000001',
   'a1111111-1111-4111-8111-111111111111', 'مالك أ', 'owner', true, null),
  ('a2000000-0000-4000-8000-000000000002', 'a0000000-0000-4000-8000-000000000002',
   'a1111111-1111-4111-8111-111111111111', 'كاشير نشط', 'cashier', true, null),
  ('a2000000-0000-4000-8000-000000000003', 'a0000000-0000-4000-8000-000000000003',
   'a1111111-1111-4111-8111-111111111111', 'كاشير موقوف', 'cashier', false, null),
  -- الإزالة اللي بتسيب active = true (0015 بتعتبرها مشالة برضه).
  ('a2000000-0000-4000-8000-000000000006', 'a0000000-0000-4000-8000-000000000006',
   'a1111111-1111-4111-8111-111111111111', 'كاشير مشال لسه active', 'cashier', true, now()),
  ('b2000000-0000-4000-8000-000000000005', 'b0000000-0000-4000-8000-000000000005',
   'b2222222-2222-4222-8222-222222222222', 'مالك ب', 'owner', true, null);

insert into public.products (id, shop_id, name, unit, price, sort) values
  ('a8000000-0000-4000-8000-000000000001', 'a1111111-1111-4111-8111-111111111111', 'فراخ كامل', 'kg', 12000, 1),
  ('a8000000-0000-4000-8000-000000000002', 'a1111111-1111-4111-8111-111111111111', 'بانيه', 'kg', 15000, 2),
  ('b8000000-0000-4000-8000-000000000001', 'b2222222-2222-4222-8222-222222222222', 'بط', 'piece', 9000, 1);

insert into public.customers (id, shop_id, name, phone, credit_limit) values
  ('a9000000-0000-4000-8000-000000000001', 'a1111111-1111-4111-8111-111111111111', 'عميل أ1', '01000000001', 50000),
  ('a9000000-0000-4000-8000-000000000002', 'a1111111-1111-4111-8111-111111111111', 'عميل أ2', null, null),
  ('b9000000-0000-4000-8000-000000000001', 'b2222222-2222-4222-8222-222222222222', 'عميل ب1', null, null);

insert into public.customer_ledger (id, shop_id, customer_id, amount, reason, business_date, at) values
  ('aa000000-0000-4000-8000-000000000001', 'a1111111-1111-4111-8111-111111111111',
   'a9000000-0000-4000-8000-000000000001', 50000, 'opening_balance', current_date, now()),
  ('aa000000-0000-4000-8000-000000000002', 'a1111111-1111-4111-8111-111111111111',
   'a9000000-0000-4000-8000-000000000002', 2500, 'sale_credit', current_date, now()),
  ('bb000000-0000-4000-8000-000000000001', 'b2222222-2222-4222-8222-222222222222',
   'b9000000-0000-4000-8000-000000000001', 7000, 'opening_balance', current_date, now());

insert into public.entity_revisions (id, shop_id, entity_type, entity_id, rev, action, at) values
  ('ac000000-0000-4000-8000-000000000001', 'a1111111-1111-4111-8111-111111111111',
   'product', 'a8000000-0000-4000-8000-000000000001', 1, 'set_prices', now()),
  ('ac000000-0000-4000-8000-000000000002', 'a1111111-1111-4111-8111-111111111111',
   'customer', 'a9000000-0000-4000-8000-000000000001', 1, 'set_credit_limit', now()),
  ('bc000000-0000-4000-8000-000000000001', 'b2222222-2222-4222-8222-222222222222',
   'product', 'b8000000-0000-4000-8000-000000000001', 1, 'set_prices', now());

-- ---------- الكاشير: محلّه بس ----------

set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-4000-8000-000000000002"}';

-- 8-9. الأصناف.
select is(
  (select count(*)::int from public.products where shop_id = 'a1111111-1111-4111-8111-111111111111'),
  2,
  'cashier reads the two products of his own shop'
);

select is(
  (select count(*)::int from public.products where shop_id = 'b2222222-2222-4222-8222-222222222222'),
  0,
  'cashier reads zero products of the other shop'
);

-- 10-11. العملاء.
select is(
  (select count(*)::int from public.customers where shop_id = 'a1111111-1111-4111-8111-111111111111'),
  2,
  'cashier reads the two customers of his own shop'
);

select is(
  (select count(*)::int from public.customers where shop_id = 'b2222222-2222-4222-8222-222222222222'),
  0,
  'cashier reads zero customers of the other shop'
);

-- 12-13. الدفتر.
select is(
  (select count(*)::int from public.customer_ledger where shop_id = 'a1111111-1111-4111-8111-111111111111'),
  2,
  'cashier reads the two ledger rows of his own shop'
);

select is(
  (select count(*)::int from public.customer_ledger where shop_id = 'b2222222-2222-4222-8222-222222222222'),
  0,
  'cashier reads zero ledger rows of the other shop'
);

-- 14-15. سجل المراجعات: صفر للكاشير حتى في محلّه هو.
select is(
  (select count(*)::int from public.entity_revisions),
  0,
  'cashier reads zero entity_revisions in total'
);

select is(
  (select count(*)::int from public.entity_revisions where shop_id = 'a1111111-1111-4111-8111-111111111111'),
  0,
  'cashier reads zero entity_revisions of his own shop'
);

reset role;

-- ---------- المالك: كل المحل، والمراجعات ----------

set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-4000-8000-000000000001"}';

-- 16-17. المراجعات للمالك بس، ومحلّه بس.
select is(
  (select count(*)::int from public.entity_revisions where shop_id = 'a1111111-1111-4111-8111-111111111111'),
  2,
  'owner reads the two entity_revisions of his own shop'
);

select is(
  (select count(*)::int from public.entity_revisions where shop_id = 'b2222222-2222-4222-8222-222222222222'),
  0,
  'owner reads zero entity_revisions of the other shop'
);

-- 18. الضابط الموجب: المالك بيقرا الأصناف كمان (السياسة مش قافلة عليه).
select is(
  (select count(*)::int from public.products where shop_id = 'a1111111-1111-4111-8111-111111111111'),
  2,
  'owner reads the products of his own shop'
);

reset role;

-- 19. كاشير المحل التاني: بيشوف محلّه، وصفر من محل A. من غير الضابط ده
--     الاختبارات السالبة فوق بتعدّي لو RLS باظت خالص.
set local role authenticated;
set local request.jwt.claims = '{"sub":"b0000000-0000-4000-8000-000000000005"}';
select is(
  (select format('%s/%s/%s/%s/%s/%s/%s',
     (select count(*) from public.products where shop_id = 'b2222222-2222-4222-8222-222222222222'),
     (select count(*) from public.products where shop_id = 'a1111111-1111-4111-8111-111111111111'),
     (select count(*) from public.customers where shop_id = 'b2222222-2222-4222-8222-222222222222'),
     (select count(*) from public.customers where shop_id = 'a1111111-1111-4111-8111-111111111111'),
     (select count(*) from public.customer_ledger where shop_id = 'b2222222-2222-4222-8222-222222222222'),
     (select count(*) from public.customer_ledger where shop_id = 'a1111111-1111-4111-8111-111111111111'),
     (select count(*) from public.entity_revisions))),
  '1/0/1/0/1/0/1',
  'shop B owner sees shop B only, and his own revisions'
);
reset role;

-- ---------- الموقوف والمشال: صفر ----------

-- 20. العضو الموقوف (active = false).
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-4000-8000-000000000003"}';
select is(
  (select format('%s/%s/%s/%s',
     (select count(*) from public.products),
     (select count(*) from public.customers),
     (select count(*) from public.customer_ledger),
     (select count(*) from public.entity_revisions))),
  '0/0/0/0',
  'disabled member sees no products, customers, ledger or revisions'
);
reset role;

-- 21. العضو المشال اللي الصف بتاعه لسه active = true (0015).
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-4000-8000-000000000006"}';
select is(
  (select format('%s/%s/%s/%s',
     (select count(*) from public.products),
     (select count(*) from public.customers),
     (select count(*) from public.customer_ledger),
     (select count(*) from public.entity_revisions))),
  '0/0/0/0',
  'removed member (still active) sees nothing'
);
reset role;

-- ---------- anon: مرفوض على الأربعة ----------

-- 22-25. من غير grant، أي SELECT بيقع بـ42501 قبل ما RLS تشتغل.
set local role anon;
select throws_ok(
  'select 1 from public.products limit 1'::text, '42501'::char(5), null::text,
  'anon cannot read products'::text
);
select throws_ok(
  'select 1 from public.customers limit 1'::text, '42501'::char(5), null::text,
  'anon cannot read customers'::text
);
select throws_ok(
  'select 1 from public.customer_ledger limit 1'::text, '42501'::char(5), null::text,
  'anon cannot read customer_ledger'::text
);
select throws_ok(
  'select 1 from public.entity_revisions limit 1'::text, '42501'::char(5), null::text,
  'anon cannot read entity_revisions'::text
);
reset role;

-- 26. والكاشير ما بيكتبش الأصناف مباشرة (الكتابة من apply_operation في 0031).
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-4000-8000-000000000002"}';
select throws_ok(
  $$ insert into public.products (id, shop_id, name, unit, price)
     values ('ad000000-0000-4000-8000-000000000001', 'a1111111-1111-4111-8111-111111111111', 'صنف', 'kg', 1000) $$::text,
  '42501'::char(5), null::text,
  'cashier cannot insert a product directly'::text
);
reset role;

select * from finish();
rollback;

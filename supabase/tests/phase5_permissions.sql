-- المرحلة 5 (بند 4): مصفوفة الصلاحيات 10 جداول × 5 أدوار = 50 خلية.
--
-- الأدوار الخمسة: مالك، وكاشير ممنوح `manage_suppliers_purchases`، وكاشير ممنوح
-- `manage_expenses`، وكاشير ممنوح `manage_products`، وكاشير بلا منح.
-- الصلاحيات على مستوى المحل (0011)، فكل دور في محل لوحده — وده اللي بيخلي
-- الخمسين خلية قابلة للقياس فعلًا عبر RLS مش بالنظر في السياسة.
begin;
set search_path = public, extensions;
select plan(10);

insert into public.shops (id, name) values
  ('b5555555-5555-4555-8555-555555555501', 'p5-owner'),
  ('b5555555-5555-4555-8555-555555555502', 'p5-sup'),
  ('b5555555-5555-4555-8555-555555555503', 'p5-exp'),
  ('b5555555-5555-4555-8555-555555555504', 'p5-prod'),
  ('b5555555-5555-4555-8555-555555555505', 'p5-none');

insert into auth.users (id, email) values
  ('d6666666-0000-4000-8000-000000000001', 'p5p-owner@test.local'),
  ('d6666666-0000-4000-8000-000000000002', 'p5p-sup@test.local'),
  ('d6666666-0000-4000-8000-000000000003', 'p5p-exp@test.local'),
  ('d6666666-0000-4000-8000-000000000004', 'p5p-prod@test.local'),
  ('d6666666-0000-4000-8000-000000000005', 'p5p-none@test.local');

insert into public.shop_members (id, user_id, shop_id, display_name, role) values
  ('e6666666-0000-4000-8000-000000000001', 'd6666666-0000-4000-8000-000000000001',
   'b5555555-5555-4555-8555-555555555501', 'مالك', 'owner'),
  ('e6666666-0000-4000-8000-000000000002', 'd6666666-0000-4000-8000-000000000002',
   'b5555555-5555-4555-8555-555555555502', 'كاشير مشتريات', 'cashier'),
  ('e6666666-0000-4000-8000-000000000003', 'd6666666-0000-4000-8000-000000000003',
   'b5555555-5555-4555-8555-555555555503', 'كاشير مصروفات', 'cashier'),
  ('e6666666-0000-4000-8000-000000000004', 'd6666666-0000-4000-8000-000000000004',
   'b5555555-5555-4555-8555-555555555504', 'كاشير أصناف', 'cashier'),
  ('e6666666-0000-4000-8000-000000000005', 'd6666666-0000-4000-8000-000000000005',
   'b5555555-5555-4555-8555-555555555505', 'كاشير بلا منح', 'cashier');

update public.cashier_permissions set allowed = true
 where shop_id = 'b5555555-5555-4555-8555-555555555502' and action = 'manage_suppliers_purchases';
update public.cashier_permissions set allowed = true
 where shop_id = 'b5555555-5555-4555-8555-555555555503' and action = 'manage_expenses';
update public.cashier_permissions set allowed = true
 where shop_id = 'b5555555-5555-4555-8555-555555555504' and action = 'manage_products';

-- صف واحد في كل جدول لكل محل، عشان العد يبقى معناه.
do $$
declare
  s record;
  v_supplier uuid;
  v_product uuid;
  v_category uuid;
begin
  for s in
    select id from public.shops
     where id between 'b5555555-5555-4555-8555-555555555501' and 'b5555555-5555-4555-8555-555555555505'
  loop
    insert into public.suppliers (id, shop_id, name)
      values (gen_random_uuid(), s.id, 'مورد') returning id into v_supplier;
    insert into public.purchases (id, shop_id, supplier_id, bought_at, business_date, total)
      values (gen_random_uuid(), s.id, v_supplier, now(), current_date, 1000);
    insert into public.supplier_payments
      (id, shop_id, supplier_id, kind, direction, amount, business_date)
      values (gen_random_uuid(), s.id, v_supplier, 'payment', 'out', 100, current_date);
    insert into public.supplier_ledger
      (id, shop_id, supplier_id, amount, reason, business_date, at)
      values (gen_random_uuid(), s.id, v_supplier, 1000, 'purchase_credit', current_date, now());
    insert into public.products (id, shop_id, name, unit)
      values (gen_random_uuid(), s.id, 'صنف', 'kg') returning id into v_product;
    insert into public.waste_logs (id, shop_id, product_id, qty, unit, business_date, at)
      values (gen_random_uuid(), s.id, v_product, 100, 'kg', current_date, now());
    -- اسم مش من فئات البذر (0055) عشان مفيش تعارض على (shop_id, name).
    insert into public.expense_categories (id, shop_id, name)
      values (gen_random_uuid(), s.id, 'صيانة') returning id into v_category;
    insert into public.expenses
      (id, shop_id, category, category_id, category_name_snapshot, amount, business_date, at)
      values (gen_random_uuid(), s.id, 'صيانة', v_category, 'صيانة', 100, current_date, now());
    insert into public.entity_revisions (id, shop_id, entity_type, entity_id, rev, at)
      values (gen_random_uuid(), s.id, 'purchase', v_supplier, 1, now());
    insert into public.review_queue (id, shop_id, op_id, kind)
      values (gen_random_uuid(), s.id, gen_random_uuid(), 'record_purchase');
    insert into public.op_log (id, shop_id, at, kind, scope)
      values (gen_random_uuid(), s.id, now(), 'record_purchase', 'owner');
  end loop;
end $$;

-- جدول تجميع: صف لكل (جدول، دور) بعدد الصفوف اللي الدور ده بيشوفها.
-- الجدول بيتعمل بصلاحية الـowner، والقراءة والكتابة عليه لـauthenticated:
-- العد لازم يتم بدور العميل، لأن RLS مش بتتطبق على الـsuperuser.
create temp table seen (tbl text, role text, n int) on commit drop;
grant select, insert on seen to authenticated;

set local role authenticated;

do $$
declare
  r record;
begin
  for r in
    select * from (values
      ('d6666666-0000-4000-8000-000000000001', 'owner'),
      ('d6666666-0000-4000-8000-000000000002', 'sup'),
      ('d6666666-0000-4000-8000-000000000003', 'exp'),
      ('d6666666-0000-4000-8000-000000000004', 'prod'),
      ('d6666666-0000-4000-8000-000000000005', 'none')
    ) as v(user_id, role)
  loop
    execute format('set local request.jwt.claims = %L', json_build_object('sub', r.user_id)::text);
    insert into seen
    select 'suppliers', r.role, count(*) from public.suppliers
    union all select 'purchases', r.role, count(*) from public.purchases
    union all select 'supplier_payments', r.role, count(*) from public.supplier_payments
    union all select 'supplier_ledger', r.role, count(*) from public.supplier_ledger
    union all select 'expenses', r.role, count(*) from public.expenses
    union all select 'expense_categories', r.role, count(*) from public.expense_categories
    union all select 'waste_logs', r.role, count(*) from public.waste_logs
    union all select 'entity_revisions', r.role, count(*) from public.entity_revisions
    union all select 'review_queue', r.role, count(*) from public.review_queue
    union all select 'op_log', r.role, count(*) from public.op_log;
  end loop;
end $$;

-- ترتيب الأدوار في كل مصفوفة: مالك، مشتريات، مصروفات، أصناف، بلا منح.
select is(
  (select array_agg(n order by array_position(array['owner','sup','exp','prod','none'], role))
     from seen where tbl = 'suppliers'),
  array[1, 1, 0, 0, 0],
  'suppliers: مالك ومشتريات بس'
);
select is(
  (select array_agg(n order by array_position(array['owner','sup','exp','prod','none'], role))
     from seen where tbl = 'purchases'),
  array[1, 1, 0, 0, 0],
  'purchases: مالك ومشتريات بس'
);
select is(
  (select array_agg(n order by array_position(array['owner','sup','exp','prod','none'], role))
     from seen where tbl = 'supplier_payments'),
  array[1, 1, 0, 0, 0],
  'supplier_payments: مالك ومشتريات بس'
);
select is(
  (select array_agg(n order by array_position(array['owner','sup','exp','prod','none'], role))
     from seen where tbl = 'supplier_ledger'),
  array[1, 1, 0, 0, 0],
  'supplier_ledger: مالك ومشتريات بس'
);
select is(
  (select array_agg(n order by array_position(array['owner','sup','exp','prod','none'], role))
     from seen where tbl = 'expenses'),
  array[1, 0, 1, 0, 0],
  'expenses: مالك ومصروفات بس'
);
select is(
  (select array_agg(n order by array_position(array['owner','sup','exp','prod','none'], role))
     from seen where tbl = 'expense_categories'),
  -- 5 فئات بذر + «صيانة» في المحلين المفتوحين.
  array[6, 0, 6, 0, 0],
  'expense_categories: مالك ومصروفات بس'
);
select is(
  (select array_agg(n order by array_position(array['owner','sup','exp','prod','none'], role))
     from seen where tbl = 'waste_logs'),
  array[1, 0, 0, 1, 0],
  'waste_logs: مالك وأصناف بس'
);
select is(
  (select array_agg(n order by array_position(array['owner','sup','exp','prod','none'], role))
     from seen where tbl = 'entity_revisions'),
  array[1, 0, 0, 0, 0],
  'entity_revisions: مالك بس (الصفوف دي مش صفوفهم)'
);
select is(
  (select array_agg(n order by array_position(array['owner','sup','exp','prod','none'], role))
     from seen where tbl = 'review_queue'),
  array[1, 0, 0, 0, 0],
  'review_queue: مالك بس (الصفوف مش بتاعتهم)'
);
select is(
  (select array_agg(n order by array_position(array['owner','sup','exp','prod','none'], role))
     from seen where tbl = 'op_log'),
  array[1, 0, 0, 0, 0],
  'op_log: مالك بس (مفيش صف scope=shared ولا can_view_all_logs)'
);

reset role;
select * from finish();
rollback;

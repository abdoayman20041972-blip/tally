-- Permission gate tests (plan 7.3). Run with: supabase test db
-- These assert the database state, not the app: anon can read and write
-- nothing, signed-in users can only touch poc_notes directly, and the owner
-- reads and deletes client_errors rows (7ب: الإدراج بيمر على دالة، والقراءة
-- والحذف للمالك).
--
-- كل تأكيد هنا مكتوب بالاسم: جدول باسمه، صلاحية بنوعها، سياسة باسمها.
-- مفيش عدّاد مجمّع زي «4 grants / 4 policies»: العدّاد بيفضل يعدّي لما المرحلة
-- تزوّد جداول (ده اللي حصل في 0013)، وبيقيس رقم مش نيّة. اللي تحت بيقيس
-- المصفوفة نفسها، فأي grant أو policy زيادة — مقصودة أو بالغلط — بتفشل.

begin;
-- pgTAP متثبّت في extensions (شوف supabase/seed.sql).
set search_path = public, extensions;
select plan(54);

-- ---------- RLS وحدود الجداول ----------

-- 1. RLS مفعّل على كل جدول في public.
select ok(
  not exists (
    select 1 from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind = 'r' and c.relrowsecurity = false
  ),
  'RLS enabled on every public table'
);

-- 2. وforce كمان، عشان مالك الجدول ما يعديش عليه بالغلط.
select ok(
  not exists (
    select 1 from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind = 'r' and c.relforcerowsecurity = false
  ),
  'RLS forced on every public table'
);

-- 3. جداول الخطة + poc_notes + جداول المراحل المدموجة: review_decisions (0046،
-- المرحلة ٣)، وجداول المرحلة ٥ (الموردين والمشتريات والدفتر والدفعات والمصروفات
-- والفئات والهالك)، وجداول 7أ (service_pings وprivate_tokens)، و`opening_zero_acks`
-- و`cash_flow` (view، مش جدول) من 0070.
-- جداول البيع (sales/sale_lines/sale_payments) من ضمن الـ25 أصلاً؛ 0045 بيزوّد
-- أعمدة وفهارس عليها، مش جداول جديدة.
select is(
  (select count(*)::int from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relkind = 'r'),
  32,
  '32 tables in public (plan tables + poc_notes + phase-3/5/6/7a tables)'
);

-- ---------- الصلاحيات: anon ممنوع تمامًا ----------

-- 4. anon مالوش أي صلاحية جدول.
select ok(
  not exists (
    select 1 from information_schema.table_privileges
    where table_schema = 'public' and grantee = 'anon'
  ),
  'anon has no table privileges'
);

-- ---------- الصلاحيات: authenticated — المصفوفة بالكامل، جدول جدول ----------

-- 5. المصفوفة الكاملة: كل صف grant لـauthenticated في القايمة اللي تحت بالظبط.
-- `backup_runs:SELECT` و`service_pings:SELECT` جايين من 7أ (0081/0082): المالك
-- بيقرا آخر نسخة وسجل النبض باستعلام مباشر. `sale_lines`/`sale_payments`/`sales`
-- من 3 (0053)، وجداول المشتريات والمصروفات والهالك من 5 (0064).
-- INSERT/UPDATE على poc_notes مش هنا بقصد: 0026 نقلتهم لمستوى الأعمدة عشان
-- العمود اللي بيكتبه السيرفر (written_while_inactive) ما يبقاش قابل للكتابة.
select is(
  (select array_agg((table_name || ':' || privilege_type)::text order by table_name, privilege_type)
   from information_schema.table_privileges
   where table_schema = 'public' and grantee = 'authenticated'),
  array[
    'backup_runs:SELECT',
    'cash_flow:SELECT',
    'cashier_permissions:SELECT',
    'client_errors:DELETE',
    'client_errors:SELECT',
    'customer_ledger:SELECT',
    'customers:SELECT',
    'devices:SELECT',
    'entity_revisions:SELECT',
    'expense_categories:SELECT',
    'expenses:SELECT',
    'op_log:SELECT',
    'opening_zero_acks:SELECT',
    'poc_notes:SELECT',
    'products:SELECT',
    'purchases:SELECT',
    'review_decisions:SELECT',
    'review_queue:SELECT',
    'sale_lines:SELECT',
    'sale_payments:SELECT',
    'sales:SELECT',
    'service_pings:SELECT',
    'settings:SELECT',
    'shop_members:SELECT',
    'stock_count_lines:SELECT',
    'stock_counts:SELECT',
    'supplier_ledger:SELECT',
    'supplier_payments:SELECT',
    'suppliers:SELECT',
    'waste_logs:SELECT'
  ]::text[],
  'authenticated: exactly these 29 table privileges (cash_flow view included), nothing else'
);

-- 6-11. جداول المرحلة 1: قراءة بس، ومفيش كتابة مباشرة (الكتابة من apply_operation).
select is(
  (select array_agg(privilege_type::text order by privilege_type)
   from information_schema.table_privileges
   where table_schema = 'public' and grantee = 'authenticated' and table_name = 'shop_members'),
  array['SELECT']::text[],
  'shop_members: authenticated has SELECT only'
);

select is(
  (select array_agg(privilege_type::text order by privilege_type)
   from information_schema.table_privileges
   where table_schema = 'public' and grantee = 'authenticated' and table_name = 'devices'),
  array['SELECT']::text[],
  'devices: authenticated has SELECT only'
);

select is(
  (select array_agg(privilege_type::text order by privilege_type)
   from information_schema.table_privileges
   where table_schema = 'public' and grantee = 'authenticated' and table_name = 'settings'),
  array['SELECT']::text[],
  'settings: authenticated has SELECT only'
);

select is(
  (select array_agg(privilege_type::text order by privilege_type)
   from information_schema.table_privileges
   where table_schema = 'public' and grantee = 'authenticated' and table_name = 'cashier_permissions'),
  array['SELECT']::text[],
  'cashier_permissions: authenticated has SELECT only'
);

select is(
  (select array_agg(privilege_type::text order by privilege_type)
   from information_schema.table_privileges
   where table_schema = 'public' and grantee = 'authenticated' and table_name = 'op_log'),
  array['SELECT']::text[],
  'op_log: authenticated has SELECT only'
);

select is(
  (select array_agg(privilege_type::text order by privilege_type)
   from information_schema.table_privileges
   where table_schema = 'public' and grantee = 'authenticated' and table_name = 'review_queue'),
  array['SELECT']::text[],
  'review_queue: authenticated has SELECT only'
);

-- 12-13. الاستثناءان الوحيدان من مرحلة 0 (poc_notes وclient_errors).
-- 0026: القراءة على كل الأعمدة، والكتابة على الأعمدة الخمسة اللي الكلاينت بيكتبها
-- بس — `written_while_inactive` مش في القايمة، فالعلامة ما تتزوّرش من الكلاينت.
select is(
  (select array_agg((privilege_type || ':' || column_name)::text
                    order by privilege_type, column_name)
   from information_schema.column_privileges
   where table_schema = 'public' and grantee = 'authenticated' and table_name = 'poc_notes'),
  array[
    'INSERT:body', 'INSERT:created_at', 'INSERT:created_by', 'INSERT:id', 'INSERT:shop_id',
    'SELECT:body', 'SELECT:created_at', 'SELECT:created_by', 'SELECT:id', 'SELECT:shop_id',
    'SELECT:written_while_inactive',
    'UPDATE:body', 'UPDATE:created_at', 'UPDATE:created_by', 'UPDATE:id', 'UPDATE:shop_id'
  ]::text[],
  'poc_notes: authenticated reads every column, writes only the five client columns'
);

-- 13. client_errors (7ب، 0090): الإدراج المباشر اتسحب — كل صف بيدخل من
-- `submit_client_errors` اللي بتشتق المحل والمستخدم من الجلسة. اللي فضل
-- للكلاينت: قراءة المالك وحذفه، والاتنين محكومين بسياسة على المحل.
select is(
  (select array_agg(privilege_type::text order by privilege_type)
   from information_schema.table_privileges
   where table_schema = 'public' and grantee = 'authenticated' and table_name = 'client_errors'),
  array['DELETE', 'SELECT']::text[],
  'client_errors: authenticated has SELECT and DELETE only (no INSERT)'
);

-- 14. الحذف الوحيد المسموح للكلاينت هو client_errors للمالك؛ الباقي لسه مقفول.
select ok(
  not exists (
    select 1 from information_schema.table_privileges
    where table_schema = 'public'
      and grantee in ('anon', 'authenticated')
      and privilege_type = 'DELETE'
      and table_name <> 'client_errors'
  ),
  'no DELETE grant outside client_errors'
);

-- 15. مفيش INSERT/UPDATE من الكلاينت بره poc_notes (0026).
select ok(
  not exists (
    select 1 from information_schema.table_privileges
    where table_schema = 'public'
      and grantee in ('anon', 'authenticated')
      and privilege_type in ('INSERT', 'UPDATE')
      and table_name <> 'poc_notes'
  ),
  'no client INSERT/UPDATE outside poc_notes'
);

-- 16. جداول التشغيل لسه مقفولة: الصلاحيات بتتفتح جدول جدول مع المرحلة.
--     (customers خرجت في 0030 مع المرحلة ٢، وجداول البيع في 0053 مع المرحلة ٣،
--      والموردين والمشتريات والدفتر والمصروفات والهالك والفئات في 0064 مع المرحلة ٥،
--      والجرد وإقرار الافتتاح في 0070 مع المرحلة ٦؛ الباقي لسه مقفول.)
select ok(
  not has_table_privilege('authenticated', 'public.applied_ops', 'select')
  and not has_table_privilege('authenticated', 'public.private_tokens', 'select')
  and not has_table_privilege('authenticated', 'public.shops', 'select')
  and not has_table_privilege('authenticated', 'public.keepalive', 'select'),
  'operational tables grant nothing to authenticated yet'
);

-- ---------- الرفض الفعلي عند الاستعلام ----------

-- 17-18. مفتاح anon ما يقراش لا poc_notes ولا بيانات التشغيل.
set local role anon;
select throws_ok(
  'select 1 from public.poc_notes limit 1'::text,
  '42501'::char(5),
  null::text,
  'anon cannot read poc_notes'::text
);
reset role;

set local role anon;
select throws_ok(
  'select 1 from public.sales limit 1'::text,
  '42501'::char(5),
  null::text,
  'anon cannot read sales'::text
);
reset role;

-- 19-20. نبض الاتصال: متاح للـanon وبيلمس صفه هو بس.
select ok(
  has_function_privilege('anon', 'public.keepalive_ping()', 'execute'),
  'anon can execute keepalive_ping()'
);

select is(
  (select count(*)::int from public.keepalive),
  1,
  'keepalive holds exactly one row'
);

-- ---------- السياسات: المصفوفة بالكامل، سياسة سياسة ----------

-- 21. 28 سياسة بالظبط، بنوع الأمر والدور. أي سياسة زيادة بتفشل هنا.

select is(
  (select array_agg((tablename || '.' || policyname || ':' || cmd || ':' || array_to_string(roles, ','))::text
                    order by tablename, policyname)
   from pg_policies
   where schemaname = 'public'),
  array[
    'backup_runs.backup_runs_select_owner:SELECT:authenticated',
    'cashier_permissions.cashier_permissions_select:SELECT:authenticated',
    'client_errors.client_errors_delete_owner:DELETE:authenticated',
    'client_errors.client_errors_select_owner:SELECT:authenticated',
    'customer_ledger.customer_ledger_select:SELECT:authenticated',
    'customers.customers_select:SELECT:authenticated',
    'devices.devices_select:SELECT:authenticated',
    'entity_revisions.entity_revisions_select:SELECT:authenticated',
    'expense_categories.expense_categories_select:SELECT:authenticated',
    'expenses.expenses_select:SELECT:authenticated',
    'op_log.op_log_select:SELECT:authenticated',
    'opening_zero_acks.opening_zero_acks_select:SELECT:authenticated',
    'poc_notes.poc_notes_read:SELECT:authenticated',
    'poc_notes.poc_notes_update:UPDATE:authenticated',
    'poc_notes.poc_notes_write:INSERT:authenticated',
    'products.products_select:SELECT:authenticated',
    'purchases.purchases_select:SELECT:authenticated',
    'review_decisions.review_decisions_select:SELECT:authenticated',
    'review_queue.review_queue_select:SELECT:authenticated',
    'sale_lines.sale_lines_select:SELECT:authenticated',
    'sale_payments.sale_payments_select:SELECT:authenticated',
    'sales.sales_select:SELECT:authenticated',
    'service_pings.service_pings_select_owner:SELECT:authenticated',
    'settings.settings_select:SELECT:authenticated',
    'shop_members.shop_members_select:SELECT:authenticated',
    'stock_count_lines.stock_count_lines_select:SELECT:authenticated',
    'stock_counts.stock_counts_select:SELECT:authenticated',
    'supplier_ledger.supplier_ledger_select:SELECT:authenticated',
    'supplier_payments.supplier_payments_select:SELECT:authenticated',
    'suppliers.suppliers_select:SELECT:authenticated',
    'waste_logs.waste_logs_select:SELECT:authenticated'
  ]::text[],
  'public holds exactly these 30 policies, nothing else'
);

-- 22-31. كل سياسة باسمها: موجودة، على الأمر الصح، وللدور الصح.
select is(
  (select (cmd || ':' || array_to_string(roles, ','))::text from pg_policies
   where schemaname = 'public' and tablename = 'cashier_permissions' and policyname = 'cashier_permissions_select'),
  'SELECT:authenticated',
  'cashier_permissions_select is SELECT to authenticated'
);

select is(
  (select (cmd || ':' || array_to_string(roles, ','))::text from pg_policies
   where schemaname = 'public' and tablename = 'client_errors' and policyname = 'client_errors_select_owner'),
  'SELECT:authenticated',
  'client_errors_select_owner is SELECT to authenticated'
);

select is(
  (select (cmd || ':' || array_to_string(roles, ','))::text from pg_policies
   where schemaname = 'public' and tablename = 'devices' and policyname = 'devices_select'),
  'SELECT:authenticated',
  'devices_select is SELECT to authenticated'
);

select is(
  (select (cmd || ':' || array_to_string(roles, ','))::text from pg_policies
   where schemaname = 'public' and tablename = 'op_log' and policyname = 'op_log_select'),
  'SELECT:authenticated',
  'op_log_select is SELECT to authenticated'
);

select is(
  (select (cmd || ':' || array_to_string(roles, ','))::text from pg_policies
   where schemaname = 'public' and tablename = 'poc_notes' and policyname = 'poc_notes_read'),
  'SELECT:authenticated',
  'poc_notes_read is SELECT to authenticated'
);

select is(
  (select (cmd || ':' || array_to_string(roles, ','))::text from pg_policies
   where schemaname = 'public' and tablename = 'poc_notes' and policyname = 'poc_notes_update'),
  'UPDATE:authenticated',
  'poc_notes_update is UPDATE to authenticated'
);

select is(
  (select (cmd || ':' || array_to_string(roles, ','))::text from pg_policies
   where schemaname = 'public' and tablename = 'poc_notes' and policyname = 'poc_notes_write'),
  'INSERT:authenticated',
  'poc_notes_write is INSERT to authenticated'
);

select is(
  (select (cmd || ':' || array_to_string(roles, ','))::text from pg_policies
   where schemaname = 'public' and tablename = 'review_queue' and policyname = 'review_queue_select'),
  'SELECT:authenticated',
  'review_queue_select is SELECT to authenticated'
);

select is(
  (select (cmd || ':' || array_to_string(roles, ','))::text from pg_policies
   where schemaname = 'public' and tablename = 'settings' and policyname = 'settings_select'),
  'SELECT:authenticated',
  'settings_select is SELECT to authenticated'
);

select is(
  (select (cmd || ':' || array_to_string(roles, ','))::text from pg_policies
   where schemaname = 'public' and tablename = 'shop_members' and policyname = 'shop_members_select'),
  'SELECT:authenticated',
  'shop_members_select is SELECT to authenticated'
);

-- ---------- الدوال: الـanon ما بينفّذش ولا واحدة من دوال الكتابة ----------

-- 32. apply_operation للـauthenticated بس.
select ok(
  not has_function_privilege('anon', 'public.apply_operation(jsonb)', 'execute'),
  'anon cannot execute apply_operation'
);

-- 33. وقرار المراجعة كمان.
select ok(
  not has_function_privilege('anon', 'public.decide_review(uuid, text, text)', 'execute'),
  'anon cannot execute decide_review'
);

-- 34. ودوال الهوك/التريجر: مش متاحة لأي دور عميل (بتتنادى من تريجر أو من دالة
--     security definer، مش من الكلاينت).
select ok(
  not exists (
    select 1
    from unnest(array[
      'public.shop_members_keep_last_owner()',
      'public.shops_seed_permissions()',
      'public.touch_updated_at()',
      'public.seed_cashier_permissions(uuid)',
      'public.log_rejected_op(uuid, uuid, uuid, text, text, text)',
      'public.execute_admin_operation(uuid, uuid, text, text, jsonb, uuid)'
    ]) as f(sig)
    where has_function_privilege('anon', f.sig, 'execute')
  ),
  'anon cannot execute the trigger/hook functions'
);

-- 35. والدالتين المساعدتين بتوع RLS (0015 سحبت منهم EXECUTE الافتراضي لـanon).
select ok(
  not has_function_privilege('anon', 'public.is_shop_owner(uuid)', 'execute')
  and not has_function_privilege('anon', 'public.is_active_member(uuid)', 'execute'),
  'anon cannot execute the RLS helper functions'
);

-- 36-37. والـauthenticated عنده الاتنين (التطبيق بيناديهم).
select ok(
  has_function_privilege('authenticated', 'public.apply_operation(jsonb)', 'execute'),
  'authenticated can execute apply_operation'
);

select ok(
  has_function_privilege('authenticated', 'public.decide_review(uuid, text, text)', 'execute'),
  'authenticated can execute decide_review'
);

-- ---------- بيانات الاختبار ----------
-- كلها جوّا نفس الـtransaction، وبترجع مع الـrollback في الآخر.

insert into public.shops (id, name) values
  ('a1111111-1111-4111-8111-111111111111', 'shop-a'),
  ('b2222222-2222-4222-8222-222222222222', 'shop-b');

insert into auth.users (id, email) values
  ('a0000000-0000-4000-8000-000000000001', 'owner-a@test.local'),
  ('a0000000-0000-4000-8000-000000000002', 'cashier-a@test.local'),
  ('a0000000-0000-4000-8000-000000000003', 'disabled-a@test.local'),
  ('a0000000-0000-4000-8000-000000000004', 'removed-a@test.local'),
  ('a0000000-0000-4000-8000-000000000006', 'removed-active-a@test.local'),
  ('b0000000-0000-4000-8000-000000000005', 'owner-b@test.local');

-- عضويات محل A: مالك، كاشير نشط، كاشير موقوف، وكاشير مشال.
insert into public.shop_members (id, user_id, shop_id, display_name, role, active, removed_at) values
  ('a2000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000001',
   'a1111111-1111-4111-8111-111111111111', 'مالك أ', 'owner', true, null),
  ('a2000000-0000-4000-8000-000000000002', 'a0000000-0000-4000-8000-000000000002',
   'a1111111-1111-4111-8111-111111111111', 'كاشير نشط', 'cashier', true, null),
  ('a2000000-0000-4000-8000-000000000003', 'a0000000-0000-4000-8000-000000000003',
   'a1111111-1111-4111-8111-111111111111', 'كاشير موقوف', 'cashier', false, null),
  ('a2000000-0000-4000-8000-000000000004', 'a0000000-0000-4000-8000-000000000004',
   'a1111111-1111-4111-8111-111111111111', 'كاشير مشال', 'cashier', false, now()),
  -- الحالة اللي الإزالة ممكن تسيبها: removed_at متسجل وactive لسه true.
  ('a2000000-0000-4000-8000-000000000006', 'a0000000-0000-4000-8000-000000000006',
   'a1111111-1111-4111-8111-111111111111', 'كاشير مشال لسه active', 'cashier', true, now());

-- وعضوية محل تاني، عشان نتأكد إن محل A ما بيتشافش من برّه.
insert into public.shop_members (id, user_id, shop_id, display_name, role, active, removed_at) values
  ('b2000000-0000-4000-8000-000000000005', 'b0000000-0000-4000-8000-000000000005',
   'b2222222-2222-4222-8222-222222222222', 'مالك ب', 'owner', true, null);

insert into public.devices (id, shop_id, code, name) values
  ('a3000000-0000-4000-8000-000000000001', 'a1111111-1111-4111-8111-111111111111', 'A1', 'جهاز 1');

insert into public.settings (id, shop_id, key, value) values
  ('a4000000-0000-4000-8000-000000000001', 'a1111111-1111-4111-8111-111111111111',
   'currency', '{"code":"EGP"}'::jsonb);

-- سجل عمليات: صف مشترك وصف للمالك. الاتنين مش لصالح الكاشير (قرار 23 ديسمبر،
-- 0028): الكاشير بيشوف عملياته هو بس، والمالك بيشوف الكل.
insert into public.op_log (id, shop_id, at, "by", kind, scope) values
  ('a5000000-0000-4000-8000-000000000001', 'a1111111-1111-4111-8111-111111111111',
   now(), 'a0000000-0000-4000-8000-000000000001', 'test', 'shared'),
  ('a5000000-0000-4000-8000-000000000002', 'a1111111-1111-4111-8111-111111111111',
   now(), 'a0000000-0000-4000-8000-000000000001', 'test', 'owner');

-- مراجعة: عملية للمالك وعملية للكاشير.
insert into public.review_queue (id, shop_id, op_id, kind, "by", performed_at, received_at, reason, status) values
  ('a6000000-0000-4000-8000-000000000001', 'a1111111-1111-4111-8111-111111111111',
   'a7000000-0000-4000-8000-000000000001', 'update_setting',
   'a0000000-0000-4000-8000-000000000001', now(), now(), 'server_error', 'pending'),
  ('a6000000-0000-4000-8000-000000000002', 'a1111111-1111-4111-8111-111111111111',
   'a7000000-0000-4000-8000-000000000002', 'update_setting',
   'a0000000-0000-4000-8000-000000000002', now(), now(), 'server_error', 'pending');

-- poc_notes.shop_id نص، فبنكتب معرّفات المحلات كـuuid نصي عشان العضوية
-- النشطة تتحقق منها (0018).
insert into public.poc_notes (id, shop_id, body)
values
  ('poc-test-a', 'a1111111-1111-4111-8111-111111111111', 'a'),
  ('poc-test-b', 'b2222222-2222-4222-8222-222222222222', 'b');

-- ---------- قراءة poc_notes: محلها بس ----------

-- 38. عضو بيشوف صفوف محله بس.
set local role authenticated;
set local request.jwt.claims =
  '{"sub":"a0000000-0000-4000-8000-000000000002","app_metadata":{"shop_id":"a1111111-1111-4111-8111-111111111111"}}';
select is(
  (select count(*)::int from public.poc_notes where id like 'poc-test-%'),
  1,
  'member sees only its own shop rows'
);

-- 39. والكتابة لمحل تاني بترفض من سياسة الإدراج.
select throws_ok(
  $$ insert into public.poc_notes (id, shop_id, body)
     values ('poc-test-c', 'b2222222-2222-4222-8222-222222222222', 'c') $$::text,
  '42501'::char(5),
  null::text,
  'insert with a foreign shop_id is rejected'::text
);
reset role;

-- ---------- قراءة 0013: العضوية بتحدد اللي بيتشاف ----------

-- 40. الكاشير النشط بيشوف صف عضويته هو بس (مش صف المالك ولا زمايله).
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-4000-8000-000000000002"}';
select is(
  (select array_agg(user_id::text) from public.shop_members),
  array['a0000000-0000-4000-8000-000000000002']::text[],
  'cashier sees only their own member row'
);

-- 41. وعضو محل تاني ما بيشوفش صفوف محل A خالص.
set local request.jwt.claims = '{"sub":"b0000000-0000-4000-8000-000000000005"}';
select is(
  (select count(*)::int from public.shop_members
   where shop_id = 'a1111111-1111-4111-8111-111111111111'),
  0,
  'member of another shop sees no member rows of shop A'
);

-- 42. ولا أجهزة ولا إعدادات محل A.
select is(
  (select format('%s/%s',
     (select count(*) from public.devices where shop_id = 'a1111111-1111-4111-8111-111111111111'),
     (select count(*) from public.settings where shop_id = 'a1111111-1111-4111-8111-111111111111'))),
  '0/0',
  'member of another shop sees no devices or settings of shop A'
);
reset role;

-- 43. العضو الموقوف (active = false) ما بيشوفش بيانات المحل.
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-4000-8000-000000000003"}';
select is(
  (select format('%s/%s/%s/%s/%s',
     (select count(*) from public.devices),
     (select count(*) from public.settings),
     (select count(*) from public.cashier_permissions),
     (select count(*) from public.op_log),
     (select count(*) from public.review_queue))),
  '0/0/0/0/0',
  'disabled member sees no shop data'
);
reset role;

-- 44. والعضو المشال كمان (removed_at متسجل وactive = false).
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-4000-8000-000000000004"}';
select is(
  (select format('%s/%s/%s/%s/%s',
     (select count(*) from public.devices),
     (select count(*) from public.settings),
     (select count(*) from public.cashier_permissions),
     (select count(*) from public.op_log),
     (select count(*) from public.review_queue))),
  '0/0/0/0/0',
  'removed member sees no shop data'
);
reset role;

-- 45. الضابط الموجب: الكاشير النشط بيشوف بيانات محله (من غير الصفوف المقيّدة
--     بالمالك، ومن غير سجل العمليات المشترك بعد 0028). من غيره الاختبارات
--     السالبة فوق هتعدّي لو RLS باظت خالص.
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-4000-8000-000000000002"}';
select is(
  (select format('%s/%s/%s/%s',
     (select count(*) from public.devices),
     (select count(*) from public.settings),
     (select count(*) from public.op_log),
     (select count(*) from public.review_queue))),
  '1/1/0/1',
  'active cashier sees own shop devices, settings, own op_log rows only and own review rows'
);

-- 46. والـ21 صلاحية الافتراضية اللي seed_cashier_permissions كتبها للمحل
--     (19 من المرحلة 1 + change_customer وrefund_customer_credit من 0076).
select is(
  (select count(*)::int from public.cashier_permissions),
  21,
  'active cashier sees the 21 seeded cashier permissions of the shop'
);
reset role;

-- 47-48. العضو اللي removed_at متسجل عليه وactive لسه true: 0015 خلّت
--        is_active_member تبص على removed_at، فما بقاش «عضو نشط».
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-4000-8000-000000000006"}';
select is(
  public.is_active_member('a1111111-1111-4111-8111-111111111111'::uuid),
  false,
  'is_active_member is false when removed_at is set, even if active is still true'
);

select is(
  (select format('%s/%s/%s/%s/%s',
     (select count(*) from public.devices),
     (select count(*) from public.settings),
     (select count(*) from public.cashier_permissions),
     (select count(*) from public.op_log),
     (select count(*) from public.review_queue))),
  '0/0/0/0/0',
  'member removed while still active sees no shop data'
);
reset role;

-- ---------- service_role: الصلاحيات اللي دالة manage-accounts محتاجاها ----------

-- 49. service_role (المفتاح الإداري اللي الدالة بتستخدمه) عنده على shop_members
--     اللي الدالة بتحتاجه: select/insert/update. من غير الـgrant ده (0025) كل
--     إجراءات شاشة الكاشيرين بترد 42501 و500.
--     ملاحظة: قاعدة الاختبار المحلية بتدي service_role كل الصلاحيات افتراضيًا،
--     والمشروع الحي بيديها Dxtm بس — فالتأكيد هنا على وجود الصلاحيات التلاتة،
--     مش على نفي الزيادة (دي بتتقاس على الحي بـhas_table_privilege).
select ok(
  has_table_privilege('service_role', 'public.shop_members', 'select')
  and has_table_privilege('service_role', 'public.shop_members', 'insert')
  and has_table_privilege('service_role', 'public.shop_members', 'update'),
  'service_role can select/insert/update shop_members (manage-accounts)'
);

-- 50. والإصلاح ما وسّعش صلاحيات الكلاينت: الكتابة على shop_members لسه
--     للدالة بس — مفيش insert/update/delete لـauthenticated (0013).
select ok(
  not has_table_privilege('authenticated', 'public.shop_members', 'insert')
  and not has_table_privilege('authenticated', 'public.shop_members', 'update')
  and not has_table_privilege('authenticated', 'public.shop_members', 'delete'),
  'client still cannot write shop_members directly'
);

-- ---------- المرحلة ٢ (0030): السياسات الأربعة، سياسة سياسة ----------

-- 51. الأصناف.
select is(
  (select (cmd || ':' || array_to_string(roles, ','))::text from pg_policies
   where schemaname = 'public' and tablename = 'products' and policyname = 'products_select'),
  'SELECT:authenticated',
  'products_select is SELECT to authenticated'
);

-- 52. العملاء.
select is(
  (select (cmd || ':' || array_to_string(roles, ','))::text from pg_policies
   where schemaname = 'public' and tablename = 'customers' and policyname = 'customers_select'),
  'SELECT:authenticated',
  'customers_select is SELECT to authenticated'
);

-- 53. دفتر العميل.
select is(
  (select (cmd || ':' || array_to_string(roles, ','))::text from pg_policies
   where schemaname = 'public' and tablename = 'customer_ledger' and policyname = 'customer_ledger_select'),
  'SELECT:authenticated',
  'customer_ledger_select is SELECT to authenticated'
);

-- 54. سجل المراجعات: للمالك بس.
select is(
  (select (cmd || ':' || array_to_string(roles, ','))::text from pg_policies
   where schemaname = 'public' and tablename = 'entity_revisions' and policyname = 'entity_revisions_select'),
  'SELECT:authenticated',
  'entity_revisions_select is SELECT to authenticated'
);

select * from finish();
rollback;

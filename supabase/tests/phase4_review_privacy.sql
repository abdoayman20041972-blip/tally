-- المرحلة 4 (بند 7 و9): حالة بطاقة المراجعة، والقرار، وخصوصية التاريخ.
--
-- بيقيس اللي في 0078: مصفوفة الرؤية (٤ صفوف × ٣ أدوار)، حالات البطاقة
-- (open → decided / stale / superseded)، already_decided، وإعادة تأسيس الأساس.
begin;
set search_path = public, extensions;
select plan(28);

-- الشيم ده للاختبار بس: `sale_base_snapshot` مقفولة على العميل (بترجع أرقام
-- فاتورة بأي معرّف من غير فحص محل)، فالتست بيقراها من دالة بتشتغل بصلاحية
-- المالك. الملف كله بيترجع (rollback) في الآخر.
create or replace function public.test_sale_base(p_sale uuid)
returns jsonb
language sql
security definer
set search_path = public, pg_temp
as $$
  select public.sale_base_snapshot(
    (select s.shop_id from public.sales s where s.id = p_sale), p_sale
  )
$$;
grant execute on function public.test_sale_base(uuid) to authenticated;

insert into public.shops (id, name) values
  ('a5a5a5a5-0000-4000-8000-000000000001', 'shop-p4b');

insert into auth.users (id, email) values
  ('e5e5e5e5-0000-4000-8000-000000000001', 'p4b-owner@test.local'),
  ('e5e5e5e5-0000-4000-8000-000000000002', 'p4b-cash1@test.local'),
  ('e5e5e5e5-0000-4000-8000-000000000003', 'p4b-cash2@test.local');

insert into public.shop_members (id, user_id, shop_id, display_name, role) values
  ('f5f5f5f5-0000-4000-8000-000000000001', 'e5e5e5e5-0000-4000-8000-000000000001',
   'a5a5a5a5-0000-4000-8000-000000000001', 'مالك', 'owner'),
  ('f5f5f5f5-0000-4000-8000-000000000002', 'e5e5e5e5-0000-4000-8000-000000000002',
   'a5a5a5a5-0000-4000-8000-000000000001', 'كاشير 1', 'cashier'),
  ('f5f5f5f5-0000-4000-8000-000000000003', 'e5e5e5e5-0000-4000-8000-000000000003',
   'a5a5a5a5-0000-4000-8000-000000000001', 'كاشير 2', 'cashier');

-- `full_edit_history` مفتاح على مستوى المحل مش على مستوى الكاشير (0011)، فحالة
-- «الكاشير الممنوح» بتتجرّب بقلب المفتاح للمحل كله بعد أول مجموعة قياسات.
update public.cashier_permissions set allowed = false
where shop_id = 'a5a5a5a5-0000-4000-8000-000000000001' and action = 'full_edit_history';

insert into public.products (id, shop_id, name, unit, price, sort) values
  ('b5b5b5b5-0000-4000-8000-000000000001', 'a5a5a5a5-0000-4000-8000-000000000001',
   'لحمة', 'kg', 10000, 1);

insert into public.customers (id, shop_id, name) values
  ('c5c5c5c5-0000-4000-8000-000000000001', 'a5a5a5a5-0000-4000-8000-000000000001', 'أحمد');

-- فاتورتين: واحدة للكاشير 1 وواحدة للكاشير 2.
insert into public.sales
  (id, shop_id, receipt_no, business_date, status, customer_id, owner_device_code,
   finalized_at, total, paid_cash, on_credit, rev, created_by)
values
  ('d5d5d5d5-0000-4000-8000-000000000001', 'a5a5a5a5-0000-4000-8000-000000000001', 'P4B-1',
   current_date, 'final', 'c5c5c5c5-0000-4000-8000-000000000001', 'A1', now(),
   10000, 0, 10000, 0, 'e5e5e5e5-0000-4000-8000-000000000002'),
  ('d5d5d5d5-0000-4000-8000-000000000002', 'a5a5a5a5-0000-4000-8000-000000000001', 'P4B-2',
   current_date, 'final', 'c5c5c5c5-0000-4000-8000-000000000001', 'B1', now(),
   10000, 0, 10000, 0, 'e5e5e5e5-0000-4000-8000-000000000003');

insert into public.sale_lines
  (id, shop_id, sale_id, product_id, name_snapshot, unit, qty, original_price_snapshot,
   price_snapshot, line_total)
values
  ('d5d5d5d5-0000-4000-8000-000000000011', 'a5a5a5a5-0000-4000-8000-000000000001',
   'd5d5d5d5-0000-4000-8000-000000000001', 'b5b5b5b5-0000-4000-8000-000000000001',
   'لحمة', 'kg', 1000, 10000, 10000, 10000),
  ('d5d5d5d5-0000-4000-8000-000000000012', 'a5a5a5a5-0000-4000-8000-000000000001',
   'd5d5d5d5-0000-4000-8000-000000000002', 'b5b5b5b5-0000-4000-8000-000000000001',
   'لحمة', 'kg', 1000, 10000, 10000, 10000);

insert into public.customer_ledger
  (id, shop_id, customer_id, amount, reason, ref_id, business_date, at, created_by)
values
  ('d5d5d5d5-0000-4000-8000-000000000031', 'a5a5a5a5-0000-4000-8000-000000000001',
   'c5c5c5c5-0000-4000-8000-000000000001', 10000, 'sale_credit',
   'd5d5d5d5-0000-4000-8000-000000000001', current_date, now(),
   'e5e5e5e5-0000-4000-8000-000000000002');

-- مراجعات: فاتورة لكل كاشير، وقيد دفتر، وإعداد.
select public.write_entity_revision(
  'a5a5a5a5-0000-4000-8000-000000000001', 'sale', 'd5d5d5d5-0000-4000-8000-000000000001',
  '{"total":10000}'::jsonb, '{"total":9000}'::jsonb, 'edit',
  'e5e5e5e5-0000-4000-8000-000000000002', 'a5000000-0000-4000-8000-000000000001'
);
select public.write_entity_revision(
  'a5a5a5a5-0000-4000-8000-000000000001', 'sale', 'd5d5d5d5-0000-4000-8000-000000000002',
  '{"total":10000}'::jsonb, '{"total":8000}'::jsonb, 'edit',
  'e5e5e5e5-0000-4000-8000-000000000003', 'a5000000-0000-4000-8000-000000000002'
);
select public.write_entity_revision(
  'a5a5a5a5-0000-4000-8000-000000000001', 'customer_ledger',
  'd5d5d5d5-0000-4000-8000-000000000031', '{"amount":10000}'::jsonb, '{"amount":9000}'::jsonb,
  'adjust', 'e5e5e5e5-0000-4000-8000-000000000001',
  'a5000000-0000-4000-8000-000000000003'
);
select public.write_entity_revision(
  'a5a5a5a5-0000-4000-8000-000000000001', 'setting',
  'd5d5d5d5-0000-4000-8000-000000000041', '{"minutes":1440}'::jsonb,
  '{"minutes":60}'::jsonb, 'update_setting',
  'e5e5e5e5-0000-4000-8000-000000000001', 'a5000000-0000-4000-8000-000000000004'
);

-- صف مراجعة لكل كاشير.
insert into public.review_queue
  (id, shop_id, op_id, kind, payload, "by", performed_at, received_at, reason, status)
values
  ('d5d5d5d5-0000-4000-8000-000000000051', 'a5a5a5a5-0000-4000-8000-000000000001',
   'a5000000-0000-4000-8000-000000000011', 'create_customer',
   '{"kind":"create_customer","name":"عميل مراجعة 1"}'::jsonb,
   'e5e5e5e5-0000-4000-8000-000000000002', now(), now(), 'server_error', 'pending'),
  ('d5d5d5d5-0000-4000-8000-000000000052', 'a5a5a5a5-0000-4000-8000-000000000001',
   'a5000000-0000-4000-8000-000000000012', 'create_customer',
   '{"kind":"create_customer","name":"عميل مراجعة 2"}'::jsonb,
   'e5e5e5e5-0000-4000-8000-000000000003', now(), now(), 'server_error', 'pending');

-- ---------- مصفوفة الرؤية: 4 صفوف × 3 أدوار ----------

-- الكاشير 1 (مش ممنوح).
set local role authenticated;
set local request.jwt.claims = '{"sub":"e5e5e5e5-0000-4000-8000-000000000002"}';
select is(
  (select count(*)::int from public.entity_revisions r
   where r.entity_type = 'sale' and r.entity_id = 'd5d5d5d5-0000-4000-8000-000000000001'),
  0,
  'الكاشير مش شايف مراجعات فاتورته (من غير full_edit_history)'
);
select is(
  (select count(*)::int from public.entity_revisions r where r.entity_type = 'customer_ledger'),
  0,
  'الكاشير مش شايف مراجعات الدفتر'
);
select is(
  (select count(*)::int from public.entity_revisions r where r.entity_type = 'setting'),
  0,
  'الكاشير مش شايف مراجعات الإعدادات'
);
select is(
  (select count(*)::int from public.review_queue q),
  1,
  'الكاشير شايف صف المراجعة بتاعه بس'
);

-- الكاشير 2 (المحل ممنوح full_edit_history).
reset role;
update public.cashier_permissions set allowed = true
where shop_id = 'a5a5a5a5-0000-4000-8000-000000000001' and action = 'full_edit_history';
set local role authenticated;
set local request.jwt.claims = '{"sub":"e5e5e5e5-0000-4000-8000-000000000003"}';
select is(
  (select count(*)::int from public.entity_revisions r
   where r.entity_type = 'sale' and r.entity_id = 'd5d5d5d5-0000-4000-8000-000000000002'),
  1,
  'الكاشير الممنوح شايف مراجعات فواتيره هو'
);
select is(
  (select count(*)::int from public.entity_revisions r
   where r.entity_type = 'sale' and r.entity_id = 'd5d5d5d5-0000-4000-8000-000000000001'),
  0,
  'الكاشير الممنوح مش شايف مراجعات فاتورة زميله'
);
select is(
  (select count(*)::int from public.entity_revisions r where r.entity_type = 'customer_ledger'),
  0,
  'الكاشير الممنوح مش شايف مراجعات الدفتر (مالهاش صاحب فاتورة)'
);
select is(
  (select count(*)::int from public.entity_revisions r where r.entity_type = 'setting'),
  0,
  'الكاشير الممنوح مش شايف مراجعات الإعدادات'
);
select is(
  (select count(*)::int from public.review_queue q),
  1,
  'الكاشير الممنوح شايف صفوفه هو في المراجعة'
);

-- المالك.
set local request.jwt.claims = '{"sub":"e5e5e5e5-0000-4000-8000-000000000001"}';
select is(
  (select count(*)::int from public.entity_revisions r where r.entity_type = 'sale'),
  2,
  'المالك شايف كل مراجعات الفواتير'
);
select is(
  (select count(*)::int from public.entity_revisions r where r.entity_type = 'customer_ledger'),
  1,
  'المالك شايف مراجعات الدفتر'
);
select is(
  (select count(*)::int from public.entity_revisions r where r.entity_type = 'setting'),
  1,
  'المالك شايف مراجعات الإعدادات'
);
select is(
  (select count(*)::int from public.review_queue q),
  2,
  'المالك شايف كل صفوف المراجعة'
);

-- ---------- حالة البطاقة والقرار ----------
-- المالك بيوافق على صف الكاشير 1 (create_customer بحمولة سليمة) — ل-18: التعليق
-- كان بيقول rename_device والاختبار على create_customer.
select is(
  (public.decide_review('a5000000-0000-4000-8000-000000000011', 'approve', null))->>'status',
  'decided',
  'الموافقة على بطاقة مفتوحة → decided'
);

reset role;
select is(
  (select q.state || '|' || q.status from public.review_queue q
   where q.op_id = 'a5000000-0000-4000-8000-000000000011'),
  'decided|approved',
  'البطاقة بقت decided/approved'
);

select is(
  (select q.decided_at is not null and q.decided_by is not null from public.review_queue q
   where q.op_id = 'a5000000-0000-4000-8000-000000000011'),
  true,
  'القرار مسجل بتاريخه ومين قرر'
);

-- قرار تاني على نفس البطاقة: نجاح فعلي مش تنفيذ تاني.
set local role authenticated;
set local request.jwt.claims = '{"sub":"e5e5e5e5-0000-4000-8000-000000000001"}';
select is(
  (public.decide_review('a5000000-0000-4000-8000-000000000011', 'reject', 'تغيير رأي'))->>'reason',
  'already_decided',
  'قرار تاني → already_decided'
);

reset role;
select is(
  (select count(*)::int from public.customers c
   where c.shop_id = 'a5a5a5a5-0000-4000-8000-000000000001'
     and c.name = 'عميل مراجعة 1'),
  1,
  'الموافقة نفّذت العملية مرة واحدة'
);

-- ---------- بطاقة أساسها اتغير ----------
-- بطاقة تعديل على الفاتورة الأولى بأساس قديم (rev 0)، والفاتورة اتغيرت بعده.
reset role;
update public.sales s set rev = 5, total = 7000, on_credit = 7000
where s.id = 'd5d5d5d5-0000-4000-8000-000000000001';

insert into public.review_queue
  (id, shop_id, op_id, kind, payload, before_snapshot, base_rev, "by", performed_at,
   received_at, reason, status)
values
  ('d5d5d5d5-0000-4000-8000-000000000053', 'a5a5a5a5-0000-4000-8000-000000000001',
   'a5000000-0000-4000-8000-000000000013', 'edit_sale',
   jsonb_build_object(
     'kind', 'edit_sale',
     'op_id', 'a5000000-0000-4000-8000-000000000013',
     'sale_id', 'd5d5d5d5-0000-4000-8000-000000000001',
     'device_code', 'A1',
     'base_rev', 0,
     'base_snapshot', jsonb_build_object(
       'rev', 0, 'total', 10000, 'paid_cash', 0, 'on_credit', 10000,
       'customer_id', 'c5c5c5c5-0000-4000-8000-000000000001',
       'lines_digest', 'قديم'),
     'lines', jsonb_build_array(jsonb_build_object(
       'line_id', 'd5d5d5d5-0000-4000-8000-000000000011',
       'product_id', 'b5b5b5b5-0000-4000-8000-000000000001',
       'qty', 900, 'unit', 'kg', 'price', 10000, 'original_price', 10000,
       'removed', false)),
     'total', 9000, 'paid_cash', 0, 'on_credit', 9000,
     'customer_id', 'c5c5c5c5-0000-4000-8000-000000000001',
     'settle', 'credit'
   ),
   '{"total":10000}'::jsonb, 0, 'e5e5e5e5-0000-4000-8000-000000000002', now(), now(),
   'late_arrival', 'pending');

set local role authenticated;
set local request.jwt.claims = '{"sub":"e5e5e5e5-0000-4000-8000-000000000001"}';
select is(
  (public.decide_review('a5000000-0000-4000-8000-000000000013', 'approve', null))->>'status',
  'stale',
  'الأساس اتغير → القرار بيرجع stale'
);

reset role;
select is(
  (select q.state from public.review_queue q
   where q.op_id = 'a5000000-0000-4000-8000-000000000013'),
  'stale',
  'البطاقة بقت stale'
);

-- إعادة تأسيس الأساس: بطاقة جديدة على أساس مقروء من جديد، والقديمة superseded.
set local role authenticated;
set local request.jwt.claims = '{"sub":"e5e5e5e5-0000-4000-8000-000000000001"}';
select is(
  (public.reset_review_base('a5000000-0000-4000-8000-000000000013'))->>'status',
  'reset',
  'إعادة تأسيس الأساس → reset'
);

reset role;
select is(
  (select q.state from public.review_queue q
   where q.op_id = 'a5000000-0000-4000-8000-000000000013'),
  'superseded',
  'البطاقة القديمة بقت superseded'
);

select is(
  (select count(*)::int from public.review_queue q
   where q.supersedes_op_id = 'a5000000-0000-4000-8000-000000000013' and q.state = 'open'),
  1,
  'اتولدت بطاقة جديدة مفتوحة على أساس جديد'
);

select is(
  (select (q.payload->'base_snapshot'->>'rev')::int from public.review_queue q
   where q.supersedes_op_id = 'a5000000-0000-4000-8000-000000000013'),
  5,
  'الأساس الجديد مقروء من الحالة الحالية (rev 5)'
);

-- ---------- رفض بدون ملاحظة ----------
select is(
  (public.decide_review(
     (select q.op_id from public.review_queue q
      where q.supersedes_op_id = 'a5000000-0000-4000-8000-000000000013'), 'reject', null
   ))->>'decision',
  'reject',
  'الرفض بدون ملاحظة مسموح'
);

-- ---------- سجل العمليات ----------
select is(
  (select count(*)::int from public.op_log l
   where l.kind = 'review_decision'
     and l.shop_id = 'a5a5a5a5-0000-4000-8000-000000000001'),
  2,
  'كل قرار اتسجل في سجل العمليات'
);

select is(
  (select count(*)::int from public.op_log l where l.kind = 'review_reset_base'),
  1,
  'إعادة التأسيس اتسجلت في سجل العمليات'
);

-- البطاقة المستبدَلة بتتقفل مع قرار البديلة، فقرار جديد عليها بيرجع
-- `already_decided` مش `superseded` (مراجعة ميوز، جولة 2 عالي-2).
select is(
  (select public.decide_review('a5000000-0000-4000-8000-000000000013', 'approve', null))->>'status',
  'decided',
  'قرار على بطاقة superseded بيرجع محسومة مش مرفوضة'
);

select * from finish();
rollback;

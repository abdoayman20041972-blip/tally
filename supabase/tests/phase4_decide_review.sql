-- المرحلة 4 (بند 7): قرار المراجعة — اعتماد بطاقة متأخرة ورفض بطاقة ميتة.
--
-- معزول بمحله وفاتورته ومستخدميه، عشان مايتأثرش بتسلسل `phase4_review_privacy`
-- اللي بيتبني فيه البطاقات من عمليات حقيقية.
begin;
set search_path = public, extensions;
select plan(9);

create or replace function public.test_decide_base(p_sale uuid)
returns jsonb
language sql
security definer
set search_path = public, pg_temp
as $$
  select public.sale_base_snapshot(
    (select s.shop_id from public.sales s where s.id = p_sale), p_sale
  )
$$;

grant execute on function public.test_decide_base(uuid) to authenticated;

insert into public.shops (id, name) values
  ('a6a6a6a6-0000-4000-8000-000000000001', 'shop-p4-decide');

insert into auth.users (id, email) values
  ('e6e6e6e6-0000-4000-8000-000000000001', 'p4d-owner@test.local'),
  ('e6e6e6e6-0000-4000-8000-000000000002', 'p4d-cash@test.local');

insert into public.shop_members (id, user_id, shop_id, display_name, role) values
  ('f6f6f6f6-0000-4000-8000-000000000001', 'e6e6e6e6-0000-4000-8000-000000000001',
   'a6a6a6a6-0000-4000-8000-000000000001', 'مالك', 'owner'),
  ('f6f6f6f6-0000-4000-8000-000000000002', 'e6e6e6e6-0000-4000-8000-000000000002',
   'a6a6a6a6-0000-4000-8000-000000000001', 'كاشير', 'cashier');

insert into public.products (id, shop_id, name, unit, price, sort) values
  ('b6b6b6b6-0000-4000-8000-000000000001', 'a6a6a6a6-0000-4000-8000-000000000001',
   'لحمة', 'kg', 10000, 1);

-- فاتورة قديمة (من ساعتين) بمهلة ساعة: تعديل الكاشير عليها «متأخر».
insert into public.sales
  (id, shop_id, receipt_no, business_date, status, customer_id, owner_device_code,
   finalized_at, total, paid_cash, on_credit, rev, created_by)
values
  ('d6d6d6d6-0000-4000-8000-000000000001', 'a6a6a6a6-0000-4000-8000-000000000001', 'D-1',
   current_date, 'final', null, 'D1', now() - interval '2 hours',
   10000, 10000, 0, 0, 'e6e6e6e6-0000-4000-8000-000000000002');

insert into public.sale_lines
  (id, shop_id, sale_id, product_id, name_snapshot, unit, qty, original_price_snapshot,
   price_snapshot, line_total)
values
  ('d6d6d6d6-0000-4000-8000-000000000011', 'a6a6a6a6-0000-4000-8000-000000000001',
   'd6d6d6d6-0000-4000-8000-000000000001', 'b6b6b6b6-0000-4000-8000-000000000001',
   'لحمة', 'kg', 1000, 10000, 10000, 10000);

insert into public.settings (id, shop_id, key, value, created_by) values
  ('f6f6f6f6-0000-4000-8000-0000000000f1', 'a6a6a6a6-0000-4000-8000-000000000001',
   'cashier_undo_minutes', jsonb_build_object('minutes', 60),
   'e6e6e6e6-0000-4000-8000-000000000001');

update public.cashier_permissions set allowed = true
where shop_id = 'a6a6a6a6-0000-4000-8000-000000000001';

-- بطاقة متأخرة (late_arrival) مفتوحة، وعملية صاحبها في applied_ops = review.
insert into public.applied_ops (id, status, at) values
  ('a6a6a6a6-0000-4000-8000-0000000000a1', 'review', now());

insert into public.review_queue
  (id, shop_id, op_id, kind, payload, before_snapshot, base_rev, "by", performed_at,
   received_at, reason, status, state)
values (
  gen_random_uuid(), 'a6a6a6a6-0000-4000-8000-000000000001',
  'a6a6a6a6-0000-4000-8000-0000000000a1', 'edit_sale',
  jsonb_build_object(
    'kind', 'edit_sale',
    'op_id', 'a6a6a6a6-0000-4000-8000-0000000000a1',
    'performed_at', now() - interval '5 minutes',
    'sale_id', 'd6d6d6d6-0000-4000-8000-000000000001',
    'device_code', 'D1',
    'base_snapshot', public.test_decide_base('d6d6d6d6-0000-4000-8000-000000000001'),
    'lines', jsonb_build_array(jsonb_build_object(
      'line_id', 'd6d6d6d6-0000-4000-8000-000000000011',
      'product_id', 'b6b6b6b6-0000-4000-8000-000000000001',
      'qty', 500, 'unit', 'kg', 'price', 10000, 'original_price', 10000,
      'removed', false)),
    'total', 5000, 'paid_cash', 5000, 'on_credit', 0,
    'customer_id', null, 'settle', 'credit'
  ),
  public.sale_current_state('a6a6a6a6-0000-4000-8000-000000000001',
                            'd6d6d6d6-0000-4000-8000-000000000001'),
  0, 'e6e6e6e6-0000-4000-8000-000000000002', now() - interval '5 minutes', now(),
  'late_arrival', 'pending', 'open'
);

-- (1) اعتماد بطاقة late_arrival بيفتح المهلة بقرار المالك.
set local role authenticated;
set local request.jwt.claims = '{"sub":"e6e6e6e6-0000-4000-8000-000000000001"}';
select is(
  (public.decide_review('a6a6a6a6-0000-4000-8000-0000000000a1', 'approve', 'متأخر مقبول'))->>'decision',
  'approve',
  'اعتماد بطاقة التأخر بيمشي بقرار المالك'
);

reset role;
select is(
  (select s.total from public.sales s
   where s.id = 'd6d6d6d6-0000-4000-8000-000000000001'),
  5000,
  'الاعتماد نفّذ التعديل فعلًا'
);

-- (2) البطاقة الميتة (stale) بتترفض.
insert into public.applied_ops (id, status, at) values
  ('a6a6a6a6-0000-4000-8000-0000000000a2', 'review', now());
insert into public.review_queue
  (id, shop_id, op_id, kind, payload, before_snapshot, base_rev, "by", performed_at,
   received_at, reason, status, state)
values (
  gen_random_uuid(), 'a6a6a6a6-0000-4000-8000-000000000001',
  'a6a6a6a6-0000-4000-8000-0000000000a2', 'edit_sale',
  jsonb_build_object('kind', 'edit_sale', 'sale_id', 'd6d6d6d6-0000-4000-8000-000000000001'),
  null, 0, 'e6e6e6e6-0000-4000-8000-000000000002', now(), now(),
  'stale_base', 'pending', 'stale'
);

set local role authenticated;
set local request.jwt.claims = '{"sub":"e6e6e6e6-0000-4000-8000-000000000001"}';
select is(
  (public.decide_review('a6a6a6a6-0000-4000-8000-0000000000a2', 'reject', 'قديمة'))->>'status',
  'decided',
  'رفض بطاقة ميتة بيمشي بدل ما يفضل معلق'
);

reset role;

-- (3) البطاقة المحسومة ما بتتنفذش تاني (م-20).
set local role authenticated;
set local request.jwt.claims = '{"sub":"e6e6e6e6-0000-4000-8000-000000000001"}';
select is(
  (public.decide_review('a6a6a6a6-0000-4000-8000-0000000000a1', 'reject', 'تاني'))->>'reason',
  'already_decided',
  'قرار تاني على بطاقة محسومة → already_decided'
);

reset role;

-- (4) و(5) و(6) إعادة تأسيس الأساس وسلسلة الاستبدال (م-20).
insert into public.applied_ops (id, status, at) values
  ('a6a6a6a6-0000-4000-8000-0000000000a3', 'review', now());

insert into public.review_queue
  (id, shop_id, op_id, kind, payload, before_snapshot, base_rev, "by", performed_at,
   received_at, reason, status, state)
values (
  gen_random_uuid(), 'a6a6a6a6-0000-4000-8000-000000000001',
  'a6a6a6a6-0000-4000-8000-0000000000a3', 'edit_sale',
  jsonb_build_object(
    'kind', 'edit_sale',
    'op_id', 'a6a6a6a6-0000-4000-8000-0000000000a3',
    'performed_at', now(),
    'sale_id', 'd6d6d6d6-0000-4000-8000-000000000001',
    'device_code', 'D1',
    'base_snapshot', public.test_decide_base('d6d6d6d6-0000-4000-8000-000000000001'),
    'lines', jsonb_build_array(jsonb_build_object(
      'line_id', 'd6d6d6d6-0000-4000-8000-000000000011',
      'product_id', 'b6b6b6b6-0000-4000-8000-000000000001',
      'qty', 400, 'unit', 'kg', 'price', 10000, 'original_price', 10000,
      'removed', false)),
    'total', 4000, 'paid_cash', 4000, 'on_credit', 0,
    'customer_id', null, 'settle', 'credit'
  ),
  null, 0, 'e6e6e6e6-0000-4000-8000-000000000002', now(), now(),
  'stale_base', 'pending', 'stale'
);

set local role authenticated;
set local request.jwt.claims = '{"sub":"e6e6e6e6-0000-4000-8000-000000000001"}';
select is(
  (public.reset_review_base('a6a6a6a6-0000-4000-8000-0000000000a3'))->>'status',
  'reset',
  'إعادة تأسيس الأساس بتولّد محاولة جديدة'
);

reset role;
select is(
  (select count(*)::int from public.review_queue q
    where q.supersedes_op_id = 'a6a6a6a6-0000-4000-8000-0000000000a3'
      and q.state = 'open'),
  1,
  'البطاقة البديلة مفتوحة ومربوطة بالقديمة'
);
select is(
  (select q.state from public.review_queue q
    where q.op_id = 'a6a6a6a6-0000-4000-8000-0000000000a3'),
  'superseded',
  'البطاقة القديمة بقت superseded'
);

set local role authenticated;
set local request.jwt.claims = '{"sub":"e6e6e6e6-0000-4000-8000-000000000001"}';
select is(
  (public.decide_review(
     (select q.op_id from public.review_queue q
       where q.supersedes_op_id = 'a6a6a6a6-0000-4000-8000-0000000000a3'),
     'reject', 'مرفوضة'))->>'decision',
  'reject',
  'قرار البديلة بيمشي على البطاقة الجديدة'
);

reset role;
select is(
  (select a.status from public.applied_ops a
    where a.id = 'a6a6a6a6-0000-4000-8000-0000000000a3'),
  'rejected',
  'رفض البديلة بيقفل عملية الأصل في السلسلة'
);

select * from finish();
rollback;

-- المرحلة 2 (بند 4): مسار المراجعة للأنواع الجديدة.
--
-- التعارض (سعر أو حد دين) بيروح `review` قبل أي كتابة، والرد بيرجّع القيمة
-- الحالية عشان المصالحة على الجهاز. الموافقة بتعدّي على نفس التحقق، وبتنفّذ
-- بنفس أثر العملية المطبقة مباشرة (entity_revisions + op_log).
begin;
set search_path = public, extensions;
select plan(20);

insert into public.shops (id, name) values
  ('5b5b5b5b-5b5b-4b5b-8b5b-5b5b5b5b5b5b', 'shop-p2-review');

insert into auth.users (id, email) values
  ('dddddddd-0000-4000-8000-000000000021', 'p2r-owner@test.local'),
  ('dddddddd-0000-4000-8000-000000000022', 'p2r-cashier@test.local');

insert into public.shop_members (id, user_id, shop_id, display_name, role) values
  ('eeeeeeee-0000-4000-8000-000000000021', 'dddddddd-0000-4000-8000-000000000021',
   '5b5b5b5b-5b5b-4b5b-8b5b-5b5b5b5b5b5b', 'مالك', 'owner'),
  ('eeeeeeee-0000-4000-8000-000000000022', 'dddddddd-0000-4000-8000-000000000022',
   '5b5b5b5b-5b5b-4b5b-8b5b-5b5b5b5b5b5b', 'كاشير', 'cashier');

insert into public.products (id, shop_id, name, unit, price, sort) values
  ('6a6a6a6a-0000-4000-8000-000000000001', '5b5b5b5b-5b5b-4b5b-8b5b-5b5b5b5b5b5b',
   'لحمة', 'kg', 10000, 1),
  ('6a6a6a6a-0000-4000-8000-000000000002', '5b5b5b5b-5b5b-4b5b-8b5b-5b5b5b5b5b5b',
   'فرخة', 'kg', 9000, 2);

insert into public.customers (id, shop_id, name) values
  ('9a9a9a9a-0000-4000-8000-000000000001', '5b5b5b5b-5b5b-4b5b-8b5b-5b5b5b5b5b5b', 'أحمد');

-- ---------- تعارض الأسعار ----------

-- 1. الكاشير بيغيّر سعر على أساس قديم (شاف 11000 والحقيقة 10000) → review.
set local role authenticated;
set local request.jwt.claims = '{"sub":"dddddddd-0000-4000-8000-000000000022"}';
with r as (
  select public.apply_operation('{"kind":"set_prices","op_id":"b1000000-0000-4000-8000-000000000001","items":[{"product_id":"6a6a6a6a-0000-4000-8000-000000000001","price":12000,"base_price":11000}]}'::jsonb) as res
)
select is(
  (select (res->>'status') || '|' || (res->>'reason') || '|' || (res->'current'->'items'->0->>'price') from r),
  'review|price_conflict|10000',
  'سعر على أساس قديم → review بـprice_conflict وcurrent فيه السعر الحالي'
);

-- 2. مفيش سعر اتكتب من العملية اللي راحت مراجعة.
reset role;
select is(
  (select p.price from public.products p where p.id = '6a6a6a6a-0000-4000-8000-000000000001'),
  10000,
  'السعر ما اتغيرش والعملية مستنية قرار'
);

-- 4. صف المراجعة فيه الحالة الحالية للمقارنة في بطاقة المراجعة.
select is(
  (select q.reason || '|' || (q.before_snapshot->'items'->0->>'price')
   from public.review_queue q where q.op_id = 'b1000000-0000-4000-8000-000000000001'),
  'price_conflict|10000',
  'before_snapshot فيه السعر الحالي'
);

-- 5. صف `applied_ops` اتحول review.
select is(
  (select a.status from public.applied_ops a where a.id = 'b1000000-0000-4000-8000-000000000001'),
  'review',
  'applied_ops = review'
);

-- 6. المالك يوافق → decided.
set local role authenticated;
set local request.jwt.claims = '{"sub":"dddddddd-0000-4000-8000-000000000021"}';
select is(
  (public.decide_review('b1000000-0000-4000-8000-000000000001', 'approve', 'تمام'))->>'status',
  'decided',
  'الموافقة بتعدّي'
);

-- 7. السعر اتطبق بعد الموافقة.
reset role;
select is(
  (select p.price from public.products p where p.id = '6a6a6a6a-0000-4000-8000-000000000001'),
  12000,
  'السعر اتطبق بعد الموافقة'
);

-- 8. والصف اتقفل approved.
select is(
  (select q.status from public.review_queue q where q.op_id = 'b1000000-0000-4000-8000-000000000001'),
  'approved',
  'صف المراجعة approved'
);

-- 9. والتنفيذ ساب نفس الأثر: مراجعة كيان + صف سجل العملية.
select is(
  (select count(*)::text from public.entity_revisions r
   where r.op_id = 'b1000000-0000-4000-8000-000000000001'
     and r.before_json->>'price' = '10000' and r.after_json->>'price' = '12000'),
  '1',
  'الموافقة كتبت entity_revisions بنفس op_id'
);

select is(
  (select l.kind || '|' || l.scope from public.op_log l
   where l.id = 'b1000000-0000-4000-8000-000000000001'),
  'set_prices|shared',
  'الموافقة كتبت صف سجل العملية بنفس النطاق'
);

-- 10. قرار تاني على نفس العملية → already_decided.
set local role authenticated;
set local request.jwt.claims = '{"sub":"dddddddd-0000-4000-8000-000000000021"}';
select is(
  (public.decide_review('b1000000-0000-4000-8000-000000000001', 'approve', 'تاني'))->>'reason',
  'already_decided',
  'قرار تاني على نفس العملية مرفوض'
);

-- ---------- تعارض حد الدين ----------

-- 11. حد الدين على أساس قديم (null) والحقيقة 5000 → review.
select is(
  (public.apply_operation('{"kind":"set_credit_limit","op_id":"b1000000-0000-4000-8000-000000000002","customer_id":"9a9a9a9a-0000-4000-8000-000000000001","credit_limit":3000,"base_credit_limit":5000}'::jsonb))->>'reason',
  'credit_limit_conflict',
  'حد دين على أساس قديم → review بـcredit_limit_conflict'
);

-- 12. الحد ما اتغيرش.
reset role;
select is(
  (select coalesce(c.credit_limit::text, 'NULL') from public.customers c
   where c.id = '9a9a9a9a-0000-4000-8000-000000000001'),
  'NULL',
  'حد الدين ما اتغيرش'
);

-- 13. المالك يرفض بملاحظة → rejected، والحالة في applied_ops.
set local role authenticated;
set local request.jwt.claims = '{"sub":"dddddddd-0000-4000-8000-000000000021"}';
select is(
  (public.decide_review('b1000000-0000-4000-8000-000000000002', 'reject', 'الحد ده مش صح') )->>'decision',
  'reject',
  'الرفض بينفّذ'
);

reset role;
select is(
  (select q.status || '|' || a.status
   from public.review_queue q join public.applied_ops a on a.id = q.op_id
   where q.op_id = 'b1000000-0000-4000-8000-000000000002'),
  'rejected|rejected',
  'الرفض بيقفل الصف والحالة'
);

-- ---------- الموافقة بتعدّي على نفس التحقق ----------

-- 14. صف مراجعة بحمولة مش سليمة (سعر صفر) جاهز للمالك.
insert into public.review_queue
  (id, shop_id, op_id, kind, payload, "by", performed_at, received_at, reason, status)
values
  ('c1000000-0000-4000-8000-000000000001', '5b5b5b5b-5b5b-4b5b-8b5b-5b5b5b5b5b5b',
   'b1000000-0000-4000-8000-000000000003', 'set_prices',
   '{"kind":"set_prices","op_id":"b1000000-0000-4000-8000-000000000003","items":[{"product_id":"6a6a6a6a-0000-4000-8000-000000000002","price":0,"base_price":9000}]}'::jsonb,
   'dddddddd-0000-4000-8000-000000000022', now(), now(), 'price_conflict', 'pending');
insert into public.applied_ops (id, status, at)
values ('b1000000-0000-4000-8000-000000000003', 'review', now());

set local role authenticated;
set local request.jwt.claims = '{"sub":"dddddddd-0000-4000-8000-000000000021"}';
select is(
  (public.decide_review('b1000000-0000-4000-8000-000000000003', 'approve', null))->>'reason',
  'bad_price',
  'الموافقة على حمولة غلط بترفض بنفس كود التحقق'
);

-- 15. الصف اتقفل مرفوض بدل ما يفضل pending.
reset role;
select is(
  (select q.status from public.review_queue q where q.op_id = 'b1000000-0000-4000-8000-000000000003'),
  'rejected',
  'الصف المش سليم بيتقفل rejected'
);

-- 16. ومفيش سعر اتكتب.
select is(
  (select p.price from public.products p where p.id = '6a6a6a6a-0000-4000-8000-000000000002'),
  9000,
  'مفيش تنفيذ للحمولة المش سليمة'
);

-- ---------- دفعة من غير تغيير ----------

-- 17. نفس السعر لكل الأصناف → applied بـ0 تغيير (مش خطأ).
set local role authenticated;
set local request.jwt.claims = '{"sub":"dddddddd-0000-4000-8000-000000000022"}';
with r as (
  select public.apply_operation('{"kind":"set_prices","op_id":"b1000000-0000-4000-8000-000000000004","items":[{"product_id":"6a6a6a6a-0000-4000-8000-000000000001","price":12000,"base_price":12000},{"product_id":"6a6a6a6a-0000-4000-8000-000000000002","price":9000,"base_price":9000}]}'::jsonb) as res
)
select is(
  (select (res->>'status') || '|' || (res->>'rows') from r),
  'applied|0',
  'دفعة من غير تغيير → applied بـ0 صف'
);

-- 18. وبرضه ليها صف سجل واحد بتفاصيلها.
reset role;
select is(
  (select l.kind || '|' || (l.flags->>'changed') || '|' || (l.flags->>'count')
   from public.op_log l where l.id = 'b1000000-0000-4000-8000-000000000004'),
  'set_prices|0|2',
  'الدفعة من غير تغيير بتتسجل بصف واحد'
);

-- 19. ومفيش صفوف مراجعة كيان.
select is(
  (select count(*)::text from public.entity_revisions r
   where r.op_id = 'b1000000-0000-4000-8000-000000000004'),
  '0',
  'مفيش مراجعة كيان من غير تغيير'
);

select * from finish();
rollback;

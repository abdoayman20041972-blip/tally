-- المرحلة 6 (بند 2): الجرد والإقرار — العقد والصلاحيات والحدود والبصمة.
--
-- بيقيس اللي في 0070: نوعي `record_stock_count` و`set_opening_zero_ack`،
-- مالك/كاشير/محل تاني، التكرار بنفس البصمة والتعارض ببصمة مختلفة، حدود الحمولة،
-- الصنف من محل تاني، ضوابط الإقرار، وخريطة `cash_flow` لإلغاء المصروف.
begin;
set search_path = public, extensions;
select plan(19);

-- محل حديث (اختبارات الشهر الحالي) ومحل بتاريخ قديم (اختبارات الإقرار).
-- `shop-p6` بيتعمل قبل شهرين: الجرد بيتسجل للشهر اللي فات، فالشهر المستهدف
-- لازم يبقى جوه مدى المحل. الأرقام نسبية للنهاردة عشان الاختبار ما يبقاش قنبلة
-- زمنية أول كل شهر ولا بعد سنتين (مراجعة موحّدة، حرجة-3).
insert into public.shops (id, name) values
  ('aaaa1111-1111-4111-8111-111111111111', 'shop-p6'),
  ('bbbb2222-2222-4222-8222-222222222222', 'shop-p6-old');
update public.shops set created_at = (now() at time zone 'Africa/Cairo') - interval '2 months'
 where id = 'aaaa1111-1111-4111-8111-111111111111';
update public.shops set created_at = '2025-01-01T00:00:00Z'
 where id = 'bbbb2222-2222-4222-8222-222222222222';

insert into auth.users (id, email) values
  ('c6c6c6c6-0000-4000-8000-000000000001', 'p6-owner@test.local'),
  ('c6c6c6c6-0000-4000-8000-000000000002', 'p6-cashier@test.local'),
  ('c6c6c6c6-0000-4000-8000-000000000003', 'p6-other@test.local');

insert into public.shop_members (id, user_id, shop_id, display_name, role) values
  ('d6d6d6d6-0000-4000-8000-000000000001', 'c6c6c6c6-0000-4000-8000-000000000001',
   'aaaa1111-1111-4111-8111-111111111111', 'مالك', 'owner'),
  ('d6d6d6d6-0000-4000-8000-000000000002', 'c6c6c6c6-0000-4000-8000-000000000002',
   'aaaa1111-1111-4111-8111-111111111111', 'كاشير', 'cashier'),
  ('d6d6d6d6-0000-4000-8000-000000000003', 'c6c6c6c6-0000-4000-8000-000000000003',
   'bbbb2222-2222-4222-8222-222222222222', 'مالك تاني', 'owner');

insert into public.products (id, shop_id, name, unit, price, sort) values
  ('e6e6e6e6-0000-4000-8000-000000000001', 'aaaa1111-1111-4111-8111-111111111111',
   'فرخة', 'kg', 9000, 1),
  ('e6e6e6e6-0000-4000-8000-000000000002', 'bbbb2222-2222-4222-8222-222222222222',
   'لحمة', 'kg', 12000, 1);

-- حمولة الجرد: الشهر اللي فات (بتوقيت القاهرة) وعدّ يوم 15 فيه — تاريخ ماضي
-- دايمًا وجوه آخر 24 شهر، فمفيش انفجار أول الشهر.
-- جدول عادي (مش temp) عشان الدور `authenticated` يقراه جوه الاختبار.
create table public.p6_inputs as
select to_char((now() at time zone 'Africa/Cairo') - interval '1 month', 'YYYY-MM') as m,
       to_char((now() at time zone 'Africa/Cairo') - interval '1 month', 'YYYY-MM')
         || '-15T12:00:00.000Z' as c,
       'e6e6e6e6-0000-4000-8000-000000000001'::text as product,
       -- شهر أقدم باثنين (للإقرار: جرد لـM-2 وإقرار لـM-1).
       to_char((now() at time zone 'Africa/Cairo') - interval '2 months', 'YYYY-MM') as m2,
       to_char((now() at time zone 'Africa/Cairo') - interval '2 months', 'YYYY-MM')
         || '-15T12:00:00.000Z' as c2;

grant select on public.p6_inputs to authenticated;

create function public.p6_digest(p_month text, p_counted text, p_heads text, p_grams text,
                                 p_value text, p_tail text)
returns text language sql immutable as $$
  select encode(sha256(convert_to(
    p_month || '|' || p_counted || '|' || p_heads || '|' || p_grams || '|' || p_value
    || '|' || p_tail, 'UTF8')), 'hex');
$$;

-- ---------- الجرد ----------

-- 1. المالك يسجل جرد الشهر → applied.
set local role authenticated;
set local request.jwt.claims = '{"sub":"c6c6c6c6-0000-4000-8000-000000000001"}';
select is(
  (public.apply_operation(jsonb_build_object(
     'kind', 'record_stock_count', 'op_id', 'f6000000-0000-4000-8000-000000000001',
     'stock_count_id', 'a6000000-0000-4000-8000-000000000001',
     'target_month', (select m from public.p6_inputs),
     'counted_at', (select c from public.p6_inputs),
     'live_heads', 12, 'live_grams', 24000, 'live_value', 30000,
     'count_digest', public.p6_digest((select m from public.p6_inputs), (select c from public.p6_inputs),
                                      '12', '24000', '30000',
                                      (select product from public.p6_inputs) || '|3|500'),
     'lines', jsonb_build_array(jsonb_build_object(
       'product_id', (select product from public.p6_inputs), 'qty', 3, 'value', 500))
  )))->>'status',
  'applied',
  'المالك يسجل جرد → applied'
);

-- 2. الصف اتكتب بالقيمة الإجمالية والحالة والمصدر.
reset role;
select is(
  (select c.status || '|' || c.total_value || '|' || c.lines_count || '|' || c.partial
   from public.stock_counts c where c.id = 'a6000000-0000-4000-8000-000000000001'),
  'accepted|30500|1|false',
  'الجرد اتكتب معتمد بإجمالي 30,500 ومش ناقص'
);

-- 3. السطر اتكتب بقيمته اليدوية.
select is(
  (select l.qty || '|' || l.line_value from public.stock_count_lines l
    where l.stock_count_id = 'a6000000-0000-4000-8000-000000000001'),
  '3|500',
  'سطر الجرد بقيمته اليدوية'
);

-- 4. نفس المعرّف بنفس البصمة بعملية تانية → نجاح idempotent، ومفيش صف تاني.
set local role authenticated;
set local request.jwt.claims = '{"sub":"c6c6c6c6-0000-4000-8000-000000000001"}';
select is(
  (public.apply_operation(jsonb_build_object(
     'kind', 'record_stock_count', 'op_id', 'f6000000-0000-4000-8000-000000000002',
     'stock_count_id', 'a6000000-0000-4000-8000-000000000001',
     'target_month', (select m from public.p6_inputs), 'counted_at', (select c from public.p6_inputs),
     'live_heads', 12, 'live_grams', 24000, 'live_value', 30000,
     'count_digest', public.p6_digest((select m from public.p6_inputs), (select c from public.p6_inputs),
                                      '12', '24000', '30000',
                                      (select product from public.p6_inputs) || '|3|500'),
     'lines', jsonb_build_array(jsonb_build_object(
       'product_id', (select product from public.p6_inputs), 'qty', 3, 'value', 500))
  )))->>'status',
  'applied',
  'إعادة نفس المعرّف بنفس البصمة → نجاح'
);
reset role;
select is(
  (select count(*)::int from public.stock_counts c
    where c.id = 'a6000000-0000-4000-8000-000000000001'),
  1,
  'ومفيش صف تاني اتكتب'
);

-- 5. نفس المعرّف ببصمة مختلفة → تعارض.
set local role authenticated;
set local request.jwt.claims = '{"sub":"c6c6c6c6-0000-4000-8000-000000000001"}';
select is(
  (public.apply_operation(jsonb_build_object(
     'kind', 'record_stock_count', 'op_id', 'f6000000-0000-4000-8000-000000000003',
     'stock_count_id', 'a6000000-0000-4000-8000-000000000001',
     'target_month', (select m from public.p6_inputs), 'counted_at', (select c from public.p6_inputs),
     'live_heads', 12, 'live_grams', 24000, 'live_value', 30000,
     'count_digest', public.p6_digest((select m from public.p6_inputs), (select c from public.p6_inputs),
                                      '12', '24000', '30000',
                                      (select product from public.p6_inputs) || '|4|500'),
     'lines', jsonb_build_array(jsonb_build_object(
       'product_id', (select product from public.p6_inputs), 'qty', 4, 'value', 500))
  )))->>'reason',
  'stock_count_conflict',
  'نفس المعرّف ببصمة مختلفة → stock_count_conflict'
);

-- 6. بصمة غلط (مش محسوبة من الحمولة) → رفض.
select is(
  (public.apply_operation(jsonb_build_object(
     'kind', 'record_stock_count', 'op_id', 'f6000000-0000-4000-8000-000000000004',
     'stock_count_id', 'a6000000-0000-4000-8000-000000000002',
     'target_month', (select m from public.p6_inputs), 'counted_at', (select c from public.p6_inputs),
     'live_heads', 0, 'live_grams', 0, 'live_value', 0,
     'count_digest', repeat('a', 64),
     'lines', '[]'::jsonb
  )))->>'reason',
  'digest_mismatch',
  'بصمة مش مطابقة للحمولة → digest_mismatch'
);

-- 7. الكاشير → رفض صريح (مفيش صلاحية جرد، ومفيش مراجعة).
set local request.jwt.claims = '{"sub":"c6c6c6c6-0000-4000-8000-000000000002"}';
select is(
  (public.apply_operation(jsonb_build_object(
     'kind', 'record_stock_count', 'op_id', 'f6000000-0000-4000-8000-000000000005',
     'stock_count_id', 'a6000000-0000-4000-8000-000000000003',
     'target_month', (select m from public.p6_inputs), 'counted_at', (select c from public.p6_inputs),
     'live_heads', 0, 'live_grams', 0, 'live_value', 0,
     'count_digest', public.p6_digest((select m from public.p6_inputs), (select c from public.p6_inputs),
                                      '0', '0', '0', ''),
     'lines', '[]'::jsonb
  )))->>'reason',
  'owner_only',
  'الكاشير مرفوض من الجرد (مالك بس)'
);

-- 8. كمية فوق السقف → bad_payload.
set local request.jwt.claims = '{"sub":"c6c6c6c6-0000-4000-8000-000000000001"}';
select is(
  (public.apply_operation(jsonb_build_object(
     'kind', 'record_stock_count', 'op_id', 'f6000000-0000-4000-8000-000000000006',
     'stock_count_id', 'a6000000-0000-4000-8000-000000000004',
     'target_month', (select m from public.p6_inputs), 'counted_at', (select c from public.p6_inputs),
     'live_heads', 0, 'live_grams', 0, 'live_value', 0,
     'count_digest', public.p6_digest((select m from public.p6_inputs), (select c from public.p6_inputs),
                                      '0', '0', '0',
                                      (select product from public.p6_inputs) || '|1000001|500'),
     'lines', jsonb_build_array(jsonb_build_object(
       'product_id', (select product from public.p6_inputs), 'qty', 1000001, 'value', 500))
  )))->>'reason',
  'bad_payload',
  'كمية فوق السقف → bad_payload'
);

-- 9. صنف من محل تاني → product_not_in_shop.
select is(
  (public.apply_operation(jsonb_build_object(
     'kind', 'record_stock_count', 'op_id', 'f6000000-0000-4000-8000-000000000007',
     'stock_count_id', 'a6000000-0000-4000-8000-000000000005',
     'target_month', (select m from public.p6_inputs), 'counted_at', (select c from public.p6_inputs),
     'live_heads', 0, 'live_grams', 0, 'live_value', 0,
     'count_digest', public.p6_digest((select m from public.p6_inputs), (select c from public.p6_inputs),
                                      '0', '0', '0',
                                      'e6e6e6e6-0000-4000-8000-000000000002|1|100'),
     'lines', jsonb_build_array(jsonb_build_object(
       'product_id', 'e6e6e6e6-0000-4000-8000-000000000002', 'qty', 1, 'value', 100))
  )))->>'reason',
  'product_not_in_shop',
  'صنف من محل تاني → product_not_in_shop'
);

-- 10. شهر في المستقبل → month_in_future.
select is(
  (public.apply_operation(jsonb_build_object(
     'kind', 'record_stock_count', 'op_id', 'f6000000-0000-4000-8000-000000000008',
     'stock_count_id', 'a6000000-0000-4000-8000-000000000006',
     'target_month', to_char((now() at time zone 'Africa/Cairo') + interval '2 months', 'YYYY-MM'),
     'counted_at', (select c from public.p6_inputs),
     'live_heads', 0, 'live_grams', 0, 'live_value', 0,
     'count_digest', repeat('b', 64), 'lines', '[]'::jsonb
  )))->>'reason',
  'month_in_future',
  'شهر في المستقبل → month_in_future'
);

-- ---------- الإقرار ----------

-- 11. إقرار للشهر الجاري → مرفوض.
select is(
  (public.apply_operation(jsonb_build_object(
     'kind', 'set_opening_zero_ack', 'op_id', 'f6000000-0000-4000-8000-000000000009',
     'month', to_char(now() at time zone 'Africa/Cairo', 'YYYY-MM')
  )))->>'reason',
  'ack_not_past',
  'إقرار للشهر الجاري → ack_not_past'
);

-- 12. جرد معتمد لشهر نوفمبر على المحل القديم، وإقرار لديسمبر → مرفوض.
set local request.jwt.claims = '{"sub":"c6c6c6c6-0000-4000-8000-000000000003"}';
select is(
  (public.apply_operation(jsonb_build_object(
     'kind', 'record_stock_count', 'op_id', 'f6000000-0000-4000-8000-000000000010',
     'stock_count_id', 'a6000000-0000-4000-8000-000000000007',
     'target_month', (select m2 from public.p6_inputs),
     'counted_at', (select c2 from public.p6_inputs),
     'live_heads', 0, 'live_grams', 0, 'live_value', 0,
     'count_digest', public.p6_digest((select m2 from public.p6_inputs), (select c2 from public.p6_inputs),
                                      '0', '0', '0',
                                      'e6e6e6e6-0000-4000-8000-000000000002|2|7000'),
     'lines', jsonb_build_array(jsonb_build_object(
       'product_id', 'e6e6e6e6-0000-4000-8000-000000000002', 'qty', 2, 'value', 7000))
  )))->>'status',
  'applied',
  'المالك التاني يسجل جرد الشهر اللي فات'
);
select is(
  (public.apply_operation(jsonb_build_object(
     'kind', 'set_opening_zero_ack', 'op_id', 'f6000000-0000-4000-8000-000000000011',
     'month', (select m from public.p6_inputs)
  )))->>'reason',
  'ack_conflicts_count',
  'إقرار لشهر ختامي اللي قبله معروف → ack_conflicts_count'
);

-- 13. إقرار لأول شهر تشغيل (مالوش شهر قبله بجرد) → applied.
select is(
  (public.apply_operation(jsonb_build_object(
     'kind', 'set_opening_zero_ack', 'op_id', 'f6000000-0000-4000-8000-000000000012',
     'month', '2025-06'
  )))->>'status',
  'applied',
  'إقرار لأول شهر تشغيل → applied'
);

-- 14. إقرار تاني لنفس الشهر → ack_exists.
select is(
  (public.apply_operation(jsonb_build_object(
     'kind', 'set_opening_zero_ack', 'op_id', 'f6000000-0000-4000-8000-000000000013',
     'month', '2025-06'
  )))->>'reason',
  'ack_exists',
  'إقرار مكرر لنفس الشهر → ack_exists'
);

-- 15. الكاشير ما بيشوفش صفوف الجرد (السياسة للمالك بس).
set local request.jwt.claims = '{"sub":"c6c6c6c6-0000-4000-8000-000000000002"}';
select is(
  (select count(*)::int from public.stock_counts),
  0,
  'الكاشير ما بيشوفش أي جرد'
);

-- 16. مالك محل تاني ما بيشوفش جرد المحل ده.
set local request.jwt.claims = '{"sub":"c6c6c6c6-0000-4000-8000-000000000003"}';
select is(
  (select count(*)::int from public.stock_counts where shop_id = 'aaaa1111-1111-4111-8111-111111111111'),
  0,
  'محل تاني ما بيشوفش جرد المحل'
);

-- ---------- خريطة الكاش: إلغاء المصروف ----------
reset role;
insert into public.expenses (id, shop_id, category, amount, business_date, at, created_by)
values ('f6f6f6f6-0000-4000-8000-000000000001', 'aaaa1111-1111-4111-8111-111111111111',
        'نقل', 15000, '2026-01-07', '2026-01-07T10:00:00Z',
        'c6c6c6c6-0000-4000-8000-000000000001');
update public.expenses
   set status = 'void', voided_at = '2026-02-03T10:00:00Z', refund_amount = 5000,
       void_reason = 'فاتورة غلط'
 where id = 'f6f6f6f6-0000-4000-8000-000000000001';

select is(
  (select string_agg(kind || ':' || direction || ':' || business_date::text || ':' || amount,
                     ',' order by kind)
     from public.cash_flow
    where shop_id = 'aaaa1111-1111-4111-8111-111111111111'),
  'expense:out:2026-01-07:15000,expense_void:in:2026-02-03:5000',
  'الأصل بتاريخ الدفع والرد بتاريخ الإلغاء (قرار 10)'
);

select * from finish();
rollback;

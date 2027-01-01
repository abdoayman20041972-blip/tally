-- الصنف الحرّ (0094): سطر من غير صنف مسجّل.
--
-- الحاجة: المحل بيبيع حاجات مش في الكتالوج. قبل 0094 كان لازم صنف دائم،
-- فالأصناف بتتلوّث بأصناف لمرة واحدة والتقارير بتتقسّم عليها.
--
-- الاختبار بيثبت: السطر الحرّ بيتكتب بـ`product_id` فاضي والاسم في
-- `name_snapshot`، ومفيش صف جديد في `products`، والفاتورة بتتقفل بالإجمالي
-- الصح — والحمولات الغلط (الاتنين مع بعض، ولا واحد، اسم فاضي، اسم طويل)
-- بترجع `bad_payload`.
begin;
set search_path = public, extensions;
select plan(9);

insert into public.shops (id, name) values
  ('a9999999-9999-4999-8999-999999999999', 'shop-free');

insert into auth.users (id, email) values
  ('b9999999-0000-4000-8000-000000000061', 'free-owner@test.local');

insert into public.shop_members (id, user_id, shop_id, display_name, role) values
  ('c9999999-0000-4000-8000-000000000061', 'b9999999-0000-4000-8000-000000000061',
   'a9999999-9999-4999-8999-999999999999', 'المالك', 'owner');

insert into public.products (id, shop_id, name, unit, price, sort) values
  ('e9999999-0000-4000-8000-000000000001', 'a9999999-9999-4999-8999-999999999999',
   'لحمة', 'kg', 10000, 1);

-- بصمة الأسطر والإجمالي المخزَّن، زي ما `finalize_sale` بيحسبهم على السيرفر.
create function pg_temp.fi_digest(p_sale uuid) returns text language sql stable as $$
  select encode(extensions.digest(coalesce(string_agg(
    l.id::text || '|' || l.qty::text || '|' || l.price_snapshot::text || '|' ||
    case when l.removed_at is null then '0' else '1' end, E'\n' order by l.id), ''),
    'sha256'), 'hex')
  from public.sale_lines l where l.sale_id = p_sale;
$$;

create function pg_temp.fi_total(p_sale uuid) returns int language sql stable as $$
  select coalesce(sum(l.line_total), 0)::int from public.sale_lines l
  where l.sale_id = p_sale and l.removed_at is null;
$$;

set local role authenticated;
set local request.jwt.claims = '{"sub":"b9999999-0000-4000-8000-000000000061"}';

-- 1. فتح فاتورة.
select is(
  (public.apply_operation(jsonb_build_object(
    'kind', 'open_sale',
    'op_id', 'f9999999-0000-4000-8000-000000000001',
    'sale_id', 'f9999999-0000-4000-8000-000000000010',
    'receipt_no', 'A1-261231-0001',
    'day_seq', 1,
    'opened_date', to_char(now() at time zone 'Africa/Cairo', 'YYYY-MM-DD'),
    'opened_at', now(),
    'device_code', 'A1'
  )))->>'status',
  'applied',
  'فتح فاتورة → applied'
);

-- 2. سطر حرّ: اسم بس، من غير `product_id`.
select is(
  (public.apply_operation(jsonb_build_object(
    'kind', 'add_sale_line',
    'op_id', 'f9999999-0000-4000-8000-000000000002',
    'sale_id', 'f9999999-0000-4000-8000-000000000010',
    'line_id', 'f9999999-0000-4000-8000-000000000020',
    'device_code', 'A1',
    'base_rev', 0,
    'name', '  كيس بلاستيك  ',
    'qty', 2,
    'unit', 'piece',
    'price', 5000,
    'original_price', 5000
  )))->>'status',
  'applied',
  'سطر حرّ باسم من غير صنف → applied'
);

-- 3. الصف اتكتب بالشكل الصح: صنف فاضي، اسم مقصوص، سعر أصلي = السعر.
select is(
  (select l.product_id is null
          and l.name_snapshot = 'كيس بلاستيك'
          and l.unit = 'piece'
          and l.qty = 2
          and l.price_snapshot = 5000
          and l.original_price_snapshot = 5000
          and l.price_overridden = false
          and l.line_total = 10000
   from public.sale_lines l
   where l.id = 'f9999999-0000-4000-8000-000000000020'),
  true,
  'السطر الحرّ: product_id فاضي، الاسم مقصوص، والسعر أصلي = السعر'
);

-- 4. مفيش صنف دائم اتسجل من السطر الحرّ.
select is(
  (select count(*)::int from public.products
   where shop_id = 'a9999999-9999-4999-8999-999999999999'),
  1,
  'مفيش صنف جديد في الكتالوج'
);

-- 5. الاتنين مع بعض: مرفوض.
select is(
  (public.apply_operation(jsonb_build_object(
    'kind', 'add_sale_line',
    'op_id', 'f9999999-0000-4000-8000-000000000003',
    'sale_id', 'f9999999-0000-4000-8000-000000000010',
    'line_id', 'f9999999-0000-4000-8000-000000000021',
    'device_code', 'A1',
    'base_rev', 1,
    'product_id', 'e9999999-0000-4000-8000-000000000001',
    'name', 'كيس بلاستيك',
    'qty', 1,
    'unit', 'kg',
    'price', 10000,
    'original_price', 10000
  )))->>'reason',
  'bad_payload',
  'صنف واسم مع بعض → bad_payload'
);

-- 6. ولا واحد منهم: مرفوض.
select is(
  (public.apply_operation(jsonb_build_object(
    'kind', 'add_sale_line',
    'op_id', 'f9999999-0000-4000-8000-000000000004',
    'sale_id', 'f9999999-0000-4000-8000-000000000010',
    'line_id', 'f9999999-0000-4000-8000-000000000022',
    'device_code', 'A1',
    'base_rev', 1,
    'qty', 1,
    'unit', 'piece',
    'price', 5000,
    'original_price', 5000
  )))->>'reason',
  'bad_payload',
  'من غير صنف ومن غير اسم → bad_payload'
);

-- 7. اسم فاضي بعد القص: مرفوض.
select is(
  (public.apply_operation(jsonb_build_object(
    'kind', 'add_sale_line',
    'op_id', 'f9999999-0000-4000-8000-000000000005',
    'sale_id', 'f9999999-0000-4000-8000-000000000010',
    'line_id', 'f9999999-0000-4000-8000-000000000023',
    'device_code', 'A1',
    'base_rev', 1,
    'name', '   ',
    'qty', 1,
    'unit', 'piece',
    'price', 5000,
    'original_price', 5000
  )))->>'reason',
  'bad_payload',
  'اسم فاضي → bad_payload'
);

-- 8. اسم أطول من 80 حرف: مرفوض.
select is(
  (public.apply_operation(jsonb_build_object(
    'kind', 'add_sale_line',
    'op_id', 'f9999999-0000-4000-8000-000000000006',
    'sale_id', 'f9999999-0000-4000-8000-000000000010',
    'line_id', 'f9999999-0000-4000-8000-000000000024',
    'device_code', 'A1',
    'base_rev', 1,
    'name', repeat('ا', 81),
    'qty', 1,
    'unit', 'piece',
    'price', 5000,
    'original_price', 5000
  )))->>'reason',
  'bad_payload',
  'اسم أطول من 80 حرفًا → bad_payload'
);

-- 9. الإتمام بيقبل الفاتورة اللي فيها سطر حرّ، والإجمالي من السطر.
select is(
  (public.apply_operation(jsonb_build_object(
    'kind', 'finalize_sale',
    'op_id', 'f9999999-0000-4000-8000-000000000007',
    'sale_id', 'f9999999-0000-4000-8000-000000000010',
    'device_code', 'A1',
    'base_rev', 1,
    'total', pg_temp.fi_total('f9999999-0000-4000-8000-000000000010'),
    'lines_count', 1,
    'lines_digest', pg_temp.fi_digest('f9999999-0000-4000-8000-000000000010'),
    'paid_cash', 10000,
    'on_credit', 0,
    'payment_id', 'f9999999-0000-4000-8000-000000000030',
    'business_date', to_char(now() at time zone 'Africa/Cairo', 'YYYY-MM-DD'),
    'finalized_at', now()
  )))->>'status',
  'applied',
  'إتمام فاتورة فيها سطر حرّ → applied'
);

select * from finish();
rollback;

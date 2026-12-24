-- المرحلة 2 (بند 1 و4): عقد العمليات وتنفيذه — الأصناف والأسعار والعملاء.
--
-- بيقيس اللي في 0031: كل نوع (نجاح + رفض بسببه)، الصلاحيات (مقفولة/مفتوحة)،
-- حدود الحمولة (سعر، مفاتيح زيادة)، قفل الوحدة، حالات credit_limit التلاتة،
-- والأثر: صف op_log واحد لدفعة الأسعار بتفاصيلها + entity_revisions لكل تغيير
-- مربوط بالعملية.
begin;
set search_path = public, extensions;
select plan(52);

insert into public.shops (id, name) values
  ('55555555-5555-4555-8555-555555555555', 'shop-p2');

insert into auth.users (id, email) values
  ('dddddddd-0000-4000-8000-000000000011', 'p2-owner@test.local'),
  ('dddddddd-0000-4000-8000-000000000012', 'p2-cashier@test.local');

insert into public.shop_members (id, user_id, shop_id, display_name, role) values
  ('eeeeeeee-0000-4000-8000-000000000011', 'dddddddd-0000-4000-8000-000000000011',
   '55555555-5555-4555-8555-555555555555', 'مالك', 'owner'),
  ('eeeeeeee-0000-4000-8000-000000000012', 'dddddddd-0000-4000-8000-000000000012',
   '55555555-5555-4555-8555-555555555555', 'كاشير', 'cashier');

-- صنفين للبيع، وصنف بالراس دخل حركة بيع (وحدته بتتقفل).
insert into public.products (id, shop_id, name, unit, price, sort) values
  ('66666666-0000-4000-8000-000000000001', '55555555-5555-4555-8555-555555555555',
   'لحمة', 'kg', 12000, 1),
  ('66666666-0000-4000-8000-000000000002', '55555555-5555-4555-8555-555555555555',
   'فرخة', 'kg', 9000, 2),
  ('66666666-0000-4000-8000-000000000003', '55555555-5555-4555-8555-555555555555',
   'خروف', 'head', 50000, 3);

insert into public.sales (id, shop_id, receipt_no, business_date, status, created_by) values
  ('77777777-0000-4000-8000-000000000001', '55555555-5555-4555-8555-555555555555',
   'P2-1', current_date, 'open', 'dddddddd-0000-4000-8000-000000000011');

insert into public.sale_lines
  (id, shop_id, sale_id, product_id, name_snapshot, unit, qty, original_price_snapshot,
   price_snapshot, line_total)
values
  ('88888888-0000-4000-8000-000000000001', '55555555-5555-4555-8555-555555555555',
   '77777777-0000-4000-8000-000000000001', '66666666-0000-4000-8000-000000000003',
   'خروف', 'head', 1, 50000, 50000, 50000);

insert into public.customers (id, shop_id, name, phone) values
  ('99999999-0000-4000-8000-000000000001', '55555555-5555-4555-8555-555555555555',
   'أحمد', '01000000000');

-- ---------- الأصناف ----------

-- 1. المالك يضيف صنف → applied، والسعر بالقروش زي ما دخل.
set local role authenticated;
set local request.jwt.claims = '{"sub":"dddddddd-0000-4000-8000-000000000011"}';
select is(
  (public.apply_operation('{"kind":"create_product","op_id":"a1000000-0000-4000-8000-000000000001","name":" بطاطس ","unit":"kg","price":1500}'::jsonb))->>'status',
  'applied',
  'المالك يضيف صنف → applied'
);

-- 2. الصف اتكتب فعلًا، والاسم اتقصّر من المسافات، والترتيب جه آخر القايمة.
reset role;
select is(
  (select p.name || '|' || p.unit || '|' || p.price || '|' || p.sort || '|' || p.active
   from public.products p where p.shop_id = '55555555-5555-4555-8555-555555555555'
     and p.name = 'بطاطس'),
  'بطاطس|kg|1500|4|true',
  'الصنف الجديد اتكتب باسم مقصوص وترتيب آخر القايمة'
);

-- 3. الكاشير من غير manage_products → رفض نهائي (مالك بس، 0034).
set local role authenticated;
set local request.jwt.claims = '{"sub":"dddddddd-0000-4000-8000-000000000012"}';
select is(
  (public.apply_operation('{"kind":"create_product","op_id":"a1000000-0000-4000-8000-000000000002","name":"بصل","unit":"kg"}'::jsonb))->>'reason',
  'owner_only',
  'الكاشير من غير manage_products مرفوض نهائي (الأصناف مالك بس)'
);

-- 4. نفس الكاشير بيغيّر سعر (daily_prices مفتوحة) → applied.
select is(
  (public.apply_operation('{"kind":"set_prices","op_id":"a1000000-0000-4000-8000-000000000003","items":[{"product_id":"66666666-0000-4000-8000-000000000001","price":13000,"base_price":12000},{"product_id":"66666666-0000-4000-8000-000000000002","price":9000,"base_price":9000}]}'::jsonb))->>'status',
  'applied',
  'الكاشير بـdaily_prices يغيّر السعر → applied'
);

-- 5. السعر اتغير في الجدول، والصنف اللي سعره ما اتغيرش ما اتلمسش.
reset role;
select is(
  (select p.price from public.products p where p.id = '66666666-0000-4000-8000-000000000001'),
  13000,
  'السعر الجديد في الجدول'
);

-- 6. صف سجل واحد للدفعة، بتفاصيل الصنف اللي اتغير بس (الوحدة والقديم والجديد).
select is(
  (select l.kind || '|' || (l.flags->>'count') || '|' || (l.flags->>'changed') || '|'
          || (l.flags->'items'->0->>'name') || '|' || (l.flags->'items'->0->>'unit') || '|'
          || (l.flags->'items'->0->>'old_price') || '|' || (l.flags->'items'->0->>'new_price')
   from public.op_log l where l.id = 'a1000000-0000-4000-8000-000000000003'),
  'set_prices|2|1|لحمة|kg|12000|13000',
  'دفعة الأسعار = صف سجل واحد بتفاصيلها في flags.items'
);

-- 7. مراجعة الصنف اللي اتغير بس، ومربوطة بنفس op_id.
select is(
  (select count(*)::text from public.entity_revisions r
   where r.op_id = 'a1000000-0000-4000-8000-000000000003'
     and r.entity_type = 'product'
     and r.entity_id = '66666666-0000-4000-8000-000000000001'
     and r.before_json->>'price' = '12000'
     and r.after_json->>'price' = '13000'),
  '1',
  'entity_revisions: صف واحد للصنف اللي اتغير ومربوط بالعملية'
);

-- 8. الكاشير يحاول يغيّر اسم صنف من نفس الجهاز → رفض نهائي (0034).
set local role authenticated;
set local request.jwt.claims = '{"sub":"dddddddd-0000-4000-8000-000000000012"}';
select is(
  (public.apply_operation('{"kind":"update_product","op_id":"a1000000-0000-4000-8000-000000000004","product_id":"66666666-0000-4000-8000-000000000001","name":"لحمة بلدي"}'::jsonb))->>'reason',
  'owner_only',
  'الكاشير بـdaily_prices مرفوض على تغيير الاسم'
);

-- 9. ونفس الحكاية على الوحدة.
select is(
  (public.apply_operation('{"kind":"update_product","op_id":"a1000000-0000-4000-8000-000000000005","product_id":"66666666-0000-4000-8000-000000000001","unit":"piece"}'::jsonb))->>'reason',
  'owner_only',
  'الكاشير بـdaily_prices مرفوض على تغيير الوحدة'
);

-- 10. المالك بيمنح الكاشير إدارة الأصناف (الصلاحية على مستوى المحل).
set local request.jwt.claims = '{"sub":"dddddddd-0000-4000-8000-000000000011"}';
select is(
  (public.apply_operation('{"kind":"set_cashier_permission","op_id":"a1000000-0000-4000-8000-000000000006","action":"manage_products","allowed":true}'::jsonb))->>'status',
  'applied',
  'المالك بيمنح manage_products'
);

-- 11. بعد المنح الكاشير لسه مرفوض: المفتاح اتمنح، والنوع بقى مالك-بس في
--     0034. الشاشة كانت مالك-بس أصلًا، فده اللي بيمنع السيرفر يبقى أوسع منها.
set local request.jwt.claims = '{"sub":"dddddddd-0000-4000-8000-000000000012"}';
select is(
  (public.apply_operation('{"kind":"update_product","op_id":"a1000000-0000-4000-8000-000000000007","product_id":"66666666-0000-4000-8000-000000000001","name":"لحمة بلدي"}'::jsonb))->>'reason',
  'owner_only',
  'الكاشير بصلاحية إدارة الأصناف لسه مرفوض (مالك بس)'
);

-- 11ب. والمفتاح فضل في الجدول بقيمته اللي المالك حطها.
reset role;
select is(
  (select p.allowed::text from public.cashier_permissions p
   where p.shop_id = '55555555-5555-4555-8555-555555555555' and p.action = 'manage_products'),
  'true',
  'مفتاح manage_products فضل في الجدول بقيمته'
);

-- 12. تغيير وحدة صنف اتباع → unit_locked (حتى لو الفاتورة لسه مفتوحة).
set local request.jwt.claims = '{"sub":"dddddddd-0000-4000-8000-000000000011"}';
select is(
  (public.apply_operation('{"kind":"update_product","op_id":"a1000000-0000-4000-8000-000000000008","product_id":"66666666-0000-4000-8000-000000000003","unit":"kg"}'::jsonb))->>'reason',
  'unit_locked',
  'وحدة صنف اتباع مقفولة'
);

-- 13. تغيير وحدة صنف ما اتباعش → applied.
select is(
  (public.apply_operation('{"kind":"update_product","op_id":"a1000000-0000-4000-8000-000000000009","product_id":"66666666-0000-4000-8000-000000000002","unit":"piece"}'::jsonb))->>'status',
  'applied',
  'وحدة صنف ما اتباعش بتتغير'
);

-- 14. الإيقاف مش الحذف: الصنف بيفضل موجود بـactive=false.
select is(
  (public.apply_operation('{"kind":"set_product_active","op_id":"a1000000-0000-4000-8000-000000000010","product_id":"66666666-0000-4000-8000-000000000002","active":false}'::jsonb))->>'status',
  'applied',
  'إيقاف الصنف → applied'
);

reset role;
select is(
  (select count(*)::text || '|' || bool_and(not p.active)::text
   from public.products p where p.id = '66666666-0000-4000-8000-000000000002'),
  '1|true',
  'الإيقاف مش حذف: الصف موجود وغير نشط'
);

-- 15. الترتيب: الدفعة بتتطبق كلها.
set local role authenticated;
set local request.jwt.claims = '{"sub":"dddddddd-0000-4000-8000-000000000011"}';
select is(
  (public.apply_operation('{"kind":"reorder_products","op_id":"a1000000-0000-4000-8000-000000000011","items":[{"product_id":"66666666-0000-4000-8000-000000000002","sort":1},{"product_id":"66666666-0000-4000-8000-000000000001","sort":2}]}'::jsonb))->>'status',
  'applied',
  'دفعة ترتيب الأصناف → applied'
);

reset role;
select is(
  (select string_agg(p.name || '=' || p.sort, ',' order by p.name)
   from public.products p where p.id in ('66666666-0000-4000-8000-000000000001',
                                        '66666666-0000-4000-8000-000000000002')),
  'فرخة=1,لحمة بلدي=2',
  'الترتيب الجديد اتكتب للصنفين'
);

-- ---------- حدود الحمولة ----------

-- 16. سعر صفر مرفوض (الحد الأدنى قرش واحد).
set local role authenticated;
set local request.jwt.claims = '{"sub":"dddddddd-0000-4000-8000-000000000011"}';
select is(
  (public.apply_operation('{"kind":"set_prices","op_id":"a1000000-0000-4000-8000-000000000012","items":[{"product_id":"66666666-0000-4000-8000-000000000001","price":0,"base_price":13000}]}'::jsonb))->>'reason',
  'bad_price',
  'سعر صفر مرفوض بـbad_price'
);

-- 17. الدفعة كلها بترجع: الصنف التاني في نفس الدفعة ما اتغيرش.
select is(
  (public.apply_operation('{"kind":"set_prices","op_id":"a1000000-0000-4000-8000-000000000013","items":[{"product_id":"66666666-0000-4000-8000-000000000001","price":14000,"base_price":13000},{"product_id":"66666666-0000-4000-8000-000000000002","price":-5,"base_price":9000}]}'::jsonb))->>'reason',
  'bad_price',
  'صنف واحد غلط في الدفعة يرفضها كلها'
);

reset role;
select is(
  (select p.price from public.products p where p.id = '66666666-0000-4000-8000-000000000001'),
  13000,
  'مفيش سعر كاذب: الصنف السليم في الدفعة المرفوضة ما اتغيرش'
);

-- 18. مفتاح زيادة في الحمولة → bad_payload.
set local role authenticated;
set local request.jwt.claims = '{"sub":"dddddddd-0000-4000-8000-000000000011"}';
select is(
  (public.apply_operation('{"kind":"create_product","op_id":"a1000000-0000-4000-8000-000000000014","name":"جزر","unit":"kg","price":800,"note":"زيادة"}'::jsonb))->>'reason',
  'bad_payload',
  'أي مفتاح زيادة في الحمولة مرفوض'
);

-- 19. مفتاح زيادة جوه عنصر الدفعة كمان.
select is(
  (public.apply_operation('{"kind":"set_prices","op_id":"a1000000-0000-4000-8000-000000000015","items":[{"product_id":"66666666-0000-4000-8000-000000000001","price":14000,"base_price":13000,"name":"اسم"}]}'::jsonb))->>'reason',
  'bad_payload',
  'مفتاح زيادة جوه عنصر الدفعة مرفوض'
);

-- 20. الوحدة من kg/piece/head بس.
select is(
  (public.apply_operation('{"kind":"create_product","op_id":"a1000000-0000-4000-8000-000000000016","name":"جزر","unit":"box"}'::jsonb))->>'reason',
  'bad_payload',
  'وحدة بره kg/piece/head مرفوضة'
);

-- ---------- العملاء ----------

-- 21. إضافة عميل → applied (add_customer مفتوحة للكاشير افتراضيًا).
set local request.jwt.claims = '{"sub":"dddddddd-0000-4000-8000-000000000012"}';
select is(
  (public.apply_operation('{"kind":"create_customer","op_id":"a1000000-0000-4000-8000-000000000017","name":"منى","phone":"01111111111"}'::jsonb))->>'status',
  'applied',
  'الكاشير يضيف عميل → applied'
);

-- 22. `credit_limit` مش بييجي في إنشاء العميل.
select is(
  (public.apply_operation('{"kind":"create_customer","op_id":"a1000000-0000-4000-8000-000000000018","name":"سعيد","credit_limit":null}'::jsonb))->>'reason',
  'credit_limit_not_allowed',
  'credit_limit في إنشاء العميل مرفوض'
);

-- 23. تعديل بيانات العميل الأساسية → applied (مالك، 0034)، وnull بيمسح الهاتف.
set local request.jwt.claims = '{"sub":"dddddddd-0000-4000-8000-000000000011"}';
select is(
  (public.apply_operation('{"kind":"update_customer","op_id":"a1000000-0000-4000-8000-000000000019","customer_id":"99999999-0000-4000-8000-000000000001","note":"بيدفع آخر الشهر","phone":null}'::jsonb))->>'status',
  'applied',
  'تعديل بيانات العميل → applied'
);

reset role;
select is(
  (select coalesce(c.phone, 'NULL') || '|' || coalesce(c.note, 'NULL')
   from public.customers c where c.id = '99999999-0000-4000-8000-000000000001'),
  'NULL|بيدفع آخر الشهر',
  'null صريح بيمسح الهاتف، والملاحظة اتكتبت'
);

-- 24. `credit_limit` في تعديل العميل مرفوض بنفس السبب.
set local role authenticated;
set local request.jwt.claims = '{"sub":"dddddddd-0000-4000-8000-000000000011"}';
select is(
  (public.apply_operation('{"kind":"update_customer","op_id":"a1000000-0000-4000-8000-000000000020","customer_id":"99999999-0000-4000-8000-000000000001","credit_limit":5000}'::jsonb))->>'reason',
  'credit_limit_not_allowed',
  'credit_limit في تعديل العميل مرفوض'
);

-- 25. إيقاف العميل → applied.
select is(
  (public.apply_operation('{"kind":"set_customer_active","op_id":"a1000000-0000-4000-8000-000000000021","customer_id":"99999999-0000-4000-8000-000000000001","active":false}'::jsonb))->>'status',
  'applied',
  'إيقاف العميل → applied'
);

-- ---------- credit_limit بالتلات حالات ----------

-- 26. الكاشير على set_credit_limit → رفض نهائي (مالك بس، 0034).
set local request.jwt.claims = '{"sub":"dddddddd-0000-4000-8000-000000000012"}';
select is(
  (public.apply_operation('{"kind":"set_credit_limit","op_id":"a1000000-0000-4000-8000-000000000022","customer_id":"99999999-0000-4000-8000-000000000001","credit_limit":5000,"base_credit_limit":null}'::jsonb))->>'reason',
  'owner_only',
  'الكاشير مرفوض على حد الدين حتى لو المفتاح مفتوح'
);

-- 27. غياب `base_credit_limit` = bad_payload (المفتاحين إلزاميين صراحةً).
set local request.jwt.claims = '{"sub":"dddddddd-0000-4000-8000-000000000011"}';
select is(
  (public.apply_operation('{"kind":"set_credit_limit","op_id":"a1000000-0000-4000-8000-000000000023","customer_id":"99999999-0000-4000-8000-000000000001","credit_limit":5000}'::jsonb))->>'reason',
  'bad_payload',
  'غياب base_credit_limit مرفوض'
);

-- 28. من null (بلا حد) لـ5000 → applied.
select is(
  (public.apply_operation('{"kind":"set_credit_limit","op_id":"a1000000-0000-4000-8000-000000000024","customer_id":"99999999-0000-4000-8000-000000000001","credit_limit":5000,"base_credit_limit":null}'::jsonb))->>'status',
  'applied',
  'تحديد حد الدين من «بلا حد» → applied'
);

reset role;
select is(
  (select c.credit_limit from public.customers c where c.id = '99999999-0000-4000-8000-000000000001'),
  5000,
  'حد الدين اتكتب'
);

-- 29. من 5000 لـ0: صفر تنبيه من أول جنيه، ومش null.
set local role authenticated;
set local request.jwt.claims = '{"sub":"dddddddd-0000-4000-8000-000000000011"}';
select is(
  (public.apply_operation('{"kind":"set_credit_limit","op_id":"a1000000-0000-4000-8000-000000000025","customer_id":"99999999-0000-4000-8000-000000000001","credit_limit":0,"base_credit_limit":5000}'::jsonb))->>'status',
  'applied',
  'الحد = 0 → applied'
);

reset role;
select is(
  (select coalesce(c.credit_limit::text, 'NULL') from public.customers c
   where c.id = '99999999-0000-4000-8000-000000000001'),
  '0',
  '0 مش null: تنبيه من أول جنيه'
);

-- 30. من 0 لـnull: الحد اتشال.
set local role authenticated;
set local request.jwt.claims = '{"sub":"dddddddd-0000-4000-8000-000000000011"}';
select is(
  (public.apply_operation('{"kind":"set_credit_limit","op_id":"a1000000-0000-4000-8000-000000000026","customer_id":"99999999-0000-4000-8000-000000000001","credit_limit":null,"base_credit_limit":0}'::jsonb))->>'status',
  'applied',
  'شيل الحد (null) → applied'
);

reset role;
select is(
  (select coalesce(c.credit_limit::text, 'NULL') from public.customers c
   where c.id = '99999999-0000-4000-8000-000000000001'),
  'NULL',
  'null = بلا حد'
);

-- 31. الرصيد الافتتاحي للمالك بس.
set local role authenticated;
set local request.jwt.claims = '{"sub":"dddddddd-0000-4000-8000-000000000012"}';
select is(
  (public.apply_operation('{"kind":"record_opening_balance","op_id":"a1000000-0000-4000-8000-000000000027","customer_id":"99999999-0000-4000-8000-000000000001","amount":25000}'::jsonb))->>'reason',
  'owner_only',
  'الرصيد الافتتاحي مرفوض للكاشير'
);

-- 32. المالك بيسجله → applied، والقيد في الدفتر.
set local request.jwt.claims = '{"sub":"dddddddd-0000-4000-8000-000000000011"}';
select is(
  (public.apply_operation('{"kind":"record_opening_balance","op_id":"a1000000-0000-4000-8000-000000000028","customer_id":"99999999-0000-4000-8000-000000000001","amount":25000,"note":"من الدفتر القديم"}'::jsonb))->>'status',
  'applied',
  'المالك يسجّل رصيد افتتاحي → applied'
);

reset role;
select is(
  (select l.amount || '|' || l.reason from public.customer_ledger l
   where l.customer_id = '99999999-0000-4000-8000-000000000001'),
  '25000|opening_balance',
  'قيد الرصيد الافتتاحي في customer_ledger'
);

-- 33. قيد افتتاحي تاني لنفس العميل → opening_balance_exists (مش مضاعفة صامتة).
set local role authenticated;
set local request.jwt.claims = '{"sub":"dddddddd-0000-4000-8000-000000000011"}';
select is(
  (public.apply_operation('{"kind":"record_opening_balance","op_id":"a1000000-0000-4000-8000-000000000029","customer_id":"99999999-0000-4000-8000-000000000001","amount":10000}'::jsonb))->>'reason',
  'opening_balance_exists',
  'قيد افتتاحي تاني مرفوض'
);

-- ---------- الأثر والإعادة ----------

-- 34. إعادة نفس op_id ما بتطبقش تاني.
select is(
  (public.apply_operation('{"kind":"record_opening_balance","op_id":"a1000000-0000-4000-8000-000000000028","customer_id":"99999999-0000-4000-8000-000000000001","amount":25000}'::jsonb))->>'reason',
  'already_applied',
  'نفس op_id ما بيتنفّذش مرتين'
);

-- 35. ومفيش صف مراجعة تاني للكيان من الإعادة.
reset role;
select is(
  (select count(*)::text from public.customer_ledger l
   where l.customer_id = '99999999-0000-4000-8000-000000000001'),
  '1',
  'قيد واحد بس في الدفتر'
);

-- 36. كل تغيير عميل/صنف ساب صف مراجعة مربوط بعمليته.
select is(
  (select count(*)::text from public.entity_revisions r
   where r.shop_id = '55555555-5555-4555-8555-555555555555' and r.op_id is null),
  '0',
  'كل صفوف المراجعة مربوطة بعملية'
);

-- 37. تغيير من غير قيمة مختلفة ما بيكتبش صف مراجعة زيادة.
set local role authenticated;
set local request.jwt.claims = '{"sub":"dddddddd-0000-4000-8000-000000000011"}';
select is(
  (public.apply_operation('{"kind":"update_product","op_id":"a1000000-0000-4000-8000-000000000030","product_id":"66666666-0000-4000-8000-000000000001","name":"لحمة بلدي"}'::jsonb))->>'status',
  'applied',
  'تعديل بنفس القيمة → applied'
);

reset role;
select is(
  (select count(*)::text from public.entity_revisions r
   where r.op_id = 'a1000000-0000-4000-8000-000000000030'),
  '0',
  'مفيش صف مراجعة لتعديل ما غيّرش حاجة'
);

-- 38. طلب الأصناف اترفض نهائيًا، فمفيش صف مراجعة ليه (0034).
reset role;
select is(
  (select count(*)::int from public.review_queue q
   where q.op_id = 'a1000000-0000-4000-8000-000000000002'),
  0,
  'طلب الأصناف مالك-بس: رفض فوري ومن غير صف مراجعة'
);

-- 39. والرفض على السعر نطاقه مشترك (الكاشير شايفه).
select is(
  (select l.scope from public.op_log l where l.id = 'a1000000-0000-4000-8000-000000000012'),
  'shared',
  'رفض السعر نطاقه مشترك'
);

-- 40. مفتاح إلزامي غايب = bad_payload، مش استثناء ولا تعليق في المراجعة.
select is(
  (public.apply_operation('{"kind":"create_customer","op_id":"a1000000-0000-4000-8000-000000000041","phone":"01111111111"}'::jsonb))->>'reason',
  'bad_payload',
  'عميل جديد من غير اسم بيترفض بـbad_payload'
);

-- 41. ونفس الحاجة للصنف.
select is(
  (public.apply_operation('{"kind":"create_product","op_id":"a1000000-0000-4000-8000-000000000042","unit":"kg"}'::jsonb))->>'reason',
  'bad_payload',
  'صنف جديد من غير اسم بيترفض بـbad_payload'
);

-- 42. و`active` الغايب في الإيقاف.
select is(
  (public.apply_operation('{"kind":"set_product_active","op_id":"a1000000-0000-4000-8000-000000000043","product_id":"66666666-0000-4000-8000-000000000001"}'::jsonb))->>'reason',
  'bad_payload',
  'إيقاف صنف من غير active بيترفض بـbad_payload'
);

select * from finish();
rollback;

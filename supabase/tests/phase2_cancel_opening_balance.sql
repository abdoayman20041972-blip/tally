-- إلغاء الرصيد الافتتاحي (0033): مالك بس، وقيد افتتاحي لوحده وبس.
--
-- بيقيس: الإلغاء الناجح وأثره (الدفتر + op_log + entity_revisions)، الرفض لما
-- يبقى على العميل قيد تاني، الرفض للكاشير، الرفض لما مفيش قيد افتتاحي،
-- المفاتيح المغلقة، عميل من محل تاني، إعادة الإرسال، وإن المالك يقدر يسجّل
-- رصيد جديد بعد الإلغاء (الغرض كله: تصحيح رقم غلط).
begin;
set search_path = public, extensions;
select plan(18);

insert into public.shops (id, name) values
  ('c0c0c0c0-0000-4000-8000-000000000001', 'shop-cancel'),
  ('c0c0c0c0-0000-4000-8000-000000000002', 'shop-other');

insert into auth.users (id, email) values
  ('dddddddd-0000-4000-8000-000000000021', 'cancel-owner@test.local'),
  ('dddddddd-0000-4000-8000-000000000022', 'cancel-cashier@test.local'),
  ('dddddddd-0000-4000-8000-000000000023', 'cancel-outsider@test.local');

insert into public.shop_members (id, user_id, shop_id, display_name, role) values
  ('eeeeeeee-0000-4000-8000-000000000021', 'dddddddd-0000-4000-8000-000000000021',
   'c0c0c0c0-0000-4000-8000-000000000001', 'مالك', 'owner'),
  ('eeeeeeee-0000-4000-8000-000000000022', 'dddddddd-0000-4000-8000-000000000022',
   'c0c0c0c0-0000-4000-8000-000000000001', 'كاشير', 'cashier'),
  ('eeeeeeee-0000-4000-8000-000000000023', 'dddddddd-0000-4000-8000-000000000023',
   'c0c0c0c0-0000-4000-8000-000000000002', 'مالك محل تاني', 'owner');

insert into public.customers (id, shop_id, name, phone) values
  -- قيد افتتاحي لوحده ⇒ الإلغاء مسموح.
  ('f1f1f1f1-0000-4000-8000-000000000001', 'c0c0c0c0-0000-4000-8000-000000000001',
   'عميل نظيف', '01000000001'),
  -- قيد افتتاحي + قيد بيع ⇒ الإلغاء مرفوض.
  ('f1f1f1f1-0000-4000-8000-000000000002', 'c0c0c0c0-0000-4000-8000-000000000001',
   'عميل عليه قيود', '01000000002'),
  -- مفيش قيد افتتاحي خالص.
  ('f1f1f1f1-0000-4000-8000-000000000003', 'c0c0c0c0-0000-4000-8000-000000000001',
   'عميل بلا قيد', null),
  -- عميل المحل التاني.
  ('f1f1f1f1-0000-4000-8000-000000000004', 'c0c0c0c0-0000-4000-8000-000000000002',
   'عميل بره', null);

insert into public.customer_ledger
  (id, shop_id, customer_id, amount, reason, ref_id, business_date, at, note, created_by)
values
  ('a2a2a2a2-0000-4000-8000-000000000001', 'c0c0c0c0-0000-4000-8000-000000000001',
   'f1f1f1f1-0000-4000-8000-000000000001', 25000, 'opening_balance', null,
   current_date, now(), 'من الدفتر القديم', 'dddddddd-0000-4000-8000-000000000021'),
  ('a2a2a2a2-0000-4000-8000-000000000002', 'c0c0c0c0-0000-4000-8000-000000000001',
   'f1f1f1f1-0000-4000-8000-000000000002', 40000, 'opening_balance', null,
   current_date, now(), null, 'dddddddd-0000-4000-8000-000000000021'),
  ('a2a2a2a2-0000-4000-8000-000000000003', 'c0c0c0c0-0000-4000-8000-000000000001',
   'f1f1f1f1-0000-4000-8000-000000000002', 5000, 'sale_credit', null,
   current_date, now(), null, 'dddddddd-0000-4000-8000-000000000021'),
  ('a2a2a2a2-0000-4000-8000-000000000004', 'c0c0c0c0-0000-4000-8000-000000000002',
   'f1f1f1f1-0000-4000-8000-000000000004', 1000, 'opening_balance', null,
   current_date, now(), null, 'dddddddd-0000-4000-8000-000000000023');

-- ---------- الرفض قبل أي كتابة ----------

-- 1. الكاشير ما بيلغيش قيد المالك.
set local role authenticated;
set local request.jwt.claims = '{"sub":"dddddddd-0000-4000-8000-000000000022"}';
select is(
  (public.apply_operation('{"kind":"cancel_opening_balance","op_id":"b3000000-0000-4000-8000-000000000001","customer_id":"f1f1f1f1-0000-4000-8000-000000000001","ledger_id":"a2a2a2a2-0000-4000-8000-000000000001"}'::jsonb))->>'reason',
  'owner_only',
  'الكاشير ما بيلغيش الرصيد الافتتاحي'
);

-- 2. والقيد لسه مكانه.
reset role;
select is(
  (select count(*)::text from public.customer_ledger l
   where l.customer_id = 'f1f1f1f1-0000-4000-8000-000000000001'),
  '1',
  'محاولة الكاشير ما لمستش الدفتر'
);

-- 3. على العميل قيد تاني ⇒ مرفوض بسبب واضح.
set local role authenticated;
set local request.jwt.claims = '{"sub":"dddddddd-0000-4000-8000-000000000021"}';
select is(
  (public.apply_operation('{"kind":"cancel_opening_balance","op_id":"b3000000-0000-4000-8000-000000000002","customer_id":"f1f1f1f1-0000-4000-8000-000000000002","ledger_id":"a2a2a2a2-0000-4000-8000-000000000002"}'::jsonb))->>'reason',
  'opening_balance_has_entries',
  'الإلغاء مرفوض بعد ما بقى على العميل قيود تانية'
);

-- 4. والقيدين زي ما هما.
reset role;
select is(
  (select count(*)::text from public.customer_ledger l
   where l.customer_id = 'f1f1f1f1-0000-4000-8000-000000000002'),
  '2',
  'قيدَي العميل اللي عليه قيود ما اتلمسوش'
);

-- 5. عميل مالوش قيد افتتاحي.
set local role authenticated;
set local request.jwt.claims = '{"sub":"dddddddd-0000-4000-8000-000000000021"}';
select is(
  (public.apply_operation('{"kind":"cancel_opening_balance","op_id":"b3000000-0000-4000-8000-000000000003","customer_id":"f1f1f1f1-0000-4000-8000-000000000003","ledger_id":"a2a2a2a2-0000-4000-8000-000000000001"}'::jsonb))->>'reason',
  'opening_balance_missing',
  'مفيش رصيد افتتاحي ⇒ opening_balance_missing'
);

-- 6. مفتاح زيادة في الحمولة ⇒ bad_payload (المفاتيح مغلقة).
select is(
  (public.apply_operation('{"kind":"cancel_opening_balance","op_id":"b3000000-0000-4000-8000-000000000004","customer_id":"f1f1f1f1-0000-4000-8000-000000000001","ledger_id":"a2a2a2a2-0000-4000-8000-000000000001","amount":100}'::jsonb))->>'reason',
  'bad_payload',
  'مفتاح زيادة في الحمولة مرفوض'
);

-- 7. عميل من محل تاني ⇒ bad_payload (مفيش تسريب ولا كتابة في محل غير محلّه).
select is(
  (public.apply_operation('{"kind":"cancel_opening_balance","op_id":"b3000000-0000-4000-8000-000000000005","customer_id":"f1f1f1f1-0000-4000-8000-000000000004","ledger_id":"a2a2a2a2-0000-4000-8000-000000000004"}'::jsonb))->>'reason',
  'bad_payload',
  'عميل من محل تاني مرفوض'
);

-- ---------- الإلغاء الناجح وأثره ----------

-- 8. المالك بيلغي القيد الافتتاحي الوحيد ⇒ applied.
select is(
  (public.apply_operation('{"kind":"cancel_opening_balance","op_id":"b3000000-0000-4000-8000-000000000006","customer_id":"f1f1f1f1-0000-4000-8000-000000000001","ledger_id":"a2a2a2a2-0000-4000-8000-000000000001"}'::jsonb))->>'status',
  'applied',
  'المالك يلغي الرصيد الافتتاحي ⇒ applied'
);

-- 9. القيد اتشال من الدفتر.
reset role;
select is(
  (select count(*)::text from public.customer_ledger l
   where l.customer_id = 'f1f1f1f1-0000-4000-8000-000000000001'),
  '0',
  'القيد الافتتاحي اتشال من customer_ledger'
);

-- 10. الأثر في سجل العمليات: نوع الإلغاء، نطاق المالك، وتفاصيل القيد اللي اتشال.
select is(
  (select o.kind || '|' || o.scope || '|' || (o.flags->>'cancelled') || '|' || (o.flags->>'amount')
   from public.op_log o
   where o.id = 'b3000000-0000-4000-8000-000000000006'),
  'cancel_opening_balance|owner|true|25000',
  'صف op_log للإلغاء بنوعه ونطاقه وتفاصيل القيد'
);

-- 11. وصف الإلغاء بيسمّي العميل والمبلغ (السجل بيتقرا بالعربي من الشاشة).
select is(
  (select o.summary from public.op_log o where o.id = 'b3000000-0000-4000-8000-000000000006'),
  'إلغاء رصيد افتتاحي: عميل نظيف = 25000',
  'ملخص الإلغاء في السجل'
);

-- 12. صف المراجعة اتسجل على نفس العملية، والـafter فاضي (القيد اتشال).
select is(
  (select r.entity_type || '|' || r.action || '|' || (r.before_json->>'amount') || '|'
          || coalesce(r.after_json::text, 'null')
   from public.entity_revisions r
   where r.op_id = 'b3000000-0000-4000-8000-000000000006'),
  'customer_ledger|cancel_opening_balance|25000|null',
  'أثر الإلغاء في entity_revisions'
);

-- 13. إعادة إرسال نفس العملية ما بتحذفش تاني.
set local role authenticated;
set local request.jwt.claims = '{"sub":"dddddddd-0000-4000-8000-000000000021"}';
select is(
  (public.apply_operation('{"kind":"cancel_opening_balance","op_id":"b3000000-0000-4000-8000-000000000006","customer_id":"f1f1f1f1-0000-4000-8000-000000000001","ledger_id":"a2a2a2a2-0000-4000-8000-000000000001"}'::jsonb))->>'reason',
  'already_applied',
  'نفس op_id ما بيتنفّذش مرتين'
);

-- 14. ومفيش صف op_log تاني لنفس العملية.
reset role;
select is(
  (select count(*)::text from public.op_log o
   where o.id = 'b3000000-0000-4000-8000-000000000006'),
  '1',
  'صف سجل واحد للإلغاء'
);

-- 15. الغرض كله: بعد الإلغاء المالك بيسجّل الرصيد من جديد بالمبلغ الصح.
set local role authenticated;
set local request.jwt.claims = '{"sub":"dddddddd-0000-4000-8000-000000000021"}';
select is(
  (public.apply_operation('{"kind":"record_opening_balance","op_id":"b3000000-0000-4000-8000-000000000007","customer_id":"f1f1f1f1-0000-4000-8000-000000000001","amount":30000,"business_date":"2026-12-24"}'::jsonb))->>'status',
  'applied',
  'بعد الإلغاء ينفع يسجّل رصيد افتتاحي جديد'
);

-- 16. والرصيد بقى القيمة الصح، مش القديمة ولا الاتنين مع بعض.
reset role;
select is(
  (select sum(l.amount)::text || '|' || count(*)::text from public.customer_ledger l
   where l.customer_id = 'f1f1f1f1-0000-4000-8000-000000000001'),
  '30000|1',
  'الرصيد بعد التصحيح: قيد واحد بالقيمة الجديدة'
);


-- 17. إلغاء قديم بيحمل قيد اتشال خلاص ما بيمسحش القيد الجديد اللي اتسجل بعده
-- (مراجعة ميوز، جولة 5، عالي-1): الحمولة بتحمل القيد بعينه، مش «أي قيد موجود».
set local role authenticated;
set local request.jwt.claims = '{"sub":"dddddddd-0000-4000-8000-000000000021"}';
select is(
  (public.apply_operation('{"kind":"cancel_opening_balance","op_id":"b3000000-0000-4000-8000-000000000008","customer_id":"f1f1f1f1-0000-4000-8000-000000000001","ledger_id":"a2a2a2a2-0000-4000-8000-000000000001"}'::jsonb))->>'reason',
  'opening_balance_missing',
  'إلغاء قديم على قيد اتشال مرفوض'
);

reset role;
select is(
  (select sum(l.amount)::text || '|' || count(*)::text from public.customer_ledger l
   where l.customer_id = 'f1f1f1f1-0000-4000-8000-000000000001'),
  '30000|1',
  'القيد الجديد لسه مكانه بعد الإلغاء القديم'
);

select * from finish();
rollback;

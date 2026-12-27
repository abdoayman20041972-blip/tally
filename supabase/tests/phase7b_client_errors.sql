-- 7ب (خطة المرحلة ٧، بند ٦) — `client_errors` على السيرفر.
--
-- بيقيس اللي في 0090: مفيش إدراج مباشر، والدالة بتشتق المحل والمستخدم من
-- الجلسة، والحقل الزيادة بيترفض، والتنقية بتمسح الإيميل والرقم والتوكن،
-- والحدود (٢٠ للدفعة و١٠٠ للجهاز في اليوم)، و«مسح المقروء» للمالك بس،
-- والمسح الدوري بدور `cleanup_role`، وقراءة المالك مقابل الكاشير.
--
-- ملاحظة على الأدوار: القراءة العادية محكومة بسياسة المالك، فالكاشير ما بيشوفش
-- صفوفه هو كمان. عشان كده كل تأكيد على المحتوى بيتعمل بعد `reset role`
-- (الدور الإداري بتاع الاختبار)، وكل نداء للدالة بيتعمل جوّه `authenticated`.
begin;
set search_path = public, extensions;
select plan(26);

insert into public.shops (id, name) values
  ('7b7b7b7b-1111-4111-8111-111111111111', 'shop-7b'),
  ('7b7b7b7b-2222-4222-8222-222222222222', 'shop-7b-other');

insert into auth.users (id, email) values
  ('c7c7c7c7-0000-4000-8000-000000000001', 'p7b-owner@test.local'),
  ('c7c7c7c7-0000-4000-8000-000000000002', 'p7b-cashier@test.local'),
  ('c7c7c7c7-0000-4000-8000-000000000003', 'p7b-other@test.local');

insert into public.shop_members (id, user_id, shop_id, display_name, role) values
  ('d7d7d7d7-0000-4000-8000-000000000001', 'c7c7c7c7-0000-4000-8000-000000000001',
   '7b7b7b7b-1111-4111-8111-111111111111', 'مالك', 'owner'),
  ('d7d7d7d7-0000-4000-8000-000000000002', 'c7c7c7c7-0000-4000-8000-000000000002',
   '7b7b7b7b-1111-4111-8111-111111111111', 'كاشير', 'cashier'),
  ('d7d7d7d7-0000-4000-8000-000000000003', 'c7c7c7c7-0000-4000-8000-000000000003',
   '7b7b7b7b-2222-4222-8222-222222222222', 'مالك تاني', 'owner');

-- ---------- 1-2: الباب ----------

select ok(
  not has_table_privilege('authenticated', 'public.client_errors', 'insert')
  and not has_table_privilege('anon', 'public.client_errors', 'insert'),
  'no direct INSERT on client_errors for anon or authenticated'
);

select ok(
  not has_function_privilege('anon', 'public.submit_client_errors(jsonb)', 'execute')
  and has_function_privilege('authenticated', 'public.submit_client_errors(jsonb)', 'execute'),
  'submit_client_errors: authenticated only'
);

-- ---------- 3-4: الكاشير بيدخل، والمحل من عضويته ----------

set local role authenticated;
set local request.jwt.claims = '{"sub":"c7c7c7c7-0000-4000-8000-000000000002"}';

select is(
  (public.submit_client_errors(
     '[{"id":"a7a7a7a7-0000-4000-8000-000000000001","device_code":"dev-1","area":"sale",
        "message":"boom","stack":"","at":"2026-12-27T10:00:00Z"}]'::jsonb)) ->> 'inserted',
  '1',
  'cashier submits one row through the function'
);

reset role;

select is(
  (select shop_id::text || '/' || user_id::text from public.client_errors
    where id = 'a7a7a7a7-0000-4000-8000-000000000001'),
  '7b7b7b7b-1111-4111-8111-111111111111/c7c7c7c7-0000-4000-8000-000000000002',
  'shop and user come from the session, not the payload'
);

-- ---------- 5-6: حقل زيادة على الحمولة ----------

set local role authenticated;
set local request.jwt.claims = '{"sub":"c7c7c7c7-0000-4000-8000-000000000002"}';

select is(
  (public.submit_client_errors(
     '[{"id":"a7a7a7a7-0000-4000-8000-000000000002","device_code":"dev-1","area":"sale",
        "message":"ok","shop_id":"7b7b7b7b-2222-4222-8222-222222222222"}]'::jsonb)) ->> 'invalid',
  '1',
  'an extra field makes the row invalid'
);

reset role;

select is(
  (select count(*)::int from public.client_errors where id = 'a7a7a7a7-0000-4000-8000-000000000002'),
  0,
  'the invalid row is not written'
);

-- ---------- 7: التنقية ----------

set local role authenticated;
set local request.jwt.claims = '{"sub":"c7c7c7c7-0000-4000-8000-000000000002"}';

select public.submit_client_errors(
  '[{"id":"a7a7a7a7-0000-4000-8000-000000000003","device_code":"dev-2","area":"sale",
     "message":"mail a.b@shop.com tel 01012345678 total 1234567",
     "stack":"eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.abcdefghij"}]'::jsonb);

reset role;

select is(
  (select message || '|' || stack from public.client_errors
    where id = 'a7a7a7a7-0000-4000-8000-000000000003'),
  'mail [email] tel [number] total [number]|[token]',
  'email, phone, long digit runs and JWTs are sanitized'
);

-- ---------- 8: القطع عند ٥٠٠/٢٠٠٠ ----------

set local role authenticated;
set local request.jwt.claims = '{"sub":"c7c7c7c7-0000-4000-8000-000000000002"}';

select public.submit_client_errors(
  format('[{"id":"a7a7a7a7-0000-4000-8000-000000000004","device_code":"dev-2","area":"sale","message":"%s","stack":"%s"}]',
         repeat('م', 900), repeat('س', 2500))::jsonb);

reset role;

select is(
  (select length(message) || '/' || length(stack) from public.client_errors
    where id = 'a7a7a7a7-0000-4000-8000-000000000004'),
  '500/2000',
  'message and stack are truncated on the server'
);

-- ---------- 8ب: area وdevice_code مش حقلين حرين ----------

set local role authenticated;
set local request.jwt.claims = '{"sub":"c7c7c7c7-0000-4000-8000-000000000002"}';

select public.submit_client_errors(
  '[{"id":"a7a7a7a7-0000-4000-8000-000000000005","device_code":"dev-2","area":"sale a.b@shop.com",
     "message":"x"}]'::jsonb);

reset role;

select is(
  (select area from public.client_errors where id = 'a7a7a7a7-0000-4000-8000-000000000005'),
  'sale [email]',
  'area is sanitized too (no emails or numbers reach the owner screen)'
);

set local role authenticated;
set local request.jwt.claims = '{"sub":"c7c7c7c7-0000-4000-8000-000000000002"}';

select is(
  (public.submit_client_errors(
     '[{"id":"a7a7a7a7-0000-4000-8000-000000000006","device_code":"a.b@shop.com","area":"sale","message":"x"}]'::jsonb))
   ->> 'invalid',
  '1',
  'a device_code that is not a device code is rejected'
);

reset role;

-- ---------- 9-11: الحدود ----------

set local role authenticated;
set local request.jwt.claims = '{"sub":"c7c7c7c7-0000-4000-8000-000000000002"}';

select throws_ok(
  $$ select public.submit_client_errors(
       (select jsonb_agg(jsonb_build_object('id', gen_random_uuid()::text, 'device_code', 'dev-3',
                                            'area', 'sale', 'message', 'x'))
          from generate_series(1, 21))) $$::text,
  '22023'::char(5),
  null::text,
  'a batch of 21 rows is rejected'
);

-- ١٠٠ صف على dev-4 في خمس دفعات، وبعدها الصف الـ١٠١.
select public.submit_client_errors(
  (select jsonb_agg(jsonb_build_object('id', gen_random_uuid()::text, 'device_code', 'dev-4',
                                       'area', 'sale', 'message', 'x'))
     from generate_series(1, 20)));
select public.submit_client_errors(
  (select jsonb_agg(jsonb_build_object('id', gen_random_uuid()::text, 'device_code', 'dev-4',
                                       'area', 'sale', 'message', 'x'))
     from generate_series(1, 20)));
select public.submit_client_errors(
  (select jsonb_agg(jsonb_build_object('id', gen_random_uuid()::text, 'device_code', 'dev-4',
                                       'area', 'sale', 'message', 'x'))
     from generate_series(1, 20)));
select public.submit_client_errors(
  (select jsonb_agg(jsonb_build_object('id', gen_random_uuid()::text, 'device_code', 'dev-4',
                                       'area', 'sale', 'message', 'x'))
     from generate_series(1, 20)));
select public.submit_client_errors(
  (select jsonb_agg(jsonb_build_object('id', gen_random_uuid()::text, 'device_code', 'dev-4',
                                       'area', 'sale', 'message', 'x'))
     from generate_series(1, 20)));

select is(
  (public.submit_client_errors(
     '[{"id":"a7a7a7a7-0000-4000-8000-0000000000ff","device_code":"dev-4","area":"sale","message":"x"}]'::jsonb))
   ->> 'status',
  'rate_limited',
  'the 101st row for one device in a day is rate limited'
);

reset role;

select is(
  (select count(*)::int from public.client_errors where device_code = 'dev-4'),
  100,
  'exactly 100 rows landed for the device'
);

-- ---------- 12: إعادة نفس المعرّف ----------

set local role authenticated;
set local request.jwt.claims = '{"sub":"c7c7c7c7-0000-4000-8000-000000000002"}';

select is(
  (public.submit_client_errors(
     '[{"id":"a7a7a7a7-0000-4000-8000-000000000001","device_code":"dev-1","area":"sale","message":"again"}]'::jsonb))
   ->> 'invalid',
  '1',
  'a replayed id counts as invalid, not an error'
);

-- ---------- 13-14: الكاشير ما بيقراش وما بيعلّمش ----------

select is(
  (select count(*)::int from public.client_errors),
  0,
  'cashier sees no client_errors rows'
);

select throws_ok(
  $$ select public.mark_client_errors_read(array['a7a7a7a7-0000-4000-8000-000000000001']::uuid[]) $$::text,
  '42501'::char(5),
  null::text,
  'mark_client_errors_read is owner only'
);

reset role;

-- ---------- 15-17: المالك ----------

set local role authenticated;
set local request.jwt.claims = '{"sub":"c7c7c7c7-0000-4000-8000-000000000001"}';

select ok(
  (select count(*) from public.client_errors) > 100
  and not exists (select 1 from public.client_errors where shop_id <> '7b7b7b7b-1111-4111-8111-111111111111'),
  'owner reads the rows of their own shop only'
);

select is(
  public.mark_client_errors_read(array['a7a7a7a7-0000-4000-8000-000000000001']::uuid[]),
  1,
  'owner marks one row read'
);

select is(
  public.mark_client_errors_read(array['a7a7a7a7-0000-4000-8000-000000000001']::uuid[]),
  0,
  'marking the same row again changes nothing'
);

reset role;

-- ---------- 18-20: المسح الدوري ----------

insert into public.client_errors (id, device_code, shop_id, user_id, area, message, at, created_at)
values ('a7a7a7a7-0000-4000-8000-0000000000aa', 'dev-old', '7b7b7b7b-1111-4111-8111-111111111111',
        'c7c7c7c7-0000-4000-8000-000000000002', 'sale', 'old', now() - interval '40 days',
        now() - interval '40 days');

select is(public.purge_client_errors(30), 1, 'purge removes rows older than the window');
select is(
  (select count(*)::int from public.client_errors where id = 'a7a7a7a7-0000-4000-8000-0000000000aa'),
  0,
  'the old row is gone'
);

select throws_ok(
  $$ select public.purge_client_errors(0) $$::text,
  '22023'::char(5),
  null::text,
  'purge rejects a non-positive window'
);

-- ---------- 21-22: الأدوار ----------

select ok(
  has_function_privilege('cleanup_role', 'public.purge_client_errors(int)', 'execute')
  and not has_function_privilege('cleanup_role', 'public.submit_client_errors(jsonb)', 'execute')
  and not has_table_privilege('cleanup_role', 'public.client_errors', 'select')
  and not has_table_privilege('cleanup_role', 'public.client_errors', 'delete'),
  'cleanup_role executes purge only and reads no table'
);

select ok(
  not has_function_privilege('authenticated', 'public.purge_client_errors(int)', 'execute')
  and not has_function_privilege('anon', 'public.purge_client_errors(int)', 'execute'),
  'purge is not callable by anon or authenticated'
);

-- ---------- 23-24: السياسات ----------

select is(
  (select array_agg(policyname || ':' || cmd order by policyname)
   from pg_policies where schemaname = 'public' and tablename = 'client_errors'),
  array['client_errors_delete_owner:DELETE', 'client_errors_select_owner:SELECT']::text[],
  'client_errors has owner SELECT and DELETE policies only'
);

select ok(
  (select qual like '%is_shop_owner%' from pg_policies
    where schemaname = 'public' and tablename = 'client_errors'
      and policyname = 'client_errors_select_owner'),
  'the read policy is scoped to the shop owner'
);

select * from finish();
rollback;

-- بيانات الاختبار للـdrill: محل واحد، أعضاء، أصناف، عملاء، فاتورة مكتملة،
-- دفتر، سجل عمليات، وأخطاء عميل.
--
-- الهدف مش حجم البيانات، الهدف إن الجداول اللي فيها مفاتيح خارجية وقيود
-- وترايجرز تتحمّل بيانات حقيقية الشكل، فالمقارنة بعد الاستعادة معناها حاجة.

insert into auth.users (id, email, raw_user_meta_data) values
  ('11111111-1111-4111-8111-111111111111', 'owner@tally.test', '{"name":"عبده"}'::jsonb),
  ('22222222-2222-4222-8222-222222222222', 'cashier@tally.test', '{"name":"كاشير"}'::jsonb);

insert into auth.identities (id, user_id, provider, provider_id, identity_data) values
  ('11111111-aaaa-4111-8111-111111111111', '11111111-1111-4111-8111-111111111111', 'email',
   'owner@tally.test', '{"email":"owner@tally.test"}'::jsonb);

insert into public.shops (id, name, created_by) values
  ('aaaaaaaa-1111-4111-8111-111111111111', 'محل الاختبار', '11111111-1111-4111-8111-111111111111');

insert into public.shop_members (id, user_id, shop_id, display_name, role, active) values
  ('bbbbbbbb-1111-4111-8111-111111111111', '11111111-1111-4111-8111-111111111111',
   'aaaaaaaa-1111-4111-8111-111111111111', 'عبده', 'owner', true),
  ('bbbbbbbb-2222-4222-8222-222222222222', '22222222-2222-4222-8222-222222222222',
   'aaaaaaaa-1111-4111-8111-111111111111', 'كاشير', 'cashier', true);

insert into public.products (id, shop_id, name, unit, price, sort) values
  ('cccccccc-1111-4111-8111-111111111111', 'aaaaaaaa-1111-4111-8111-111111111111', 'فراخ كامل', 'kg', 12000, 1),
  ('cccccccc-2222-4222-8222-222222222222', 'aaaaaaaa-1111-4111-8111-111111111111', 'بانيه', 'kg', 15500, 2);

insert into public.customers (id, shop_id, name, phone, credit_limit) values
  ('dddddddd-1111-4111-8111-111111111111', 'aaaaaaaa-1111-4111-8111-111111111111', 'عميل نقدي', null, null),
  ('dddddddd-2222-4222-8222-222222222222', 'aaaaaaaa-1111-4111-8111-111111111111', 'عميل آجل', '01000000000', 100000);

insert into public.sales (id, shop_id, receipt_no, day_seq, opened_date, business_date, status,
                          customer_id, total, paid_cash, on_credit, finalized_at)
values
  ('eeeeeeee-1111-4111-8111-111111111111', 'aaaaaaaa-1111-4111-8111-111111111111',
   'dev1-261225-0001', 1, current_date, current_date, 'final',
   'dddddddd-2222-4222-8222-222222222222', 27500, 17500, 10000, now());

insert into public.sale_lines (id, shop_id, sale_id, product_id, name_snapshot, unit, qty,
                               original_price_snapshot, price_snapshot, line_total) values
  ('ffffffff-1111-4111-8111-111111111111', 'aaaaaaaa-1111-4111-8111-111111111111',
   'eeeeeeee-1111-4111-8111-111111111111', 'cccccccc-1111-4111-8111-111111111111',
   'فراخ كامل', 'kg', 1000, 12000, 12000, 12000),
  ('ffffffff-2222-4222-8222-222222222222', 'aaaaaaaa-1111-4111-8111-111111111111',
   'eeeeeeee-1111-4111-8111-111111111111', 'cccccccc-2222-4222-8222-222222222222',
   'بانيه', 'kg', 1000, 15500, 15500, 15500);

insert into public.customer_ledger (id, shop_id, customer_id, amount, reason, ref_id,
                                    business_date, at) values
  ('99999999-1111-4111-8111-111111111111', 'aaaaaaaa-1111-4111-8111-111111111111',
   'dddddddd-2222-4222-8222-222222222222', 10000, 'sale_credit',
   'eeeeeeee-1111-4111-8111-111111111111', current_date, now());

insert into public.entity_revisions (id, shop_id, entity_type, entity_id, rev, action, by, at) values
  ('88888888-1111-4111-8111-111111111111', 'aaaaaaaa-1111-4111-8111-111111111111',
   'product', 'cccccccc-1111-4111-8111-111111111111', 1, 'set_prices',
   '11111111-1111-4111-8111-111111111111', now());

insert into public.op_log (id, shop_id, at, by, kind, ref_type, ref_id, summary) values
  ('77777777-1111-4111-8111-111111111111', 'aaaaaaaa-1111-4111-8111-111111111111', now(),
   '22222222-2222-4222-8222-222222222222', 'sale_final', 'sale',
   'eeeeeeee-1111-4111-8111-111111111111', 'بيع ٢٧٫٥ جنيه');

insert into public.client_errors (id, device_code, shop_id, user_id, area, message, stack) values
  ('66666666-1111-4111-8111-111111111111', 'dev1', 'aaaaaaaa-1111-4111-8111-111111111111',
   '22222222-2222-4222-8222-222222222222', 'sales', 'خطأ تجريبي', 'at sale()');

select public.record_backup_run('success', 'tally-20261220T020000Z-abc1234-0123456789ab', null);

insert into public.service_pings (source, ok, detail) values ('supabase', true, 'seed');

insert into public.private_tokens (name, token_hash) values
  ('supabase', encode(sha256(convert_to('seed-ping-token', 'UTF8')), 'hex'));

-- المرحلة ٦ (التقارير والجرد): الترحيل الواحد (M1) — الكتلة المحجوزة 0070.
--
-- اللي في الملف ده، بالترتيب:
-- (1) أعمدة إلغاء المصروف: `voided_at`/`voided_by`/`void_reason`/`refund_amount`
--     وحدّ `refund_amount` (بند ٢ + ملحق البنود المفتوحة).
-- (2) أعمدة الجرد اللي الخطة بتحتاجها: `counted_at` و`count_digest` و`status`
--     و`lines_count` و`partial` و`supersedes_id` (بند ٢).
-- (3) جدول الإقرار `opening_zero_acks` بفهرسه الجزئي (بند ٢: «الجدول مش settings»).
-- (4) الـview الواحد `cash_flow` — مصدر الكاش الوحيد لكل تقرير (قسم ٢).
-- (5) قراءة المالك بس للجرد والإقرار (سياسة + grant)، والكتابة من البوابة.
-- (6) `validate_operation` و`execute_operation` و`apply_operation` بنسخة 0031
--     + نوعي المرحلة ٦: `record_stock_count` و`set_opening_zero_ack`.
--
-- قاعدة المستودع: مفيش تعديل على ترحيل قديم، فالدوال معادة بالكامل هنا.

-- ---------- (1) إلغاء المصروف: تاريخ وموقع ومبلغ رد ----------
alter table public.expenses add column if not exists voided_at timestamptz;
alter table public.expenses add column if not exists voided_by uuid;
alter table public.expenses add column if not exists void_reason text;
alter table public.expenses add column if not exists refund_amount integer not null default 0;

-- حدود مبلغ الرد: بين صفر ومبلغ المصروف نفسه. صفر معناها «اتلغى من غير رد».
alter table public.expenses drop constraint if exists expenses_refund_range;
alter table public.expenses
  add constraint expenses_refund_range check (refund_amount >= 0 and refund_amount <= amount);

-- ---------- (2) أعمدة الجرد ----------
alter table public.stock_counts add column if not exists counted_at timestamptz;
alter table public.stock_counts add column if not exists count_digest text;
alter table public.stock_counts add column if not exists status text not null default 'accepted';
alter table public.stock_counts add column if not exists lines_count integer not null default 0;
alter table public.stock_counts add column if not exists partial boolean not null default false;
alter table public.stock_counts add column if not exists supersedes_id uuid;
-- عدد الأصناف النشطة وقت العد: بيخلي «جرد ناقص: ١٢ من ٤٠ صنف» ممكنة على الشاشة
-- (مراجعة موحّدة، عالية-5).
alter table public.stock_counts add column if not exists active_products integer not null default 0;

-- صفوف قديمة (لو فيه): تاريخ العد = وقت التسجيل، عشان العمود يبقى not null.
update public.stock_counts set counted_at = at where counted_at is null;
alter table public.stock_counts alter column counted_at set not null;

alter table public.stock_counts drop constraint if exists stock_counts_status_check;
alter table public.stock_counts
  add constraint stock_counts_status_check
  check (status in ('accepted', 'rejected', 'pending_review'));

alter table public.stock_counts drop constraint if exists stock_counts_supersedes_fk;
alter table public.stock_counts
  add constraint stock_counts_supersedes_fk
  foreign key (supersedes_id) references public.stock_counts(id);

-- الترتيب الحاسم لاختيار الجرد المعتمد (قرار ٦): counted_at ثم created_at ثم id.
create index if not exists stock_counts_pick_idx
  on public.stock_counts (shop_id, target_month, status, counted_at desc, created_at desc, id desc);

-- ---------- (3) الإقرار: ختامي الشهر اللي قبله = صفر ----------
create table if not exists public.opening_zero_acks (
  id uuid primary key,
  shop_id uuid not null references public.shops(id),
  -- أول يوم في الشهر، والشهر هو اللي افتتاحيه بيبقى صفر.
  month date not null,
  supersedes_id uuid,
  superseded_by uuid,
  decided_at timestamptz not null default now(),
  decided_by uuid not null,
  constraint opening_zero_acks_month_first_day check (month = date_trunc('month', month)::date),
  -- الإقرار الجديد بيقفل القديم (`superseded_by`) قبل ما يتكتب هو نفسه — عشان
  -- الفهرس الجزئي يسمح بصف حي واحد بس. القيدين مؤجلين عشان الترتيب ده يعدّي.
  constraint opening_zero_acks_supersedes_fk
    foreign key (supersedes_id) references public.opening_zero_acks(id)
    deferrable initially deferred,
  constraint opening_zero_acks_superseded_by_fk
    foreign key (superseded_by) references public.opening_zero_acks(id)
    deferrable initially deferred
);

-- إقرار حي واحد لكل شهر: التصحيح بإقرار جديد بيملأ `superseded_by` في القديم.
create unique index if not exists opening_zero_acks_live_idx
  on public.opening_zero_acks (shop_id, month)
  where superseded_by is null;

-- ---------- (4) مصدر الكاش الواحد ----------
-- كل تقرير كاش بيقرا من هنا بس (قسم ٢). الإشارة `direction` والأنواع `kind`
-- زي خريطة الخطة، والمبلغ دايمًا موجب — الإشارة في العمود مش في الرقم.
--
-- فرق واحد عن نص الخطة، وهو اللي ملحق البنود المفتوحة طلبه صراحةً: صف المصروف
-- الأصلي بيتولّد دايمًا بتاريخ الدفع (حتى لو اتلغى)، وصف `expense_void` بيتولّد
-- بتاريخ الإلغاء بتوقيت القاهرة — بدل ما الصف الأصلي يختفي في شهر الإلغاء
-- فيكسر قرار ١٠ (الاستحقاق بالتاريخ التجاري والكاش في يوم الحركة).
create or replace view public.cash_flow
with (security_invoker = true)
as
-- مبيعات نقدية (المرحلة ٣): النقدي بس، ومفيش تحصيل هنا.
select p.shop_id,
       p.business_date,
       'sale_payment'::text as kind,
       'in'::text as direction,
       abs(p.amount) as amount,
       'sale_payments'::text as source_table,
       p.id as source_id,
       p.at
  from public.sale_payments p
 where p.kind in ('sale_cash', 'edit_extra')
union all
-- مردود بيع: فلوس راجعة للعميل.
select p.shop_id, p.business_date, 'refund', 'out', abs(p.amount),
       'sale_payments', p.id, p.at
  from public.sale_payments p
 where p.kind in ('edit_refund', 'void_refund')
union all
-- التحصيل: المصدر الوحيد للتحصيل هو دفتر العميل.
select l.shop_id, l.business_date, 'collection', 'in', abs(l.amount),
       'customer_ledger', l.id, l.at
  from public.customer_ledger l
 where l.reason = 'collection'
union all
select l.shop_id, l.business_date, 'collection_void', 'out', abs(l.amount),
       'customer_ledger', l.id, l.at
  from public.customer_ledger l
 where l.reason = 'collection_void'
union all
-- دفعة مورد: دفتر المورد (مفيش جدول supplier_payments في المخطط الأساسي).
select l.shop_id, l.business_date, 'supplier_payment', 'out', abs(l.amount),
       'supplier_ledger', l.id, l.at
  from public.supplier_ledger l
 where l.reason = 'payment'
union all
select l.shop_id, l.business_date, 'supplier_payment_void', 'in', abs(l.amount),
       'supplier_ledger', l.id, l.at
  from public.supplier_ledger l
 where l.reason = 'payment_void'
union all
-- المصروف: الصف الأصلي دايمًا بتاريخ الدفع، ملغي أو مش ملغي.
select e.shop_id, e.business_date, 'expense', 'out', e.amount,
       'expenses', e.id, e.at
  from public.expenses e
union all
-- رد مبلغ المصروف: يوم الإلغاء بتوقيت القاهرة، والصف الموجب الوحيد اللي الإلغاء بيولّده.
select e.shop_id,
       (e.voided_at at time zone 'Africa/Cairo')::date,
       'expense_void', 'in', e.refund_amount,
       'expenses', e.id, e.voided_at
  from public.expenses e
 where e.voided_at is not null and e.refund_amount > 0;

-- ---------- (5) القراءة: المالك بس ----------
-- الجرد والإقرار قرار مالك (بند ٢): الكاشير ما بيشوفش صف واحد، لا من
-- PostgREST ولا من الاستريم. الكتابة كلها من `apply_operation`.
grant select on public.stock_counts, public.stock_count_lines to authenticated;
grant select on public.opening_zero_acks to authenticated;
grant select on public.cash_flow to authenticated;

drop policy if exists stock_counts_select on public.stock_counts;
create policy stock_counts_select on public.stock_counts
  for select to authenticated
  using (public.is_shop_owner(shop_id));

drop policy if exists stock_count_lines_select on public.stock_count_lines;
create policy stock_count_lines_select on public.stock_count_lines
  for select to authenticated
  using (public.is_shop_owner(shop_id));

drop policy if exists opening_zero_acks_select on public.opening_zero_acks;
create policy opening_zero_acks_select on public.opening_zero_acks
  for select to authenticated
  using (public.is_shop_owner(shop_id));

-- RLS مفعّل ومفروض على الجداول الجديدة زي الـ25 في 0001 (اختبار `permissions.sql`
-- بيفشل لو جدول public من غير RLS). والـview مالوش RLS: أمانه من
-- `security_invoker` + سياسات الجداول اللي تحته.
alter table public.stock_counts enable row level security;
alter table public.stock_counts force row level security;
alter table public.stock_count_lines enable row level security;
alter table public.stock_count_lines force row level security;
alter table public.opening_zero_acks enable row level security;
alter table public.opening_zero_acks force row level security;

-- صلاحيات Supabase الافتراضية بتدي anon/authenticated كل حاجة على أي جدول جديد.
-- بنشيلها ونرجّع SELECT بس — نفس قاعدة 0030 (الكتابة من البوابة، deny by default).
revoke all on public.stock_counts from anon, authenticated;
revoke all on public.stock_count_lines from anon, authenticated;
revoke all on public.opening_zero_acks from anon, authenticated;
revoke all on public.cash_flow from anon, authenticated;
grant select on public.stock_counts to authenticated;
grant select on public.stock_count_lines to authenticated;
grant select on public.opening_zero_acks to authenticated;
grant select on public.cash_flow to authenticated;

-- ---------- (6) العقد: نوعي المرحلة ٦ فوق نسخة 0031 + 0033 ----------
-- `apply_operation` الحالية هي نسخة 0033 (اللي بتتعامل مع `cancel_opening_balance`).
-- بنحتفظ بيها باسم `apply_operation_0033` وبنسخة 0031 المعدّلة بتاعتنا بتحوّل
-- النوع ده عليها — فمسار إلغاء الرصيد الافتتاحي ما بيتكسرش.
-- إعادة التسمية idempotent: إعادة تطبيق الترحيل على قاعدة فيها النسخة
-- الاحتياطية كانت بتفشل بـ`duplicate_function` (مراجعة موحّدة، عالية-1).
do $$
begin
  if to_regprocedure('public.apply_operation_0033(jsonb)') is null then
    alter function public.apply_operation(jsonb) rename to apply_operation_0033;
  end if;
end $$;
revoke all on function public.apply_operation_0033(jsonb) from public;
revoke all on function public.apply_operation_0033(jsonb) from anon, authenticated;

-- التحقق مصدر واحد (`validate_operation`) زي 0029/0031، والتنفيذ كذلك،
-- و`apply_operation` نسخة 0031 + النوعين. مفيش شرط تحقق في مكان تاني.
--
-- أسماء النسخ هنا `_0070` عشان الدمج: 0048 خد `validate_operation` بخمس
-- وسايب، و0076 عمل موزّع بنفس الاسم. لو 0070 ساب نسخة بأربع وسايط كان بقى
-- فيه overload غامض وكل نداء بأربع وسايط بيرمي "is not unique". الموزّع في
-- 0076 هو اللي بينادي النسخ دي لأنواع المرحلة 6.

create or replace function public.validate_operation_0070(
  p_shop uuid, p_role text, p_kind text, p_payload jsonb
)
returns text
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_action text := p_payload->>'action';
  v_key text := p_payload->>'key';
  v_code text := p_payload->>'device_code';
  v_name text := p_payload->>'name';
  v_member_id uuid;
  v_product_id uuid;
  v_customer_id uuid;
  v_allowed_keys text[];
  v_extra text;
  v_items jsonb;
  v_item jsonb;
  v_total int;
  v_date date;
  v_phone text;
  v_count_id uuid;
  v_counted_at timestamptz;
  v_lines_txt text;
  v_digest_calc text;
  v_month date;
  v_shop_month text;
  v_current_month text;
  v_sup uuid;
  v_lines_count int;
begin
  if p_kind is null then
    return 'missing_kind';
  end if;
  if p_kind not in (
    -- المرحلة 1 (إدارية)
    'set_cashier_permission', 'register_device', 'rename_device', 'update_setting',
    'set_member_log_access',
    -- المرحلة 2 (بند 1)
    'create_product', 'update_product', 'set_product_active', 'reorder_products', 'set_prices',
    'create_customer', 'update_customer', 'set_customer_active', 'set_credit_limit',
    'record_opening_balance',
    -- المرحلة 6 (بند 2)
    'record_stock_count', 'set_opening_zero_ack'
  ) then
    return 'unknown_kind';
  end if;

  -- الصلاحيات والإعدادات وسجل العمليات والرصيد الافتتاحي للمالك بس.
  if p_kind in ('set_cashier_permission', 'update_setting', 'set_member_log_access',
                'record_opening_balance', 'record_stock_count', 'set_opening_zero_ack')
     and p_role is distinct from 'owner' then
    return 'owner_only';
  end if;

  -- الأنواع اللي بتفتح بصلاحية كاشير (بند 1): إدارة الأصناف مقفولة، الأسعار
  -- وإضافة العميل مفتوحين، وحد الدين مقفول افتراضيًا.
  if p_kind in ('create_product', 'update_product', 'set_product_active', 'reorder_products') then
    if not public.has_cashier_permission(p_shop, p_role, 'manage_products') then
      return 'permission_denied';
    end if;
  elsif p_kind = 'set_prices' then
    if not public.has_cashier_permission(p_shop, p_role, 'daily_prices') then
      return 'permission_denied';
    end if;
  elsif p_kind in ('create_customer', 'update_customer', 'set_customer_active') then
    if not public.has_cashier_permission(p_shop, p_role, 'add_customer') then
      return 'permission_denied';
    end if;
  elsif p_kind = 'set_credit_limit' then
    if not public.has_cashier_permission(p_shop, p_role, 'set_credit_limit') then
      return 'permission_denied';
    end if;
  end if;

  -- سقف الحمولة: 32KB (دفعة أسعار لـ200 صنف بتدخل فيه بمساحة).
  if octet_length(p_payload::text) > 32768 then
    return 'bad_payload';
  end if;

  -- `credit_limit` مش بييجي في إنشاء/تعديل العميل خالص (بند 1): ليه نوع لوحده.
  if p_kind in ('create_customer', 'update_customer') and p_payload ? 'credit_limit' then
    return 'credit_limit_not_allowed';
  end if;

  -- مفاتيح مغلقة: أي مفتاح مش في قايمة النوع = bad_payload.
  v_allowed_keys := array['op_id', 'kind', 'performed_at'] || case p_kind
    when 'create_product' then array['name', 'unit', 'price', 'sort']
    when 'update_product' then array['product_id', 'name', 'unit', 'sort']
    when 'set_product_active' then array['product_id', 'active']
    when 'reorder_products' then array['items']
    when 'set_prices' then array['items']
    when 'create_customer' then array['name', 'phone', 'note']
    when 'update_customer' then array['customer_id', 'name', 'phone', 'note']
    when 'set_customer_active' then array['customer_id', 'active']
    when 'set_credit_limit' then array['customer_id', 'credit_limit', 'base_credit_limit']
    when 'record_opening_balance' then array['customer_id', 'amount', 'business_date', 'note']
    when 'set_cashier_permission' then array['action', 'allowed']
    when 'set_member_log_access' then array['member_id', 'allowed']
    when 'register_device' then array['device_code', 'name']
    when 'rename_device' then array['device_code', 'name']
    when 'update_setting' then array['key', 'value']
    when 'record_stock_count' then array['stock_count_id', 'target_month', 'counted_at',
      'live_heads', 'live_grams', 'live_value', 'count_digest', 'lines', 'note', 'supersedes_id']
    when 'set_opening_zero_ack' then array['month', 'supersedes_id']
  end;
  select string_agg(k, ',' order by k) into v_extra
  from jsonb_object_keys(p_payload) k
  where k <> all (v_allowed_keys);
  if v_extra is not null then
    return 'bad_payload';
  end if;

  if p_kind = 'set_cashier_permission' then
    if v_action is null or v_action = '' then
      return 'missing_action';
    end if;
    if not exists (
      select 1 from public.cashier_permissions p
      where p.shop_id = p_shop and p.action = v_action
    ) then
      return 'unknown_action';
    end if;
    if not (p_payload ? 'allowed') or jsonb_typeof(p_payload->'allowed') <> 'boolean' then
      return 'bad_allowed';
    end if;
  elsif p_kind = 'set_member_log_access' then
    if not (p_payload ? 'allowed') or jsonb_typeof(p_payload->'allowed') <> 'boolean' then
      return 'bad_allowed';
    end if;
    begin
      v_member_id := (p_payload->>'member_id')::uuid;
    exception when others then
      v_member_id := null;
    end;
    if v_member_id is null then
      return 'bad_member';
    end if;
    if not exists (
      select 1 from public.shop_members m
      where m.id = v_member_id
        and m.shop_id = p_shop
        and m.role = 'cashier'
        and m.active
        and m.removed_at is null
    ) then
      return 'member_not_found';
    end if;
  elsif p_kind in ('register_device', 'rename_device') then
    if v_code is null or v_code = '' or v_name is null or btrim(v_name) = '' then
      return 'bad_device';
    end if;
    if v_code !~ '^[A-Z][1-9][0-9]{0,2}$' then
      return 'bad_device_code';
    end if;
    if char_length(btrim(v_name)) > 40 then
      return 'device_name_too_long';
    end if;
  elsif p_kind = 'update_setting' then
    if v_key is null or v_key = ''
       or v_key not in ('shop_name', 'currency', 'receipt_footer', 'tax_rate',
                        'printer_name', 'printer_width', 'low_stock_threshold') then
      return 'bad_setting';
    end if;
    if p_payload->'value' is null or jsonb_typeof(p_payload->'value') <> 'object'
       or octet_length((p_payload->'value')::text) > 4096 then
      return 'bad_setting_value';
    end if;
  end if;

  -- ---------- المرحلة 2: الأصناف ----------
  if p_kind in ('create_product', 'update_product') then
    if p_kind = 'update_product' then
      begin
        v_product_id := (p_payload->>'product_id')::uuid;
      exception when others then
        v_product_id := null;
      end;
      if v_product_id is null or not exists (
        select 1 from public.products p where p.id = v_product_id and p.shop_id = p_shop
      ) then
        return 'bad_payload';
      end if;
      if not (p_payload ? 'name' or p_payload ? 'unit' or p_payload ? 'sort') then
        return 'bad_payload';
      end if;
    end if;
    -- المفتاح الغايب مش «قيمة غلط»: jsonb_typeof(NULL) بيرجع NULL فكل الفحوص
    -- اللي بعده بتعدي، والـINSERT بعدها بيرمي استثناء والعملية تتعلق في المراجعة
    -- بـserver_error (مراجعة ميوز 1، عالي-3).
    if p_kind = 'create_product' and not (p_payload ? 'name') then
      return 'bad_payload';
    end if;
    if p_payload ? 'name' then
      if jsonb_typeof(p_payload->'name') <> 'string'
         or char_length(btrim(p_payload->>'name')) = 0
         or char_length(btrim(p_payload->>'name')) > 80 then
        return 'bad_payload';
      end if;
    elsif p_kind = 'create_product' then
      return 'bad_payload';
    end if;
    if p_payload ? 'unit' then
      if p_payload->>'unit' is null or p_payload->>'unit' not in ('kg', 'piece', 'head') then
        return 'bad_payload';
      end if;
      -- الوحدة بتتقفل لو الصنف دخل أي حركة (بند 1)، حتى لو الفاتورة اتلغت.
      if p_kind = 'update_product'
         and exists (select 1 from public.products p
                     where p.id = v_product_id and p.unit is distinct from (p_payload->>'unit'))
         and public.product_unit_locked(p_shop, v_product_id) then
        return 'unit_locked';
      end if;
    elsif p_kind = 'create_product' then
      return 'bad_payload';
    end if;
    if p_payload ? 'price' then
      if not public.is_valid_piastres(p_payload->'price', 1, 10000000) then
        return 'bad_price';
      end if;
    end if;
    if p_payload ? 'sort' then
      if not public.is_valid_piastres(p_payload->'sort', 0, 9999) then
        return 'bad_payload';
      end if;
    end if;
  elsif p_kind = 'set_product_active' then
    begin
      v_product_id := (p_payload->>'product_id')::uuid;
    exception when others then
      v_product_id := null;
    end;
    if v_product_id is null or not exists (
      select 1 from public.products p where p.id = v_product_id and p.shop_id = p_shop
    ) then
      return 'bad_payload';
    end if;
    if not (p_payload ? 'active') or jsonb_typeof(p_payload->'active') <> 'boolean' then
      return 'bad_payload';
    end if;
  elsif p_kind = 'reorder_products' then
    v_items := p_payload->'items';
    if v_items is null or jsonb_typeof(v_items) <> 'array' then
      return 'bad_payload';
    end if;
    v_total := jsonb_array_length(v_items);
    if v_total < 1 or v_total > 200 then
      return 'bad_payload';
    end if;
    for v_item in select * from jsonb_array_elements(v_items) loop
      if jsonb_typeof(v_item) <> 'object'
         or (select count(*) from jsonb_object_keys(v_item)) <> 2
         or not (v_item ? 'product_id' and v_item ? 'sort') then
        return 'bad_payload';
      end if;
      begin
        v_product_id := (v_item->>'product_id')::uuid;
      exception when others then
        v_product_id := null;
      end;
      if v_product_id is null or not exists (
        select 1 from public.products p where p.id = v_product_id and p.shop_id = p_shop
      ) then
        return 'bad_payload';
      end if;
      if not public.is_valid_piastres(v_item->'sort', 0, 9999) then
        return 'bad_payload';
      end if;
    end loop;
  elsif p_kind = 'set_prices' then
    v_items := p_payload->'items';
    if v_items is null or jsonb_typeof(v_items) <> 'array' then
      return 'bad_payload';
    end if;
    v_total := jsonb_array_length(v_items);
    if v_total < 1 or v_total > 200 then
      return 'bad_payload';
    end if;
    for v_item in select * from jsonb_array_elements(v_items) loop
      -- مفاتيح الصنف في الدفعة: المنتج والسعر الجديد والسعر اللي الجهاز شافه بس.
      if jsonb_typeof(v_item) <> 'object'
         or (select count(*) from jsonb_object_keys(v_item)) <> 3
         or not (v_item ? 'product_id' and v_item ? 'price' and v_item ? 'base_price') then
        return 'bad_payload';
      end if;
      begin
        v_product_id := (v_item->>'product_id')::uuid;
      exception when others then
        v_product_id := null;
      end;
      if v_product_id is null or not exists (
        select 1 from public.products p where p.id = v_product_id and p.shop_id = p_shop
      ) then
        return 'bad_payload';
      end if;
      if not public.is_valid_piastres(v_item->'price', 1, 10000000) then
        return 'bad_price';
      end if;
      -- base_price = السعر اللي الجهاز شافه (0 = صنف لسه من غير سعر).
      if not public.is_valid_piastres(v_item->'base_price', 0, 10000000) then
        return 'bad_payload';
      end if;
    end loop;
  elsif p_kind = 'create_customer' then
    if not (p_payload ? 'name') or jsonb_typeof(p_payload->'name') <> 'string'
       or char_length(btrim(p_payload->>'name')) = 0
       or char_length(btrim(p_payload->>'name')) > 80 then
      return 'bad_payload';
    end if;
    if p_payload ? 'phone' and jsonb_typeof(p_payload->'phone') <> 'null' then
      v_phone := btrim(p_payload->>'phone');
      if v_phone is null or char_length(v_phone) < 3 or char_length(v_phone) > 32
         or v_phone !~ '^[0-9+][0-9 +()-]*$' then
        return 'bad_payload';
      end if;
    end if;
    if p_payload ? 'note' and jsonb_typeof(p_payload->'note') <> 'null'
       and char_length(btrim(p_payload->>'note')) > 500 then
      return 'bad_payload';
    end if;
  elsif p_kind = 'update_customer' then
    begin
      v_customer_id := (p_payload->>'customer_id')::uuid;
    exception when others then
      v_customer_id := null;
    end;
    if v_customer_id is null or not exists (
      select 1 from public.customers c where c.id = v_customer_id and c.shop_id = p_shop
    ) then
      return 'bad_payload';
    end if;
    if not (p_payload ? 'name' or p_payload ? 'phone' or p_payload ? 'note') then
      return 'bad_payload';
    end if;
    -- الاسم مش بيقبل null (عمود not null)؛ الهاتف والملاحظة null معناه «اشيلها».
    if p_payload ? 'name' then
      if jsonb_typeof(p_payload->'name') <> 'string'
         or char_length(btrim(p_payload->>'name')) = 0
         or char_length(btrim(p_payload->>'name')) > 80 then
        return 'bad_payload';
      end if;
    end if;
    if p_payload ? 'phone' and jsonb_typeof(p_payload->'phone') <> 'null' then
      v_phone := btrim(p_payload->>'phone');
      if v_phone is null or char_length(v_phone) < 3 or char_length(v_phone) > 32
         or v_phone !~ '^[0-9+][0-9 +()-]*$' then
        return 'bad_payload';
      end if;
    end if;
    if p_payload ? 'note' and jsonb_typeof(p_payload->'note') <> 'null'
       and char_length(btrim(p_payload->>'note')) > 500 then
      return 'bad_payload';
    end if;
  elsif p_kind = 'set_customer_active' then
    begin
      v_customer_id := (p_payload->>'customer_id')::uuid;
    exception when others then
      v_customer_id := null;
    end;
    if v_customer_id is null or not exists (
      select 1 from public.customers c where c.id = v_customer_id and c.shop_id = p_shop
    ) then
      return 'bad_payload';
    end if;
    if not (p_payload ? 'active') or jsonb_typeof(p_payload->'active') <> 'boolean' then
      return 'bad_payload';
    end if;
  elsif p_kind = 'set_credit_limit' then
    begin
      v_customer_id := (p_payload->>'customer_id')::uuid;
    exception when others then
      v_customer_id := null;
    end;
    if v_customer_id is null or not exists (
      select 1 from public.customers c where c.id = v_customer_id and c.shop_id = p_shop
    ) then
      return 'bad_payload';
    end if;
    -- الحد الحالي إلزامي صراحةً: غياب أي من المفتاحين = bad_payload، والقيمة
    -- null معناها «شيل الحد» و0 معناها «تنبيه من أول جنيه» (بند 1).
    if not (p_payload ? 'credit_limit' and p_payload ? 'base_credit_limit') then
      return 'bad_payload';
    end if;
    if jsonb_typeof(p_payload->'credit_limit') <> 'null'
       and not public.is_valid_piastres(p_payload->'credit_limit', 0, 100000000) then
      return 'bad_payload';
    end if;
    if jsonb_typeof(p_payload->'base_credit_limit') <> 'null'
       and not public.is_valid_piastres(p_payload->'base_credit_limit', 0, 100000000) then
      return 'bad_payload';
    end if;
  elsif p_kind = 'record_opening_balance' then
    begin
      v_customer_id := (p_payload->>'customer_id')::uuid;
    exception when others then
      v_customer_id := null;
    end;
    if v_customer_id is null or not exists (
      select 1 from public.customers c where c.id = v_customer_id and c.shop_id = p_shop
    ) then
      return 'bad_payload';
    end if;
    -- قيد افتتاحي واحد لكل عميل: التاني بيضاعف الدين بصمت.
    if exists (
      select 1 from public.customer_ledger l
      where l.customer_id = v_customer_id and l.reason = 'opening_balance'
    ) then
      return 'opening_balance_exists';
    end if;
    if not public.is_valid_signed_piastres(p_payload->'amount', 100000000) then
      return 'bad_payload';
    end if;
    -- صفر مرفوض: قيد افتتاحي بقيمة صفر مش قيد. الفحص منفصل عشان التحويل
    -- ما يتمش على قيمة مش رقم (الـOR في SQL مش مضمون الترتيب).
    if (p_payload->>'amount')::bigint = 0 then
      return 'bad_payload';
    end if;
    if p_payload ? 'business_date' then
      if jsonb_typeof(p_payload->'business_date') <> 'string'
         or (p_payload->>'business_date') !~ '^\d{4}-\d{2}-\d{2}$' then
        return 'bad_payload';
      end if;
      begin
        v_date := (p_payload->>'business_date')::date;
      exception when others then
        return 'bad_payload';
      end;
    end if;
    if p_payload ? 'note' and jsonb_typeof(p_payload->'note') <> 'null'
       and char_length(btrim(p_payload->>'note')) > 500 then
      return 'bad_payload';
    end if;
  end if;

  -- ---------- المرحلة 6: الجرد والإقرار (بند 2) ----------
  if p_kind = 'record_stock_count' then
    begin
      v_count_id := (p_payload->>'stock_count_id')::uuid;
    exception when others then
      v_count_id := null;
    end;
    if v_count_id is null then
      return 'bad_payload';
    end if;
    -- نفس المعرّف في محل تاني = تصادم معرّفات، مش إعادة إرسال.
    if exists (select 1 from public.stock_counts c
                where c.id = v_count_id and c.shop_id <> p_shop) then
      return 'bad_payload';
    end if;
    -- نفس المعرّف بنفس البصمة = نجاح idempotent؛ ببصمة مختلفة = تعارض.
    if exists (select 1 from public.stock_counts c
                where c.id = v_count_id and c.shop_id = p_shop
                  and c.count_digest is distinct from (p_payload->>'count_digest')) then
      return 'stock_count_conflict';
    end if;
    if p_payload->>'target_month' is null
       or (p_payload->>'target_month') !~ '^[0-9]{4}-(0[1-9]|1[0-2])$' then
      return 'bad_payload';
    end if;
    select to_char(s.created_at at time zone 'Africa/Cairo', 'YYYY-MM')
      into v_shop_month
      from public.shops s
     where s.id = p_shop;
    v_current_month := to_char((now() at time zone 'Africa/Cairo'), 'YYYY-MM');
    if p_payload->>'target_month' < v_shop_month then
      return 'month_out_of_range';
    end if;
    if p_payload->>'target_month' > v_current_month then
      return 'month_in_future';
    end if;
    -- counted_at: مش مستقبلي، وفي آخر 24 شهر.
    if p_payload->>'counted_at' is null then
      return 'bad_payload';
    end if;
    begin
      v_counted_at := (p_payload->>'counted_at')::timestamptz;
    exception when others then
      return 'bad_payload';
    end;
    if v_counted_at > now() or v_counted_at < now() - interval '24 months' then
      return 'bad_payload';
    end if;
    if not public.is_valid_piastres(p_payload->'live_heads', 0, 100000)
       or not public.is_valid_piastres(p_payload->'live_grams', 0, 1000000000)
       or not public.is_valid_piastres(p_payload->'live_value', 0, 2147483647) then
      return 'bad_payload';
    end if;
    -- رؤوس/وزن من غير قيمة = صفر، وقيمة من غيرهم = صفر؛ والاتنين مستقلين عن بعض.
    if ((p_payload->>'live_heads')::bigint = 0 and (p_payload->>'live_grams')::bigint = 0)
       <> ((p_payload->>'live_value')::bigint = 0) then
      return 'bad_payload';
    end if;
    -- المفتاح الغايب مش «قيمة غلط»: `jsonb_typeof(NULL)` بـNULL، والمقارنة
    -- `NULL <> 'array'` بـNULL، فالفحص كان بيعدّي والجرد بيتسجل بسطور صفرية
    -- (مراجعة موحّدة، حرجة-4).
    if not (p_payload ? 'lines')
       or jsonb_typeof(p_payload->'lines') <> 'array'
       or jsonb_array_length(p_payload->'lines') > 200 then
      return 'bad_payload';
    end if;
    if not (p_payload ? 'live_heads') or not (p_payload ? 'live_grams')
       or not (p_payload ? 'live_value') then
      return 'bad_payload';
    end if;
    -- كل سطر: مفاتيح مغلقة (product_id, qty, value) بس.
    if exists (
      select 1 from jsonb_array_elements(p_payload->'lines') l
      where jsonb_typeof(l) <> 'object'
         or (select count(*) from jsonb_object_keys(l) k
              where k not in ('product_id', 'qty', 'value')) > 0
    ) then
      return 'bad_payload';
    end if;
    if exists (
      select 1 from jsonb_array_elements(p_payload->'lines') l
      where not public.is_valid_piastres(l->'qty', 0, 1000000)
         or not public.is_valid_piastres(l->'value', 0, 1000000000)
    ) then
      return 'bad_payload';
    end if;
    if exists (
      select 1 from jsonb_array_elements(p_payload->'lines') l
      where (l->>'product_id') is null
         or (l->>'product_id') !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
    ) then
      return 'bad_payload';
    end if;
    -- الصنف لازم يكون في نفس المحل؛ غير النشط مسموح (الجرد بيقيس الموجود).
    if exists (
      select 1 from jsonb_array_elements(p_payload->'lines') l
      where not exists (
        select 1 from public.products pr
         where pr.id = (l->>'product_id')::uuid and pr.shop_id = p_shop
      )
    ) then
      return 'product_not_in_shop';
    end if;
    select count(*) into v_lines_count from jsonb_array_elements(p_payload->'lines') l;
    -- نفس الصنف بحروف كبيرة وصغيرة كان بيعدّي كسطرين (regex بيقبل A-F).
    if (select count(distinct lower(l->>'product_id'))
          from jsonb_array_elements(p_payload->'lines') l) <> v_lines_count then
      return 'bad_payload';
    end if;
    -- البصمة: السيرفر بيعيد حسابها من الحمولة ويقارنها. أي اختلاف = رفض.
    if p_payload->>'count_digest' is null
       or (p_payload->>'count_digest') !~ '^[0-9a-f]{64}$' then
      return 'bad_payload';
    end if;
    -- الترتيب `COLLATE "C"` بايت-ببايت: ترتيب `en_US.UTF-8` بيختلف عن ترتيب
    -- JS فيطلع `digest_mismatch` من غير سبب (مراجعة موحّدة، عالية-4).
    select coalesce(string_agg(lower(l->>'product_id') || '|' || (l->>'qty') || '|' || (l->>'value'),
                               E'\n' order by lower(l->>'product_id') collate "C"), '')
      into v_lines_txt
      from jsonb_array_elements(p_payload->'lines') l;
    v_digest_calc := encode(sha256(convert_to(
      (p_payload->>'target_month') || '|' || (p_payload->>'counted_at') || '|'
      || (p_payload->>'live_heads') || '|' || (p_payload->>'live_grams') || '|'
      || (p_payload->>'live_value') || '|' || v_lines_txt, 'UTF8')), 'hex');
    if v_digest_calc <> (p_payload->>'count_digest') then
      return 'digest_mismatch';
    end if;
    if p_payload ? 'supersedes_id' and jsonb_typeof(p_payload->'supersedes_id') <> 'null' then
      begin
        v_sup := (p_payload->>'supersedes_id')::uuid;
      exception when others then
        return 'bad_payload';
      end;
      if not exists (select 1 from public.stock_counts c
                      where c.id = v_sup and c.shop_id = p_shop
                        and c.target_month = p_payload->>'target_month') then
        return 'bad_payload';
      end if;
    end if;
    -- تاريخ العد: ≤ النهاردة وفي آخر 24 شهر بس (بند 2). ربطه بالشهر المستهدف
    -- كان منعًا صارمًا ما نصّش عليه القرار، والخطة اختارت تحذير قبل الحفظ بدل
    -- المنع (بند 3 وقرار 9) — فالمدى هنا هو مدى الخطة، والتحذير على الشاشة.
    -- سقف الإجمالي: كل سطر جوه حدوده والمجموع ممكن يعدّي سقف العمود `integer`.
    if (p_payload->>'live_value')::bigint
       + (select coalesce(sum((l->>'value')::bigint), 0)
            from jsonb_array_elements(p_payload->'lines') l) > 2147483647 then
      return 'bad_payload';
    end if;
    if p_payload ? 'note' and jsonb_typeof(p_payload->'note') <> 'null'
       and char_length(btrim(p_payload->>'note')) > 500 then
      return 'bad_payload';
    end if;
  elsif p_kind = 'set_opening_zero_ack' then
    if p_payload->>'month' is null
       or (p_payload->>'month') !~ '^[0-9]{4}-(0[1-9]|1[0-2])$' then
      return 'bad_payload';
    end if;
    v_month := ((p_payload->>'month') || '-01')::date;
    -- الإقرار لشهر سابق بس: الجاري بيتحسب لايف (قرار 5).
    if v_month >= date_trunc('month', (now() at time zone 'Africa/Cairo')::date) then
      return 'ack_not_past';
    end if;
    -- ولا لشهر أقدم من بداية المحل: إقرار لـ1999-01 كان بيعدّي (عالية-2).
    select to_char(s.created_at at time zone 'Africa/Cairo', 'YYYY-MM')
      into v_shop_month
      from public.shops s
     where s.id = p_shop;
    if to_char(v_month, 'YYYY-MM') < v_shop_month then
      return 'month_out_of_range';
    end if;
    v_sup := null;
    if p_payload ? 'supersedes_id' and jsonb_typeof(p_payload->'supersedes_id') <> 'null' then
      begin
        v_sup := (p_payload->>'supersedes_id')::uuid;
      exception when others then
        return 'bad_payload';
      end;
      -- اللي بيتستبدل لازم يكون رأس السلسلة الحية، مش إقرار اتستبدل قبل كده.
      if not exists (select 1 from public.opening_zero_acks a
                      where a.id = v_sup and a.shop_id = p_shop and a.month = v_month
                        and a.superseded_by is null) then
        return 'bad_payload';
      end if;
    end if;
    -- الشهر اللي قبله له جرد معتمد: ختاميه الحقيقي معروف، فالإقرار بيكذّب على رقم.
    if exists (select 1 from public.stock_counts c
                where c.shop_id = p_shop and c.status = 'accepted'
                  and c.target_month = to_char(v_month - interval '1 month', 'YYYY-MM')) then
      return 'ack_conflicts_count';
    end if;
    -- إقرار حي موجود لنفس الشهر ومش هو اللي بيتستبدل = تكرار.
    if exists (select 1 from public.opening_zero_acks a
                where a.shop_id = p_shop and a.month = v_month
                  and a.superseded_by is null and a.id is distinct from v_sup) then
      return 'ack_exists';
    end if;
  end if;

  return null;
end;
$$;

revoke all on function public.validate_operation_0070(uuid, text, text, jsonb) from public;
revoke all on function public.validate_operation_0070(uuid, text, text, jsonb)
  from anon, authenticated;

create or replace function public.execute_operation_0070(
  p_shop uuid, p_user uuid, p_role text, p_kind text, p_payload jsonb, p_op_id uuid
)
returns int
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_rows int := 0;
  v_changed int := 0;
  v_total int := 0;
  v_entity uuid;
  v_before jsonb;
  v_after jsonb;
  v_summary text;
  v_scope text;
  v_ref_type text;
  v_ref_id uuid;
  v_flags jsonb := '{}'::jsonb;
  v_items jsonb;
  v_item jsonb;
  v_out jsonb := '[]'::jsonb;
  v_allowed boolean;
  v_member_id uuid;
  v_member public.shop_members%rowtype;
  v_product public.products%rowtype;
  v_customer public.customers%rowtype;
  v_ledger_id uuid;
  v_amount int;
  v_price int;
  v_sort int;
  v_action text := p_payload->>'action';
  v_key text := p_payload->>'key';
  v_code text := p_payload->>'device_code';
  v_name text := p_payload->>'name';
  v_count_id uuid;
  v_counted_at timestamptz;
  v_lines_count int;
  v_active_products int;
  v_total_value int;
  v_month date;
  v_ack_id uuid;
begin
  -- أنواع المرحلة 2 بتلمس كتالوج المحل: قفل واحد للمحل بيمنع تعارضين متزامنين
  -- على نفس الأسعار/الترتيب. القفل قبل أقفال الكيانات عشان الترتيب ثابت.
  if p_kind in ('create_product', 'update_product', 'set_product_active', 'reorder_products',
                'set_prices', 'create_customer', 'update_customer', 'set_customer_active',
                'set_credit_limit', 'record_opening_balance') then
    perform pg_advisory_xact_lock(hashtext('catalog:' || p_shop::text));
  end if;

  -- الجرد بيقفل المحل على مفتاحه الخاص: جردين متزامنين لنفس الشهر ما يكتبوش
  -- نفس `supersedes_id` ولا نفس البصمة في نفس اللحظة.
  if p_kind in ('record_stock_count', 'set_opening_zero_ack') then
    perform pg_advisory_xact_lock(hashtext('stock:' || p_shop::text));
  end if;

  -- ---------- الأنواع الإدارية (المرحلة 1) ----------
  if p_kind in ('set_cashier_permission', 'set_member_log_access') then
    v_allowed := (p_payload->'allowed')::boolean;
  end if;
  if p_kind = 'set_member_log_access' then
    v_member_id := (p_payload->>'member_id')::uuid;
    select * into v_member
    from public.shop_members m
    where m.id = v_member_id
      and m.shop_id = p_shop
      and m.role = 'cashier'
      and m.active
      and m.removed_at is null;
  end if;

  if p_kind = 'set_cashier_permission' then
    update public.cashier_permissions p
    set allowed = v_allowed, updated_at = now(), updated_by = p_user
    where p.shop_id = p_shop and p.action = v_action;
    get diagnostics v_rows = row_count;
    v_summary := 'تعديل صلاحية: ' || v_action || ' = ' || v_allowed::text;
    v_ref_type := p_kind;
    v_ref_id := p_op_id;
    v_scope := 'owner';
  elsif p_kind = 'set_member_log_access' then
    update public.shop_members m
    set can_view_all_logs = v_allowed
    where m.id = v_member.id
      and m.shop_id = p_shop
      and m.role = 'cashier'
      and m.active
      and m.removed_at is null;
    get diagnostics v_rows = row_count;
    v_summary := 'صلاحية سجل العمليات: ' || v_member.display_name || ' = ' || v_allowed::text;
    v_ref_type := p_kind;
    v_ref_id := p_op_id;
    v_scope := 'owner';
  elsif p_kind = 'register_device' then
    insert into public.devices (id, shop_id, code, name, created_by)
    values (gen_random_uuid(), p_shop, v_code, btrim(v_name), p_user)
    on conflict (shop_id, code) do nothing
    returning id into v_entity;
    get diagnostics v_rows = row_count;
    v_summary := 'تسجيل جهاز ' || v_code || ': ' || btrim(v_name);
    v_ref_type := p_kind;
    v_ref_id := p_op_id;
    v_scope := 'shared';
  elsif p_kind = 'rename_device' then
    select jsonb_build_object('name', d.name) into v_before
    from public.devices d
    where d.shop_id = p_shop and d.code = v_code
      and (p_role = 'owner' or d.created_by = p_user);
    update public.devices d
    set name = btrim(v_name)
    where d.shop_id = p_shop and d.code = v_code
      and (p_role = 'owner' or d.created_by = p_user)
    returning d.id into v_entity;
    get diagnostics v_rows = row_count;
    v_summary := 'اسم الجهاز ' || v_code || ': ' || btrim(v_name);
    v_ref_type := p_kind;
    v_ref_id := p_op_id;
    v_scope := 'shared';
  elsif p_kind = 'update_setting' then
    select jsonb_build_object('value', st.value) into v_before
    from public.settings st
    where st.shop_id = p_shop and st.key = v_key;
    insert into public.settings (id, shop_id, key, value, created_by)
    values (gen_random_uuid(), p_shop, v_key, p_payload->'value', p_user)
    on conflict (shop_id, key) do update
      set value = excluded.value
    returning id into v_entity;
    get diagnostics v_rows = row_count;
    v_summary := 'إعداد: ' || v_key;
    v_ref_type := p_kind;
    v_ref_id := p_op_id;
    v_scope := 'owner';
  end if;

  -- أثر الإعدادات والأجهزة (خطة 5.1) — زي 0029 بالحرف، ومعاه op_id.
  if p_kind in ('register_device', 'rename_device', 'update_setting') and v_rows = 1 then
    if v_entity is null then
      select d.id into v_entity from public.devices d
      where d.shop_id = p_shop and d.code = v_code;
    end if;
    perform public.write_entity_revision(
      p_shop,
      case when p_kind = 'update_setting' then 'setting' else 'device' end,
      v_entity, v_before,
      jsonb_build_object('kind', p_kind, 'code', v_code, 'key', v_key,
                         'name', btrim(v_name), 'value', p_payload->'value'),
      p_kind, p_user, p_op_id
    );
  end if;

  -- ---------- المرحلة 2: الأصناف ----------
  if p_kind = 'create_product' then
    insert into public.products (id, shop_id, name, unit, price, sort, active, created_by)
    values (
      gen_random_uuid(), p_shop, btrim(v_name), p_payload->>'unit',
      coalesce((p_payload->>'price')::int, 0),
      -- من غير ترتيب صريح: الصنف الجديد بيقف آخر القايمة.
      coalesce((p_payload->>'sort')::int,
               (select coalesce(max(p.sort), 0) + 1 from public.products p where p.shop_id = p_shop)),
      true, p_user
    )
    returning id into v_entity;
    get diagnostics v_rows = row_count;
    v_after := public.product_snapshot(v_entity);
    perform public.write_entity_revision(p_shop, 'product', v_entity, null, v_after, p_kind, p_user, p_op_id);
    v_summary := 'صنف جديد: ' || (v_after->>'name') || ' (' || (v_after->>'unit') || ')';
    v_ref_type := 'product';
    v_ref_id := v_entity;
    v_scope := 'owner';
  elsif p_kind = 'update_product' then
    v_entity := (p_payload->>'product_id')::uuid;
    v_before := public.product_snapshot(v_entity);
    update public.products p
    set name = coalesce(btrim(v_name), p.name),
        unit = coalesce(p_payload->>'unit', p.unit),
        sort = coalesce((p_payload->>'sort')::int, p.sort)
    where p.id = v_entity and p.shop_id = p_shop;
    get diagnostics v_rows = row_count;
    v_after := public.product_snapshot(v_entity);
    if v_before is distinct from v_after then
      perform public.write_entity_revision(p_shop, 'product', v_entity, v_before, v_after, p_kind, p_user, p_op_id);
    end if;
    v_summary := 'تعديل صنف: ' || (v_after->>'name');
    v_ref_type := 'product';
    v_ref_id := v_entity;
    v_scope := 'owner';
  elsif p_kind = 'set_product_active' then
    v_entity := (p_payload->>'product_id')::uuid;
    v_before := public.product_snapshot(v_entity);
    update public.products p
    set active = (p_payload->'active')::boolean
    where p.id = v_entity and p.shop_id = p_shop;
    get diagnostics v_rows = row_count;
    v_after := public.product_snapshot(v_entity);
    if v_before is distinct from v_after then
      perform public.write_entity_revision(p_shop, 'product', v_entity, v_before, v_after, p_kind, p_user, p_op_id);
    end if;
    v_summary := case when (v_after->>'active') = 'true' then 'تفعيل صنف: ' else 'إيقاف صنف: ' end
                 || (v_after->>'name');
    v_ref_type := 'product';
    v_ref_id := v_entity;
    v_scope := 'owner';
  elsif p_kind = 'reorder_products' then
    v_items := p_payload->'items';
    v_total := jsonb_array_length(v_items);
    for v_item in select * from jsonb_array_elements(v_items) loop
      v_entity := (v_item->>'product_id')::uuid;
      v_sort := (v_item->>'sort')::int;
      v_before := public.product_snapshot(v_entity);
      update public.products p set sort = v_sort where p.id = v_entity and p.shop_id = p_shop;
      get diagnostics v_rows = row_count;
      if v_rows <> 1 then
        raise exception 'execute_operation: صنف مش موجود في المحل %', v_entity;
      end if;
      v_after := public.product_snapshot(v_entity);
      if v_before is distinct from v_after then
        v_changed := v_changed + 1;
        perform public.write_entity_revision(p_shop, 'product', v_entity, v_before, v_after, p_kind, p_user, p_op_id);
        v_out := v_out || jsonb_build_object(
          'product_id', v_entity, 'name', v_after->>'name',
          'sort_before', (v_before->>'sort')::int, 'sort_after', v_sort
        );
      end if;
    end loop;
    v_rows := v_changed;
    v_flags := jsonb_build_object('items', v_out, 'count', v_total, 'changed', v_changed);
    v_summary := 'ترتيب الأصناف: ' || v_changed::text || ' من ' || v_total::text;
    v_ref_type := 'reorder_products';
    v_ref_id := p_op_id;
    v_scope := 'owner';
  elsif p_kind = 'set_prices' then
    v_items := p_payload->'items';
    v_total := jsonb_array_length(v_items);
    for v_item in select * from jsonb_array_elements(v_items) loop
      v_entity := (v_item->>'product_id')::uuid;
      v_price := (v_item->>'price')::int;
      select * into v_product from public.products p where p.id = v_entity and p.shop_id = p_shop;
      if v_product.id is null then
        raise exception 'execute_operation: صنف مش موجود في المحل %', v_entity;
      end if;
      if v_product.price is distinct from v_price then
        v_before := public.product_snapshot(v_entity);
        update public.products p set price = v_price where p.id = v_entity and p.shop_id = p_shop;
        v_after := public.product_snapshot(v_entity);
        v_changed := v_changed + 1;
        perform public.write_entity_revision(p_shop, 'product', v_entity, v_before, v_after, p_kind, p_user, p_op_id);
        v_out := v_out || jsonb_build_object(
          'product_id', v_entity, 'name', v_product.name, 'unit', v_product.unit,
          'old_price', v_product.price, 'new_price', v_price
        );
      end if;
    end loop;
    v_rows := v_changed;
    -- صف سجل واحد للدفعة (بند 4)، والتفاصيل في flags.items.
    v_flags := jsonb_build_object('items', v_out, 'count', v_total, 'changed', v_changed);
    v_summary := 'أسعار اليوم: ' || v_changed::text || ' من ' || v_total::text || ' صنف';
    v_ref_type := 'set_prices';
    v_ref_id := p_op_id;
    v_scope := 'shared';
  end if;

  -- ---------- المرحلة 2: العملاء ----------
  if p_kind = 'create_customer' then
    insert into public.customers (id, shop_id, name, phone, note, credit_limit, active, created_by)
    values (
      gen_random_uuid(), p_shop, btrim(v_name),
      nullif(btrim(coalesce(p_payload->>'phone', '')), ''),
      nullif(btrim(coalesce(p_payload->>'note', '')), ''),
      null, true, p_user
    )
    returning id into v_entity;
    get diagnostics v_rows = row_count;
    v_after := public.customer_snapshot(v_entity);
    perform public.write_entity_revision(p_shop, 'customer', v_entity, null, v_after, p_kind, p_user, p_op_id);
    v_summary := 'عميل جديد: ' || (v_after->>'name');
    v_ref_type := 'customer';
    v_ref_id := v_entity;
    v_scope := 'shared';
  elsif p_kind = 'update_customer' then
    v_entity := (p_payload->>'customer_id')::uuid;
    v_before := public.customer_snapshot(v_entity);
    -- المفتاح الغايب = «سيب القيمة»، والمفتاح اللي قيمته null = «اشيلها».
    update public.customers c
    set name = coalesce(btrim(v_name), c.name),
        phone = case when p_payload ? 'phone'
                     then nullif(btrim(coalesce(p_payload->>'phone', '')), '') else c.phone end,
        note = case when p_payload ? 'note'
                    then nullif(btrim(coalesce(p_payload->>'note', '')), '') else c.note end
    where c.id = v_entity and c.shop_id = p_shop;
    get diagnostics v_rows = row_count;
    v_after := public.customer_snapshot(v_entity);
    if v_before is distinct from v_after then
      perform public.write_entity_revision(p_shop, 'customer', v_entity, v_before, v_after, p_kind, p_user, p_op_id);
    end if;
    v_summary := 'تعديل عميل: ' || (v_after->>'name');
    v_ref_type := 'customer';
    v_ref_id := v_entity;
    v_scope := 'shared';
  elsif p_kind = 'set_customer_active' then
    v_entity := (p_payload->>'customer_id')::uuid;
    v_before := public.customer_snapshot(v_entity);
    update public.customers c
    set active = (p_payload->'active')::boolean
    where c.id = v_entity and c.shop_id = p_shop;
    get diagnostics v_rows = row_count;
    v_after := public.customer_snapshot(v_entity);
    if v_before is distinct from v_after then
      perform public.write_entity_revision(p_shop, 'customer', v_entity, v_before, v_after, p_kind, p_user, p_op_id);
    end if;
    v_summary := case when (v_after->>'active') = 'true' then 'تفعيل عميل: ' else 'إيقاف عميل: ' end
                 || (v_after->>'name');
    v_ref_type := 'customer';
    v_ref_id := v_entity;
    v_scope := 'shared';
  elsif p_kind = 'set_credit_limit' then
    v_entity := (p_payload->>'customer_id')::uuid;
    v_before := public.customer_snapshot(v_entity);
    update public.customers c
    set credit_limit = case when jsonb_typeof(p_payload->'credit_limit') = 'null'
                            then null else (p_payload->>'credit_limit')::int end
    where c.id = v_entity and c.shop_id = p_shop;
    get diagnostics v_rows = row_count;
    v_after := public.customer_snapshot(v_entity);
    if v_before is distinct from v_after then
      perform public.write_entity_revision(p_shop, 'customer', v_entity, v_before, v_after, p_kind, p_user, p_op_id);
    end if;
    v_summary := 'حد الدين: ' || (v_after->>'name') || ' = '
                 || coalesce(v_after->>'credit_limit', 'بلا حد');
    v_ref_type := 'customer';
    v_ref_id := v_entity;
    v_scope := 'owner';
  elsif p_kind = 'record_opening_balance' then
    v_entity := (p_payload->>'customer_id')::uuid;
    v_amount := (p_payload->>'amount')::int;
    v_ledger_id := gen_random_uuid();
    insert into public.customer_ledger
      (id, shop_id, customer_id, amount, reason, ref_id, business_date, at, note, created_by)
    values (
      v_ledger_id, p_shop, v_entity, v_amount, 'opening_balance', p_op_id,
      coalesce((p_payload->>'business_date')::date,
               (public.safe_timestamptz(p_payload->>'performed_at'))::date),
      public.safe_timestamptz(p_payload->>'performed_at'),
      nullif(btrim(coalesce(p_payload->>'note', '')), ''), p_user
    );
    get diagnostics v_rows = row_count;
    v_after := jsonb_build_object(
      'amount', v_amount, 'reason', 'opening_balance',
      'business_date', (select l.business_date from public.customer_ledger l where l.id = v_ledger_id)
    );
    perform public.write_entity_revision(
      p_shop, 'customer_ledger', v_ledger_id, null, v_after, p_kind, p_user, p_op_id
    );
    select * into v_customer from public.customers c where c.id = v_entity;
    v_flags := jsonb_build_object(
      'ledger_id', v_ledger_id, 'amount', v_amount,
      'balance_after', (
        select coalesce(sum(l.amount), 0) from public.customer_ledger l where l.customer_id = v_entity
      )
    );
    v_summary := 'رصيد افتتاحي: ' || v_customer.name || ' = ' || v_amount::text;
    v_ref_type := 'customer';
    v_ref_id := v_entity;
    v_scope := 'owner';
  elsif p_kind = 'record_stock_count' then
    v_count_id := (p_payload->>'stock_count_id')::uuid;
    v_counted_at := (p_payload->>'counted_at')::timestamptz;
    -- الجرد الناقص (بند 2): عدد السطور أقل من الأصناف النشطة وقت العد.
    select count(*) into v_active_products
      from public.products pr
     where pr.shop_id = p_shop and pr.active and pr.created_at <= v_counted_at;
    -- عدّاد الـpartial = سطور الأصناف النشطة بس (سطر صنف غير نشط كان بيخلّي
    -- الجرد يبان كامل وهو ناقص — مراجعة موحّدة، عالية-5). والإجمالي بيجمع **كل**
    -- السطور: صنف غير نشط اتعدّ بقيمة قيمته بتدخل الختامي، وإلا المكسب بيزيد
    -- بقيمته (مراجعة ميوز جولة 5، مانع 2).
    select count(*) into v_lines_count
      from jsonb_array_elements(p_payload->'lines') l
     where exists (
       select 1 from public.products pr
        where pr.id = (l->>'product_id')::uuid and pr.shop_id = p_shop and pr.active
     );
    select coalesce(sum((l->>'value')::int), 0)
      into v_total_value
      from jsonb_array_elements(p_payload->'lines') l;
    v_total_value := v_total_value + (p_payload->>'live_value')::int;
    insert into public.stock_counts
      (id, shop_id, target_month, counted_at, live_heads, live_grams, live_value,
       total_value, status, count_digest, lines_count, partial, active_products,
       supersedes_id, at, note, "by", created_by)
    values (
      v_count_id, p_shop, p_payload->>'target_month', v_counted_at,
      (p_payload->>'live_heads')::int, (p_payload->>'live_grams')::int,
      (p_payload->>'live_value')::int, v_total_value, 'accepted',
      p_payload->>'count_digest', v_lines_count, (v_lines_count < v_active_products),
      v_active_products,
      nullif(p_payload->>'supersedes_id', '')::uuid,
      public.safe_timestamptz(p_payload->>'performed_at'),
      nullif(btrim(coalesce(p_payload->>'note', '')), ''), p_user, p_user
    )
    on conflict (id) do nothing;
    get diagnostics v_rows = row_count;
    if v_rows = 1 then
      insert into public.stock_count_lines
        (id, shop_id, stock_count_id, product_id, qty, unit_value, line_value, created_by)
      select gen_random_uuid(), p_shop, v_count_id, (l->>'product_id')::uuid,
             (l->>'qty')::int, 0, (l->>'value')::int, p_user
        from jsonb_array_elements(p_payload->'lines') l;
      v_after := jsonb_build_object(
        'stock_count_id', v_count_id, 'target_month', p_payload->>'target_month',
        'total_value', v_total_value, 'lines', v_lines_count
      );
      perform public.write_entity_revision(
        p_shop, 'stock_count', v_count_id, null, v_after, p_kind, p_user, p_op_id
      );
    else
      -- إعادة إرسال ناجحة: الصف موجود بنفس البصمة (التحقق منع غير كده)، ومفيش
      -- أثر جديد يتسجل — فمفيش صف `op_log` تاني (مراجعة موحّدة، منخفضة-5).
      v_rows := 1;
      return 1;
    end if;
    v_flags := jsonb_build_object(
      'stock_count_id', v_count_id, 'target_month', p_payload->>'target_month',
      'total_value', v_total_value, 'lines', v_lines_count
    );
    v_summary := 'جرد: ' || (p_payload->>'target_month') || ' = ' || v_total_value::text;
    v_ref_type := 'stock_count';
    v_ref_id := v_count_id;
    v_scope := 'owner';
  elsif p_kind = 'set_opening_zero_ack' then
    v_month := ((p_payload->>'month') || '-01')::date;
    -- إعادة التحقق هنا كمان: التنفيذ ممكن يتنادى من مسار تاني (موافقة مراجعة)
    -- والتحقق لوحده مش ضمان (مراجعة موحّدة، متوسطة-11).
    if exists (select 1 from public.stock_counts c
                where c.shop_id = p_shop and c.status = 'accepted'
                  and c.target_month = to_char(v_month - interval '1 month', 'YYYY-MM')) then
      return 0;
    end if;
    if exists (select 1 from public.opening_zero_acks a
                where a.shop_id = p_shop and a.month = v_month
                  and a.superseded_by is null
                  and a.id is distinct from nullif(p_payload->>'supersedes_id', '')::uuid) then
      return 0;
    end if;
    v_ack_id := gen_random_uuid();
    -- التصحيح: الإقرار الجديد بيقفل القديم قبل الإدخال (الفهرس الجزئي).
    if p_payload ? 'supersedes_id' and jsonb_typeof(p_payload->'supersedes_id') <> 'null' then
      update public.opening_zero_acks a
         set superseded_by = v_ack_id
       where a.id = (p_payload->>'supersedes_id')::uuid
         and a.shop_id = p_shop and a.superseded_by is null;
    end if;
    insert into public.opening_zero_acks
      (id, shop_id, month, supersedes_id, decided_at, decided_by)
    values (
      v_ack_id, p_shop, v_month,
      nullif(p_payload->>'supersedes_id', '')::uuid, now(), p_user
    );
    get diagnostics v_rows = row_count;
    v_after := jsonb_build_object('ack_id', v_ack_id, 'month', p_payload->>'month');
    perform public.write_entity_revision(
      p_shop, 'opening_zero_ack', v_ack_id, null, v_after, p_kind, p_user, p_op_id
    );
    v_flags := jsonb_build_object('ack_id', v_ack_id, 'month', p_payload->>'month');
    v_summary := 'إقرار: ختامي الشهر اللي قبل ' || (p_payload->>'month') || ' = صفر';
    v_ref_type := 'opening_zero_ack';
    v_ref_id := v_ack_id;
    v_scope := 'owner';
  end if;

  -- مفيش صف اتكتب في نوع مفرد: مفيش أثر يتسجل، والقرار بيتصرف في المستدعي (زي 0029).
  if v_rows <> 1 and p_kind not in ('set_prices', 'reorder_products') then
    return v_rows;
  end if;

  insert into public.op_log (id, shop_id, at, "by", kind, ref_type, ref_id, summary, scope, flags)
  values (p_op_id, p_shop, now(), p_user, p_kind, v_ref_type, v_ref_id, v_summary, v_scope, v_flags);

  return v_rows;
end;
$$;

revoke all on function public.execute_operation_0070(uuid, uuid, text, text, jsonb, uuid)
  from public;
revoke all on function public.execute_operation_0070(uuid, uuid, text, text, jsonb, uuid)
  from anon, authenticated;

create or replace function public.apply_operation_0070(payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := auth.uid();
  v_shop uuid;
  v_role text;
  v_memberships int;
  v_kind text := payload->>'kind';
  v_op_id uuid;
  v_marked int := 0;
  v_rows int := 0;
  v_current jsonb;
  v_conflict jsonb;
  v_customer public.customers%rowtype;
  v_stored_status text;
  v_reason text;
  v_batch boolean;
begin
  -- كل الأنواع التانية (بما فيها `cancel_opening_balance`) بتفضل على سلسلة
  -- 0032 + 0033 بالحرف. النسخة اللي فوق دي مبنية على 0031، والنسخ الكامل كان
  -- بيسقط تعديلات 0032 (إعادة الإرسال) — فبنحوّل بدل ما ننسخ.
  if coalesce(v_kind, '') not in ('record_stock_count', 'set_opening_zero_ack') then
    return public.apply_operation_0033(payload);
  end if;
  if v_user is null then
    return jsonb_build_object('status', 'rejected', 'reason', 'no_session');
  end if;

  begin
    v_op_id := (payload->>'op_id')::uuid;
  exception when others then
    return jsonb_build_object('status', 'rejected', 'reason', 'bad_op_id');
  end;

  -- idempotency من أول لحظة: الصف بيتكتب قبل التحقق، فأي إعادة إرسال لنفس
  -- العملية بترجع الحالة المخزنة (applied/rejected/review) بدل ما تكرر السجل.
  insert into public.applied_ops (id, status, at)
  values (v_op_id, 'applied', now())
  on conflict (id) do nothing;
  get diagnostics v_marked = row_count;
  if v_marked = 0 then
    select a.status into v_stored_status from public.applied_ops a where a.id = v_op_id;
    return jsonb_build_object(
      'status', coalesce(v_stored_status, 'applied'),
      'reason', 'already_' || coalesce(v_stored_status, 'applied'),
      'op_id', v_op_id
    );
  end if;

  select count(*) into v_memberships
  from public.shop_members m
  where m.user_id = v_user and m.active and m.removed_at is null;

  if v_memberships = 0 then
    -- عضو موقوف أو مشال: العملية بتتحفظ في review_queue بدل ما تترمي.
    select m.shop_id into v_shop
    from public.shop_members m
    where m.user_id = v_user
    order by (m.removed_at is null) desc, m.active desc
    limit 1;
    if v_shop is null then
      update public.applied_ops set status = 'rejected' where id = v_op_id;
      return jsonb_build_object('status', 'rejected', 'reason', 'no_membership');
    end if;
    -- تحقق وسقف قبل الطابور: النوع لازم يكون معروف، والحمولة في حدود 32KB
    -- (نفس سقف المرحلة 2 — دفعة أسعار لـ200 صنف بتدخل فيه).
    if coalesce(payload->>'kind', '') not in (
         'set_cashier_permission', 'register_device', 'rename_device', 'update_setting',
         'set_member_log_access',
         'create_product', 'update_product', 'set_product_active', 'reorder_products', 'set_prices',
         'create_customer', 'update_customer', 'set_customer_active', 'set_credit_limit',
         'record_opening_balance',
         'record_stock_count', 'set_opening_zero_ack'
       )
       or octet_length(payload::text) > 32768 then
      perform public.mark_rejected(v_shop, v_user, v_op_id, coalesce(payload->>'kind', 'unknown'),
                                  'bad_payload', 'owner');
      return jsonb_build_object('status', 'rejected', 'reason', 'bad_payload', 'op_id', v_op_id);
    end if;
    perform pg_advisory_xact_lock(hashtext('member_inactive_queue:' || v_user::text));
    if (
      select count(*) from public.review_queue q
      where q."by" = v_user and q.reason = 'member_inactive' and q.status = 'pending'
    ) >= 20 then
      perform public.mark_rejected(v_shop, v_user, v_op_id, coalesce(payload->>'kind', 'unknown'),
                                  'queue_full', 'owner');
      return jsonb_build_object('status', 'rejected', 'reason', 'queue_full', 'op_id', v_op_id);
    end if;
    perform public.enqueue_review(v_shop, v_user, v_op_id, coalesce(payload->>'kind', 'unknown'),
                                 payload, null, 'member_inactive');
    return jsonb_build_object(
      'status', 'review', 'reason', 'member_inactive', 'op_id', v_op_id
    );
  end if;
  if v_memberships > 1 then
    update public.applied_ops set status = 'rejected' where id = v_op_id;
    return jsonb_build_object('status', 'rejected', 'reason', 'duplicate_membership');
  end if;

  select m.shop_id, m.role into v_shop, v_role
  from public.shop_members m
  where m.user_id = v_user and m.active and m.removed_at is null;

  if v_kind is null then
    perform public.mark_rejected(v_shop, v_user, v_op_id, v_kind, 'missing_kind', 'owner');
    return jsonb_build_object('status', 'rejected', 'reason', 'missing_kind');
  end if;
  if v_kind not in (
    'set_cashier_permission', 'register_device', 'rename_device', 'update_setting',
    'set_member_log_access',
    'create_product', 'update_product', 'set_product_active', 'reorder_products', 'set_prices',
    'create_customer', 'update_customer', 'set_customer_active', 'set_credit_limit',
    'record_opening_balance',
    'record_stock_count', 'set_opening_zero_ack'
  ) then
    perform public.mark_rejected(v_shop, v_user, v_op_id, v_kind, 'unknown_kind', 'owner');
    return jsonb_build_object('status', 'rejected', 'reason', 'unknown_kind');
  end if;

  -- قفل الكتالوج قبل التحقق مش بعده (مراجعة ميوز 1، حرج-3). التحقق بيقرا
  -- الحالة: وجود قيد افتتاحي، وسعر الصنف الحالي في `set_prices`، وحد الدين في
  -- `set_credit_limit`. لو القراءة حصلت برّه القفل، عمليتين متزامنتين بيعدّوا
  -- الفحص سوا: قيدا رصيد افتتاحي (دين مضاعف) أو سعر بيدوس سعر من غير
  -- `price_conflict`. القفل متداخل آمن، فـ`execute_operation` بيكمّل بنفس القفل.
  if v_kind in ('create_product', 'update_product', 'set_product_active', 'reorder_products',
                'set_prices', 'create_customer', 'update_customer', 'set_customer_active',
                'set_credit_limit', 'record_opening_balance') then
    perform pg_advisory_xact_lock(hashtext('catalog:' || v_shop::text));
  end if;

  -- قفل الجرد قبل التحقق مش بعده (زي قفل الكتالوج فوق): التحقق بيقرا وجود
  -- الجرد السابق وبصمته، وقراءة برّه القفل بتدي نجاح كاذب على بصمة متعارضة.
  if v_kind in ('record_stock_count', 'set_opening_zero_ack') then
    perform pg_advisory_xact_lock(hashtext('stock:' || v_shop::text));
  end if;

  -- نفس التحقق اللي decide_review بيستخدمه عند الموافقة (0029): مصدر واحد.
  v_reason := public.validate_operation_0070(v_shop, v_role, v_kind, payload);
  if v_reason is not null then
    -- صلاحية اتقفلت والكاشير أوفلاين: دي حالة محتاجة قرار المالك مش رفض نهائي
    -- (خطة 7.4 وبند 9). العملية بتروح المراجعة، والموافقة بتتنفّذ بصلاحية
    -- المالك — الموافقة نفسها هي المنح.
    -- الجرد والإقرار قرار مالك (بند 2): مفيش صلاحية كاشير تتفتح، ومفيش مراجعة.
    -- محاولة الكاشير بترجع رفض صريح، مش طابور مستني قرار.
    if v_reason = 'permission_denied'
       and v_kind not in ('record_stock_count', 'set_opening_zero_ack') then
      perform public.enqueue_review(v_shop, v_user, v_op_id, v_kind, payload, null,
                                   'permission_pending');
      return jsonb_build_object('status', 'review', 'reason', 'permission_pending',
                                'op_id', v_op_id);
    end if;
    perform public.mark_rejected(v_shop, v_user, v_op_id, v_kind, v_reason,
                                public.operation_reason_scope(v_reason));
    return jsonb_build_object('status', 'rejected', 'reason', v_reason);
  end if;

  v_batch := v_kind in ('set_prices', 'reorder_products');

  -- تعارض الأسعار (بند 2 و6): أي صنف سعره الحالي مش اللي الجهاز شافه = الدفعة
  -- كلها بترجع للمراجعة، ومفيش سعر بيتكتب. الرد بيرجّع `current` عشان المصالحة
  -- على الجهاز ترجّع القيمة الصح فورًا.
  if v_kind = 'set_prices' then
    select jsonb_build_object('items', coalesce(jsonb_agg(jsonb_build_object(
             'product_id', p.id, 'name', p.name, 'unit', p.unit, 'price', p.price)
             order by p.name), '[]'::jsonb))
      into v_current
    from public.products p
    where p.shop_id = v_shop
      and p.id in (select (i->>'product_id')::uuid from jsonb_array_elements(payload->'items') i);
    select jsonb_agg(jsonb_build_object(
             'product_id', i->>'product_id',
             'base_price', i->'base_price',
             'price', i->'price'
           ) order by i->>'product_id')
      into v_conflict
    from jsonb_array_elements(payload->'items') i
    join public.products p on p.id = (i->>'product_id')::uuid and p.shop_id = v_shop
    where p.price is distinct from (i->>'base_price')::int;
    if v_conflict is not null then
      perform public.enqueue_review(v_shop, v_user, v_op_id, v_kind, payload, v_current, 'price_conflict');
      return jsonb_build_object(
        'status', 'review', 'reason', 'price_conflict', 'op_id', v_op_id,
        'conflicts', v_conflict, 'current', v_current
      );
    end if;
  elsif v_kind = 'set_credit_limit' then
    -- نفس فكرة الأسعار لحد الدين، بـIS DISTINCT FROM عشان null («بلا حد») و0
    -- («تنبيه من أول جنيه») ما يتلخبطوش (بند 1).
    select * into v_customer
    from public.customers c
    where c.id = (payload->>'customer_id')::uuid and c.shop_id = v_shop;
    if v_customer.credit_limit is distinct from (
      case when jsonb_typeof(payload->'base_credit_limit') = 'null'
           then null else (payload->>'base_credit_limit')::int end
    ) then
      perform public.enqueue_review(
        v_shop, v_user, v_op_id, v_kind, payload,
        jsonb_build_object('customer_id', v_customer.id, 'name', v_customer.name,
                           'credit_limit', v_customer.credit_limit),
        'credit_limit_conflict'
      );
      return jsonb_build_object(
        'status', 'review', 'reason', 'credit_limit_conflict', 'op_id', v_op_id,
        'current', jsonb_build_object('credit_limit', v_customer.credit_limit)
      );
    end if;
  end if;

  begin
    v_rows := public.execute_operation(v_shop, v_user, v_role, v_kind, payload, v_op_id);

    -- التحقق الحقيقي: صف اتكتب فعلًا في الجدول الهدف.
    if not v_batch and v_rows <> 1 then
      if v_kind = 'register_device' then
        update public.applied_ops set status = 'rejected' where id = v_op_id;
        perform public.mark_rejected(v_shop, v_user, v_op_id, v_kind, 'device_code_taken', 'shared');
        return jsonb_build_object('status', 'rejected', 'reason', 'device_code_taken', 'op_id', v_op_id);
      elsif v_kind = 'rename_device' then
        update public.applied_ops set status = 'rejected' where id = v_op_id;
        perform public.mark_rejected(v_shop, v_user, v_op_id, v_kind, 'device_not_found', 'shared');
        return jsonb_build_object('status', 'rejected', 'reason', 'device_not_found', 'op_id', v_op_id);
      end if;
      raise exception 'apply_operation: لم يتم كتابة أي صف للعملية %', v_op_id;
    end if;
  exception when others then
    -- مفيش عملية تضيع: بتتحفظ كاملة في المراجعة وحالتها تتحول review.
    perform public.enqueue_review(v_shop, v_user, v_op_id, v_kind, payload, null, sqlerrm);
    return jsonb_build_object('status', 'review', 'reason', 'server_error', 'op_id', v_op_id);
  end;

  return jsonb_build_object('status', 'applied', 'op_id', v_op_id, 'rows', v_rows);
end;
$$;

revoke all on function public.apply_operation_0070(jsonb) from public;
revoke all on function public.apply_operation_0070(jsonb) from anon, authenticated;

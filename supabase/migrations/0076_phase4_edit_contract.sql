-- المرحلة 4 (بند 1 و2 و3 و6 و11): عقد التعديل والإلغاء وإلغاء التحصيل وتغيير
-- العميل ومسامحة الدين — التحقق والتنفيذ على السيرفر.
--
-- المصدر الملزم: خطة المرحلة 4 (النسخة 12) — القسم 2 (نموذج الفلوس) وبند 1
-- (العقد ومصفوفة الصلاحيات) وبند 11 (المسامحة). الترقيم هنا 0076–0078 حسب
-- حجز المنسّق (docs/migrations.md)؛ الخطة كانت بتقول 0036–0038 وده اتغيّر.
--
-- اللي في الملف ده:
--
-- (1) `customer_refund` نوع دفعة جديد + بذرة صلاحية `refund_customer_credit`.
-- (2) دوال مساعدة: لقطة أساس الفاتورة (`sale_base_snapshot`)، ملخّص السطور
--     (`sale_lines_digest`)، رصيد العميل، مهلة التراجع (`cashier_undo_minutes`)،
--     حالة النافذة (`edit_window_state`)، واتحاد الصلاحيات المطلوبة
--     (`edit_required_permissions`).
-- (3) `validate_edit_operation`: مصدر التحقق الوحيد لأنواع المرحلة 4، بيرجّع
--     كود رفض/مراجعة واحد أو null.
-- (4) `execute_edit_operation`: الأثر الكامل (sales, sale_lines, sale_payments,
--     customer_ledger, entity_revisions, op_log) في معاملة واحدة.
-- (5) `apply_operation` الجديدة: بتحوّل أنواع المرحلة 4 لمسارها، والباقي زي ما
--     هو (0033) — نفس أسلوب 0033 مع 0032.
-- (6) `validate_operation` و`execute_operation` بيتوسّعوا بنفس الأنواع، عشان
--     `decide_review` (الموافقة) تمشي على نفس مصدر التحقق والتنفيذ.
--
-- القاعدة اللي بتحكم الملف: مفيش رقم من الحمولة بيتعامل كحقيقة. السيرفر بيحسب
-- R0 وC0 من صفوفه، وبيقارنهم بـbase_snapshot، وبيشتق السعر والوحدة من products.

-- ---------- (1) الدفعة الجديدة والصلاحية الجديدة ----------

-- `customer_refund` (القسم 2): الفائض اللي بيترد نقدي بعد تعديل/إلغاء. مبلغ
-- سالب زي `edit_refund` و`void_refund`، والفرق إنه مش فرق نقدي في الفاتورة —
-- ده رد رصيد دائن.
alter table public.sale_payments drop constraint if exists sale_payments_kind_check;
alter table public.sale_payments
  add constraint sale_payments_kind_check
  check (kind in ('sale_cash', 'edit_refund', 'edit_extra', 'void_refund', 'customer_refund'));

-- مفتاح الصلاحية `refund_customer_credit` (بند 1 و4): للمالك بس في التصنيف،
-- وبذره للكاشير `false` — يعني ممنوح للمالك (has_cashier_permission بيرجّع true
-- للمالك دايمًا) ومقفول للكاشير لحد ما المالك يفتحه.
--
-- الخطة نفسها متناقضة في مكان إنشائه (بند 10 بيقول 0036، وبند 4 بيقول 0037)،
-- والملحق سجّل التناقض. الاختيار هنا: أول ترحيل في المرحلة (0076)، لأن
-- `validate_edit_operation` بيقرا المفتاح ده، فمينفعش يتزرع في ترحيل بعده.
create or replace function public.seed_cashier_permissions(p_shop_id uuid)
returns void
language sql
security definer
set search_path = public, pg_temp
as $$
  insert into public.cashier_permissions (id, shop_id, action, allowed)
  select gen_random_uuid(), p_shop_id, d.action, d.allowed
  from (values
    ('sale_open', true),
    ('collect_debt', true),
    ('edit_line_price', true),
    ('daily_prices', true),
    ('void_sale', true),
    ('fix_weight', true),
    ('fix_price', true),
    ('edit_saved_sale_items', true),
    ('change_customer_or_payment', true),
    ('void_collection', true),
    ('add_customer', true),
    ('set_credit_limit', false),
    ('full_edit_history', false),
    ('manage_products', false),
    ('manage_suppliers_purchases', false),
    ('manage_expenses', false),
    ('stock_count', false),
    ('full_daily_summary', false),
    ('monthly_report', false),
    -- المرحلة 4 (بند 1): عميل الفاتورة مفتاح مستقل عن الدفع/الآجل، ومفتوح
    -- افتراضيًا زي change_customer_or_payment (الكاشير ما بيفقدش صلاحية موجودة).
    ('change_customer', true),
    -- رد الرصيد الدائن نقدي — مالك بس افتراضيًا.
    ('refund_customer_credit', false)
  ) as d(action, allowed)
  on conflict (shop_id, action) do nothing;
$$;

revoke execute on function public.seed_cashier_permissions(uuid) from public;
revoke execute on function public.seed_cashier_permissions(uuid) from anon, authenticated;

-- المحلات الموجودة بتاخد المفتاح الجديد (idempotent — الموجود ما بيتغيّرش).
select public.seed_cashier_permissions(s.id) from public.shops s;

-- ---------- (2) دوال مساعدة ----------

-- ملخّص سطور الفاتورة: أساس `lines_digest` في base_snapshot. بيشمل الحذف
-- (`removed_at`) عشان شيل سطر وإرجاعه ما يبانش «مفيش تغيير».
--
-- الاسم `sale_edit_lines_digest` مش `sale_lines_digest`: المرحلة 3 عندها دالة
-- بنفس الاسم (0047) بصيغة تانية (sha256 و`|`)، والتحقق بتاعها بيقارن بيها.
-- الكتابة فوقها كانت بتخلي كل عملية بيع ترجع `lines_diverged` بعد الدمج.
create or replace function public.sale_edit_lines_digest(p_sale uuid)
returns text
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce(
    md5(string_agg(
      l.id::text || ':' || l.qty::text || ':' || l.price_snapshot::text || ':'
        || l.unit || ':' || case when l.removed_at is null then '0' else '1' end,
      '|' order by l.id
    )),
    'empty'
  )
  from public.sale_lines l
  where l.sale_id = p_sale;
$$;

revoke all on function public.sale_edit_lines_digest(uuid) from public;
revoke all on function public.sale_edit_lines_digest(uuid) from anon, authenticated;

-- نفس الملخّص للسطور الحيّة بس (من غير المشالة): أساس كشف «مفيش تغيير» (بند 5).
create or replace function public.sale_open_lines_digest(p_sale uuid)
returns text
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce(
    md5(string_agg(
      l.id::text || ':' || l.qty::text || ':' || l.price_snapshot::text || ':' || l.unit,
      '|' order by l.id
    )),
    'empty'
  )
  from public.sale_lines l
  where l.sale_id = p_sale and l.removed_at is null;
$$;

revoke all on function public.sale_open_lines_digest(uuid) from public;
revoke all on function public.sale_open_lines_digest(uuid) from anon, authenticated;

-- ملخّص السطور اللي جاية في الحمولة (السطور الحيّة بس)، بنفس شكل الملخّص
-- السابق عشان المقارنة تبقى مباشرة.
create or replace function public.edit_lines_digest(p_sale uuid, p_lines jsonb)
returns text
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce(
    md5(string_agg(
      (i->>'line_id') || ':' || (i->>'qty') || ':' || (i->>'price') || ':'
        || coalesce(i->>'unit', l.unit),
      '|' order by (i->>'line_id')
    )),
    'empty'
  )
  from jsonb_array_elements(coalesce(p_lines, '[]'::jsonb)) i
  left join public.sale_lines l
    on l.id = (i->>'line_id')::uuid and l.sale_id = p_sale
  where coalesce((i->>'removed')::boolean, false) = false;
$$;

revoke all on function public.edit_lines_digest(uuid, jsonb) from public;
revoke all on function public.edit_lines_digest(uuid, jsonb) from anon, authenticated;

-- لقطة أساس الفاتورة (بند 1): بترجع مع أي قراءة للفاتورة، والعميل بيرجّعها زي
-- ما هي، والسيرفر بيقارنها بحالته. كل رقم فيها محسوب من صفوف السيرفر.
-- (ع-٣) المحل جزء من التوقيع. الدالة كانت بتقرا أي فاتورة بالمعرّف من غير فلتر
-- محل، فبطاقة `stale` في محل (أ) شايلة `sale_id` بتاع محل (ب) كانت بتخلّي
-- `reset_review_base` تقرا أرقام فاتورة المحل التاني وتخزنها في `review_queue`
-- و`op_log` بتاع المحل الأول.
drop function if exists public.sale_base_snapshot(uuid);
create or replace function public.sale_base_snapshot(p_shop uuid, p_sale uuid)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select jsonb_build_object(
    'rev', s.rev,
    'total', s.total,
    'paid_cash', s.paid_cash,
    'on_credit', s.on_credit,
    'customer_id', s.customer_id,
    'lines_digest', public.sale_edit_lines_digest(s.id)
  )
  from public.sales s
  where s.id = p_sale and s.shop_id = p_shop;
$$;

revoke all on function public.sale_base_snapshot(uuid, uuid) from public;
revoke all on function public.sale_base_snapshot(uuid, uuid) from anon, authenticated;

-- رصيد العميل = Σ الدفتر (القسم 2): موجب = عليه، سالب = له.
create or replace function public.customer_balance(p_shop uuid, p_customer uuid)
returns int
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce(sum(l.amount), 0)::int
  from public.customer_ledger l
  where l.shop_id = p_shop and l.customer_id = p_customer;
$$;

revoke all on function public.customer_balance(uuid, uuid) from public;
revoke all on function public.customer_balance(uuid, uuid) from anon, authenticated;

-- إجمالي السطر: كيلو بالجرام (qty بالجرام والسعر بالجنيه لكل كيلو)، وباقي
-- الوحدات بالعدد. القاعدة في مكان واحد عشان لو المرحلة 3 ثبتت غير كده تتغيّر هنا.
create or replace function public.sale_line_total(p_unit text, p_qty int, p_price int)
returns int
language sql
immutable
as $$
  select case
    when p_unit = 'kg' then (((p_qty::bigint * p_price::bigint) + 50000) / 100000)::int * 100
    else (((p_qty::bigint * p_price::bigint) + 50) / 100)::int * 100
  end;
$$;

revoke all on function public.sale_line_total(text, int, int) from public;
revoke all on function public.sale_line_total(text, int, int) from anon, authenticated;

-- مهلة التراجع الفعلية (بند 4): القيمة الحالية، وسجل القيم القديمة.
--
-- التغيير بيسري على العمليات اللي `performed_at` بتاعها بعد وقت التغيير (بند 1)،
-- فالسجل محفوظ جوه قيمة الإعداد نفسها: `history` فيها {minutes, from, to}.
-- العملية اللي اتعملت قبل أول تغيير بتاخد الافتراضي 1440.
create or replace function public.cashier_undo_minutes(p_shop uuid, p_performed timestamptz)
returns int
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v jsonb;
  v_entry jsonb;
begin
  select s.value into v
  from public.settings s
  where s.shop_id = p_shop and s.key = 'cashier_undo_minutes';
  if v is null then
    return 1440;
  end if;
  if p_performed is not null and jsonb_typeof(v->'history') = 'array' then
    -- (ل-1) عملية أقدم من أول تغيير مسجّل بتاخد الافتراضي 1440، زي ما التعليق
    -- فوق بيقول؛ قبل كده كانت بترجع القيمة الحالية.
    if jsonb_array_length(v->'history') > 0
       and p_performed < (((v->'history')->0)->>'from')::timestamptz then
      return 1440;
    end if;
    for v_entry in select * from jsonb_array_elements(v->'history') loop
      if p_performed >= (v_entry->>'from')::timestamptz
         and p_performed < (v_entry->>'to')::timestamptz then
        return coalesce((v_entry->>'minutes')::int, 1440);
      end if;
    end loop;
  end if;
  return coalesce((v->>'minutes')::int, 1440);
end;
$$;

revoke all on function public.cashier_undo_minutes(uuid, timestamptz) from public;
revoke all on function public.cashier_undo_minutes(uuid, timestamptz) from anon, authenticated;

-- حالة النافذة (قرار 2 و3): فرق واضح بين «اتعمل جوه ووصل بعدها» و«اتعمل بعدها».
-- `p_anchor` هو مرجع الوقت: وقت تثبيت الفاتورة، أو وقت التحصيل نفسه.
create or replace function public.edit_window_state(
  p_shop uuid, p_role text, p_anchor timestamptz, p_performed timestamptz, p_received timestamptz
)
returns text
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_minutes int;
  v_end timestamptz;
begin
  -- المالك بلا حد (بند 1).
  if p_role = 'owner' then
    return 'in_window';
  end if;
  if p_anchor is null or p_performed is null then
    return 'in_window';
  end if;
  v_minutes := public.cashier_undo_minutes(p_shop, p_performed);
  v_end := p_anchor + make_interval(mins => v_minutes);
  if p_performed > v_end then
    return 'past_window';
  end if;
  if p_received > v_end then
    return 'late_arrival';
  end if;
  return 'in_window';
end;
$$;

revoke all on function public.edit_window_state(uuid, text, timestamptz, timestamptz, timestamptz)
  from public;
revoke all on function public.edit_window_state(uuid, text, timestamptz, timestamptz, timestamptz)
  from anon, authenticated;

-- اتحاد الصلاحيات المطلوبة (بند 1): التغيير بيتحدد بمقارنة الحالة القديمة
-- بالجديدة، والدفع المشتق من تغيير كمية مش تغيير مستقل.
--
-- بيرجّع مصفوفة مفاتيح `cashier_permissions`. مصفوفة فاضية = تعديل محتاج ملكية
-- بس (زي إلغاء فاتورة الكاشير لنفسه جوه المهلة).
create or replace function public.edit_required_permissions(
  p_shop uuid, p_sale uuid, p_payload jsonb
)
returns text[]
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_required text[] := array[]::text[];
  v_sale public.sales%rowtype;
  v_item jsonb;
  v_line public.sale_lines%rowtype;
  v_qty int;
  v_price int;
  v_product_price int;
  v_removed boolean;
  v_total int := 0;
  v_paid int;
  v_credit int;
  v_old_total int;
  v_customer uuid;
begin
  select * into v_sale from public.sales s where s.id = p_sale and s.shop_id = p_shop;
  if v_sale.id is null then
    return v_required;
  end if;
  v_old_total := v_sale.total;

  for v_item in select * from jsonb_array_elements(coalesce(p_payload->'lines', '[]'::jsonb)) loop
    select * into v_line
    from public.sale_lines l
    where l.id = (v_item->>'line_id')::uuid and l.sale_id = p_sale;

    v_qty := coalesce((v_item->>'qty')::int, 0);
    v_price := coalesce((v_item->>'price')::int, 0);
    v_removed := coalesce((v_item->>'removed')::boolean, false);

    if v_line.id is null then
      -- سطر جديد: السعر الأصلي من الصنف، مش من الحمولة، وإلا `original_price`
      -- المزوّر كان بيخفي التخفيض عن صلاحية fix_price (مراجعة ميوز، عالي-9).
      v_required := v_required || 'edit_saved_sale_items'::text;
      select p.price into v_product_price
      from public.products p
      where p.id = (v_item->>'product_id')::uuid and p.shop_id = p_shop;
      if v_product_price is not null and v_price is distinct from v_product_price then
        v_required := v_required || 'fix_price'::text;
      end if;
    else
      if v_line.removed_at is null and v_removed then
        -- شيل سطر: مش fix_weight حتى لو الكمية بتتصفّر.
        v_required := v_required || 'edit_saved_sale_items'::text;
      elsif v_line.removed_at is null then
        if v_qty is distinct from v_line.qty then
          v_required := v_required || 'fix_weight'::text;
        end if;
        if v_price is distinct from v_line.price_snapshot then
          v_required := v_required || 'fix_price'::text;
        end if;
      end if;
    end if;
    if not v_removed then
      v_total := v_total + public.sale_line_total(coalesce(v_item->>'unit', v_line.unit), v_qty, v_price);
    end if;
  end loop;

  v_paid := coalesce((p_payload->>'paid_cash')::int, v_sale.paid_cash);
  v_credit := coalesce((p_payload->>'on_credit')::int, v_sale.on_credit);
  v_customer := case
    when p_payload ? 'customer_id' and jsonb_typeof(p_payload->'customer_id') <> 'null'
      then (p_payload->>'customer_id')::uuid
    else v_sale.customer_id
  end;

  if v_customer is distinct from v_sale.customer_id then
    v_required := v_required || 'change_customer'::text;
  end if;
  -- تغيير الدفع/الآجل المستقل: النقدي اتغيّر. تغيير الآجل نتيجة تغيير الإجمالي
  -- (النقدي زي ما هو) مش تغيير مستقل — الحالة اللي في مصفوفة البند 1.
  if v_paid is distinct from v_sale.paid_cash then
    v_required := v_required || 'change_customer_or_payment'::text;
  end if;

  select array_agg(distinct k) into v_required from unnest(v_required) as k;
  return coalesce(v_required, array[]::text[]);
end;
$$;

revoke all on function public.edit_required_permissions(uuid, uuid, jsonb) from public;
revoke all on function public.edit_required_permissions(uuid, uuid, jsonb) from anon, authenticated;

-- الحالة الكاملة للفاتورة في شكل `current` (بند 0 و2): صفوف كاملة، مش مفاتيح
-- JSON. المصالحة على الجهاز بترجّع القيم دي لما العملية تترفض أو تروح مراجعة.
create or replace function public.sale_current_state(p_shop uuid, p_sale uuid)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select jsonb_build_object('tables', jsonb_build_object(
    'sales', coalesce((
      select jsonb_agg(to_jsonb(s)) from public.sales s
      where s.id = p_sale and s.shop_id = p_shop
    ), '[]'::jsonb),
    'sale_lines', coalesce((
      select jsonb_agg(to_jsonb(l) order by l.created_at, l.id) from public.sale_lines l
      where l.sale_id = p_sale and l.shop_id = p_shop
    ), '[]'::jsonb),
    'sale_payments', coalesce((
      select jsonb_agg(to_jsonb(p) order by p.at, p.id) from public.sale_payments p
      where p.sale_id = p_sale and p.shop_id = p_shop
    ), '[]'::jsonb),
    'customer_ledger', coalesce((
      select jsonb_agg(to_jsonb(l) order by l.at, l.id) from public.customer_ledger l
      where l.shop_id = p_shop
        and l.customer_id in (
          select s.customer_id from public.sales s where s.id = p_sale and s.customer_id is not null
        )
    ), '[]'::jsonb)
  ));
$$;

revoke all on function public.sale_current_state(uuid, uuid) from public;
revoke all on function public.sale_current_state(uuid, uuid) from anon, authenticated;

-- ---------- (3) أعمدة الحدث الخمسة ----------
--
-- بند 8 (مصدر كل علم) محتاج وقت ومنفّذ لكل حدث، مش حالة مشتقة. الخطة بتحط
-- الأعمدة دي في ترحيل التدقيق (0038)، وانتقلت هنا لأن عقد التعديل هو اللي
-- بيكتبها: عمود بيكتبه 0076 ما ينفعش يتولد في 0078.
-- (`voided_at` و`voided_by` موجودين من 0001.)
alter table public.sales add column if not exists over_limit_at timestamptz;
alter table public.sale_lines add column if not exists price_overridden_at timestamptz;
alter table public.sale_lines add column if not exists price_overridden_by uuid;

-- ---------- (4) التحقق: مصدر واحد لأنواع المرحلة 4 ----------
--
-- بيرجع `null` لو الحمولة سليمة، أو كود رفض/مراجعة.
-- أكواد المراجعة: stale_base, sale_rev_conflict, owner_changed, late_arrival.
-- الباقي رفض.
create or replace function public.validate_edit_operation(
  p_shop uuid, p_user uuid, p_role text, p_kind text, p_payload jsonb
)
returns text
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_allowed text[];
  v_extra text;
  v_sale public.sales%rowtype;
  v_line public.sale_lines%rowtype;
  v_entry public.customer_ledger%rowtype;
  v_sale_id uuid;
  v_customer_id uuid;
  v_entry_id uuid;
  v_line_id uuid;
  v_base jsonb;
  v_lines jsonb;
  v_item jsonb;
  v_total int := 0;
  v_paid int;
  v_credit int;
  v_customer uuid;
  v_unit text;
  v_qty int;
  v_price int;
  v_orig int;
  v_product_price int;
  v_removed boolean;
  v_seen uuid[] := array[]::uuid[];
  v_window text;
  v_performed timestamptz;
  v_received timestamptz := now();
  v_approval boolean := false;
  v_required text[];
  v_perm text;
  v_dep jsonb;
  v_amount int;
  v_balance int;
  v_settle text;
  v_refund int;
  v_balance_after int;
  v_surplus int;
  v_customer_row public.customers%rowtype;
  v_anchor timestamptz;
  v_device text;
  v_old_credit int;
  v_old_paid int;
  v_digest text;
  v_reason_text text;
  v_late boolean := false;
  v_count int := 0;
  v_product_unit text;
begin
  if octet_length(p_payload::text) > 32768 then
    return 'bad_payload';
  end if;

  -- المرحلة ٣ كانت بتسمي القيد `collection_entry_id` وتبعت `business_date`؛
  -- المرحلة ٤ `entry_id` و`depends_on`. بنطبّع الشكل القديم هنا قبل فحص
  -- المفاتيح، فالجهاز اللي لسه بيبعت الشكل القديم ما يتكسرش والعقد يفضل واحد.
  if p_kind = 'void_collection' then
    if p_payload ? 'collection_entry_id' then
      p_payload := p_payload
        || jsonb_build_object('entry_id', p_payload -> 'collection_entry_id');
    end if;
    -- وقت العملية: المرحلة ٣ كانت بتسمّيه `business_date`، والمرحلة ٤
    -- `performed_at`. بنحوّله قبل الفحص عشان الجهاز القديم ما يتكسرش.
    if not (p_payload ? 'performed_at') and p_payload ? 'business_date' then
      p_payload := p_payload
        || jsonb_build_object('performed_at', p_payload -> 'business_date');
    end if;
    p_payload := p_payload - 'collection_entry_id' - 'business_date';
  end if;

  v_allowed := array['op_id', 'kind', 'performed_at'] || case p_kind
    when 'edit_sale' then array['sale_id', 'device_code', 'base_rev', 'base_snapshot', 'lines',
                                'total', 'customer_id', 'paid_cash', 'on_credit', 'settle',
                                'refund_amount', 'reason', 'depends_on']
    when 'void_sale' then array['sale_id', 'device_code', 'base_rev', 'base_snapshot', 'settle',
                                'refund_amount', 'reason', 'depends_on']
    when 'void_collection' then array['entry_id', 'device_code', 'reason', 'depends_on']
    when 'change_customer' then array['sale_id', 'device_code', 'base_rev', 'base_snapshot',
                                      'customer_id', 'settle', 'refund_amount', 'reason',
                                      'depends_on']
    when 'forgive_customer_debt' then array['customer_id', 'amount', 'reason', 'device_code',
                                           'depends_on']
  end;
  select string_agg(k, ',' order by k) into v_extra
  from jsonb_object_keys(p_payload) k
  where k <> all (v_allowed);
  if v_extra is not null then
    return 'bad_payload';
  end if;

  -- `depends_on` (بند 1): كل عملية بتحمل اللي لازم يكون منطبق قبلها.
  v_dep := p_payload->'depends_on';
  if v_dep is not null and jsonb_typeof(v_dep) <> 'null' then
    if jsonb_typeof(v_dep) <> 'array' or jsonb_array_length(v_dep) > 50 then
      return 'bad_payload';
    end if;
    for v_item in select * from jsonb_array_elements(v_dep) loop
      if jsonb_typeof(v_item) <> 'string' then
        return 'bad_payload';
      end if;
      begin
        perform (v_item #>> '{}')::uuid;
      exception when others then
        return 'bad_payload';
      end;
    end loop;
  end if;

  v_settle := p_payload->>'settle';
  if p_payload ? 'settle' and jsonb_typeof(p_payload->'settle') <> 'null'
     and v_settle not in ('credit', 'refund') then
    return 'bad_settle';
  end if;
  v_refund := 0;
  if p_payload ? 'refund_amount' and jsonb_typeof(p_payload->'refund_amount') <> 'null' then
    if not public.is_valid_piastres(p_payload->'refund_amount', 0, 100000000) then
      return 'bad_payload';
    end if;
    v_refund := (p_payload->>'refund_amount')::int;
  end if;
  v_reason_text := nullif(btrim(coalesce(p_payload->>'reason', '')), '');
  if v_reason_text is not null and char_length(v_reason_text) > 200 then
    return 'bad_payload';
  end if;
  -- (ع-١) `performed_at` إلزامي وبحدود: غيابه كان بيرجّع `in_window` من
  -- `edit_window_state`، فأي كاشير يشيل الحقل يعدّل أو يلغي فاتورة قديمة من غير
  -- مهلة ولا مراجعة. والحدود بتمنع ساعة جهاز مقدّمة أو مرجّعة توسّع النافذة
  -- (GLM منخفض-9، والمتكيف).
  v_performed := public.safe_timestamptz(p_payload->>'performed_at');
  if v_performed is null then
    return 'bad_payload';
  end if;
  -- (ميوز جولة 15) الحد الأدنى اللي كان هنا (٣٠ يوم) كان بيقفل اعتماد المالك
  -- لبطاقة قديمة: decide_review بيعيد التحقق بنفس performed_at، فبطاقة اتأخر
  -- قرارها ٣١ يوم كانت تترفض بدل ما تتنفذ، ونفس الحكاية لعملية أوفلاين اتأخر
  -- رفعها. المهلة نفسها هي اللي بتحمي التطبيق المباشر، والباقي بيروح
  -- late_arrival للمراجعة. الفحص الباقي: وقت في المستقبل بعيد = حمولة مشوّهة.
  if v_performed > now() + interval '1 day' then
    return 'bad_payload';
  end if;

  -- ---------- المسامحة (بند 11): نوع مستقل، مالك بس ----------
  if p_kind = 'forgive_customer_debt' then
    if p_role is distinct from 'owner' then
      return 'permission_denied';
    end if;
    begin
      v_customer_id := (p_payload->>'customer_id')::uuid;
    exception when others then
      v_customer_id := null;
    end;
    select * into v_customer_row
    from public.customers c where c.id = v_customer_id and c.shop_id = p_shop;
    if v_customer_row.id is null then
      return 'bad_payload';
    end if;
    if v_reason_text is null or char_length(v_reason_text) < 3 then
      return 'reason_required';
    end if;
    if not public.is_valid_piastres(p_payload->'amount', 1, 100000000) then
      return 'bad_payload';
    end if;
    v_amount := (p_payload->>'amount')::int;
    v_balance := public.customer_balance(p_shop, v_customer_id);
    if v_balance <= 0 then
      return 'nothing_to_forgive';
    end if;
    if v_amount > v_balance then
      return 'amount_exceeds_balance';
    end if;
    return null;
  end if;

  -- ---------- إلغاء التحصيل (بند 6) ----------
  if p_kind = 'void_collection' then
    begin
      v_entry_id := coalesce(p_payload->>'entry_id', p_payload->>'collection_entry_id')::uuid;
    exception when others then
      v_entry_id := null;
    end;
    if v_entry_id is null then
      return 'bad_payload';
    end if;
    select * into v_entry
    from public.customer_ledger l
    where l.id = v_entry_id and l.shop_id = p_shop;
    if v_entry.id is null then
      return 'collection_not_found';
    end if;
    if v_entry.reason <> 'collection' then
      return 'collection_not_collection';
    end if;
    if exists (
      select 1 from public.customer_ledger l where l.reversed_ref_id = v_entry.id
    ) then
      return 'collection_already_void';
    end if;
    -- إلغاء تحصيل على فاتورة اتلغت: مفيش قيد يتعكس عليه.
    if v_entry.ref_id is not null and exists (
      select 1 from public.sales s where s.id = v_entry.ref_id and s.status = 'void'
    ) then
      return 'void_after_collection_conflict';
    end if;
    if p_role is distinct from 'owner' and v_entry.created_by is distinct from p_user then
      return 'not_collection_owner';
    end if;
    v_approval := coalesce(current_setting('app.review_approval', true), '') = 'on';
    v_window := public.edit_window_state(p_shop, p_role, v_entry.at, v_performed, v_received);
    if v_window = 'past_window' and not v_approval then
      return 'past_window';
    end if;
    if v_window = 'late_arrival' and not v_approval then
      return 'late_arrival';
    end if;
    if p_role is distinct from 'owner'
       and not public.has_cashier_permission(p_shop, p_role, 'void_collection') then
      return 'permission_denied';
    end if;
    return null;
  end if;

  -- ---------- أنواع الفاتورة: تحميل الحالة ----------
  begin
    v_sale_id := (p_payload->>'sale_id')::uuid;
  exception when others then
    v_sale_id := null;
  end;
  if v_sale_id is null then
    return 'bad_payload';
  end if;
  select * into v_sale
  from public.sales s where s.id = v_sale_id and s.shop_id = p_shop;
  if v_sale.id is null then
    return 'sale_not_found';
  end if;
  if v_sale.status = 'void' then
    return 'sale_already_void';
  end if;
  if v_sale.status <> 'final' then
    return 'sale_not_final';
  end if;
  -- الملكية (قرار عبده): الكاشير فواتيره هو بس، والمالك أي فاتورة.
  if p_role is distinct from 'owner' and v_sale.created_by is distinct from p_user then
    return 'not_sale_owner';
  end if;

  v_old_credit := v_sale.on_credit;
  v_old_paid := v_sale.paid_cash;
  v_anchor := coalesce(v_sale.finalized_at, v_sale.opened_at);
  v_device := nullif(btrim(coalesce(p_payload->>'device_code', '')), '');

  -- ---------- تعديل الفاتورة: الشكل والأرقام ----------
  if p_kind = 'edit_sale' then
    v_lines := p_payload->'lines';
    if v_lines is null or jsonb_typeof(v_lines) <> 'array' then
      return 'bad_payload';
    end if;
    v_count := jsonb_array_length(v_lines);
    if v_count < 1 or v_count > 100 then
      return 'bad_payload';
    end if;
    for v_item in select * from jsonb_array_elements(v_lines) loop
      if jsonb_typeof(v_item) <> 'object' then
        return 'bad_payload';
      end if;
      begin
        v_line_id := (v_item->>'line_id')::uuid;
      exception when others then
        v_line_id := null;
      end;
      if v_line_id is null then
        return 'bad_payload';
      end if;
      if v_line_id = any (v_seen) then
        return 'duplicate_line';
      end if;
      v_seen := v_seen || v_line_id;
      if jsonb_typeof(v_item->'removed') is distinct from 'boolean' then
        return 'bad_payload';
      end if;
      v_removed := (v_item->'removed')::boolean;
      if not public.is_valid_piastres(v_item->'qty', 0, 1000000) then
        return 'bad_payload';
      end if;
      v_qty := (v_item->>'qty')::int;
      if not public.is_valid_piastres(v_item->'price', 1, 10000000) then
        return 'bad_price';
      end if;
      v_price := (v_item->>'price')::int;
      v_orig := v_price;
      if v_item ? 'original_price' and jsonb_typeof(v_item->'original_price') <> 'null' then
        if not public.is_valid_piastres(v_item->'original_price', 0, 10000000) then
          return 'bad_payload';
        end if;
        v_orig := (v_item->>'original_price')::int;
      end if;
      v_unit := v_item->>'unit';

      select * into v_line
      from public.sale_lines l
      where l.id = v_line_id and l.sale_id = v_sale_id;

      if v_line.id is null then
        -- سطر جديد: الصنف لازم يكون في المحل، والوحدة من الصنف مش من الحمولة.
        if v_item->>'product_id' is null then
          return 'bad_payload';
        end if;
        select p.unit, p.price into v_product_unit, v_product_price
        from public.products p
        where p.id = (v_item->>'product_id')::uuid and p.shop_id = p_shop;
        if v_product_unit is null then
          return 'bad_payload';
        end if;
        -- السعر الأصلي لسطر جديد من الصنف نفسه مش من الحمولة (بند 1): القادم من
        -- العميل كان يقدر يخفي تخفيضًا عن سعر المنتج بـ`original_price = price`.
        v_orig := coalesce(v_product_price, v_orig);
        -- الوحدة من الصنف لما الحمولة تسيبها: من غيرها كان الإجمالي بيتحسب
        -- بمعادلة القطعة لسطر كيلو (مراجعة ميوز، متوسط).
        v_unit := coalesce(v_unit, v_product_unit);
        if v_unit is not null and v_unit <> v_product_unit then
          return 'unit_mismatch';
        end if;
        if v_removed then
          return 'bad_payload';
        end if;
        if v_qty < 1 then
          return 'bad_payload';
        end if;
      else
        if v_line.removed_at is not null then
          -- سطر مشال فعلًا: الحمولة اللي بتجيبه «مشال» برضه مفيش تغيير عليه،
          -- وبنتخطاه. قبل كده أي فاتورة اتشال منها سطر كانت بتتقفل للأبد، لأن
          -- العميل بيبعت كل سطوره — المشالة معاها — فكانت بترجع line_removed
          -- في كل تعديل بعد كده. الإرجاع نفسه لسه ممنوع (بند 1).
          if not v_removed then
            return 'line_removed';
          end if;
          continue;
        end if;
        if v_unit is not null and v_unit <> v_line.unit then
          return 'unit_mismatch';
        end if;
      end if;

      if not v_removed then
        if v_qty < 1 then
          return 'bad_payload';
        end if;
        v_total := v_total + public.sale_line_total(
          coalesce(v_unit, v_line.unit), v_qty, v_price
        );
      end if;
    end loop;

    -- سطر حيّ مش موجود في الحمولة = حذف صامت: كان بيخرج من الإجمالي ويفضل
    -- حي في الفاتورة. الشيل لازم يكون صريح بـ`removed: true` (بند 1).
    if exists (
      select 1 from public.sale_lines l
      where l.sale_id = v_sale_id
        and l.removed_at is null
        and not exists (
          select 1 from jsonb_array_elements(v_lines) i
          where (i->>'line_id')::uuid = l.id
        )
    ) then
      return 'lines_incomplete';
    end if;

    -- الفحص قبل التحويل: `::int` على "abc" أو 1.5 كان بيرمي استثناء ويعلّق
    -- طابور الجهاز بدل ما يرفض (مراجعة ميوز، عالي-7).
    if p_payload ? 'paid_cash' and not public.is_valid_piastres(p_payload->'paid_cash', 0, 100000000) then
      return 'bad_payload';
    end if;
    if p_payload ? 'on_credit' and not public.is_valid_piastres(p_payload->'on_credit', 0, 100000000) then
      return 'bad_payload';
    end if;
    v_paid := coalesce((p_payload->>'paid_cash')::int, v_sale.paid_cash);
    v_credit := coalesce((p_payload->>'on_credit')::int, v_sale.on_credit);
    if p_payload ? 'total' and jsonb_typeof(p_payload->'total') <> 'null' then
      if not public.is_valid_piastres(p_payload->'total', 0, 100000000) then
        return 'bad_payload';
      end if;
      if (p_payload->>'total')::int <> v_total then
        return 'total_mismatch';
      end if;
    end if;
    if v_total <> v_paid + v_credit then
      return 'total_mismatch';
    end if;
    if v_paid > v_total then
      return 'payment_exceeds_total';
    end if;

    v_customer := v_sale.customer_id;
    if p_payload ? 'customer_id' then
      if jsonb_typeof(p_payload->'customer_id') = 'null' then
        v_customer := null;
      else
        begin
          v_customer_id := (p_payload->>'customer_id')::uuid;
        exception when others then
          v_customer_id := null;
        end;
        if v_customer_id is null then
          return 'bad_payload';
        end if;
        select * into v_customer_row
        from public.customers c where c.id = v_customer_id and c.shop_id = p_shop;
        if v_customer_row.id is null then
          return 'bad_payload';
        end if;
        v_customer := v_customer_id;
      end if;
    end if;
    if v_credit > 0 and v_customer is null then
      return 'credit_without_customer';
    end if;

    -- مفيش تغيير = مفيش عملية (بند 5).
    if v_total = v_sale.total and v_paid = v_sale.paid_cash and v_credit = v_sale.on_credit
       and v_customer is not distinct from v_sale.customer_id
       and public.sale_open_lines_digest(v_sale_id) = public.edit_lines_digest(v_sale_id, v_lines)
       -- (م-٥ب) الشيل الجديد بس هو اللي بيمنع «مفيش تغيير»: سطر مشال في الحمولة
       -- ولسه حي في القاعدة. الشرط القديم كان بيسأل عن أي سطر مشال في الحمولة،
       -- فأي فاتورة فيها سطر متشال قبل كده كانت بتتجاوز فحص no_change للأبد
       -- وتعيد كتابة removed_at وremoved_by.
       and not exists (
         select 1
         from jsonb_array_elements(v_lines) i
         join public.sale_lines l
           on l.id = (i->>'line_id')::uuid and l.sale_id = v_sale_id
         where coalesce((i->>'removed')::boolean, false)
           and l.removed_at is null
       ) then
      return 'no_change';
    end if;
  end if;

  -- ---------- تغيير العميل (بند 1): العميل الجديد لازم يكون عميل المحل ----------
  -- قبل كده كان النوع ده بيعدّي من غير ما يقرا `customer_id` خالص: أي معرّف عميل
  -- (حتى من محل تاني أو معرّف مش موجود) كان بيتقبل ويتبعت للتنفيذ.
  if p_kind = 'change_customer' then
    if jsonb_typeof(p_payload->'customer_id') = 'null'
       or nullif(btrim(coalesce(p_payload->>'customer_id', '')), '') is null then
      return 'bad_payload';
    end if;
    begin
      v_customer_id := (p_payload->>'customer_id')::uuid;
    exception when others then
      return 'bad_payload';
    end;
    select * into v_customer_row
    from public.customers c where c.id = v_customer_id and c.shop_id = p_shop;
    if v_customer_row.id is null then
      return 'bad_payload';
    end if;
    if v_customer_id = v_sale.customer_id then
      return 'no_change';
    end if;
    v_customer := v_customer_id;
    v_paid := v_sale.paid_cash;
    v_credit := v_sale.on_credit;
  end if;

  -- ---------- النافذة الزمنية ----------
  -- موافقة المالك على بطاقة تأخر/جهاز بتعدّي المهلة والجهاز بقراره، وبصلاحية
  -- الكاشير نفسها — مش بصلاحية المالك، وإلا القرار بيمنح صلاحيات ما كانتش
  -- عنده (مراجعة ميوز، جولة 2 عالي-5).
  v_approval := coalesce(current_setting('app.review_approval', true), '') = 'on';
  -- (ميوز جولة 15) «قبل الفاتورة» ما بقاش رفضًا نهائيًا: ساعة جهاز متأخرة
  -- دقايق عن ختم السيرفر كانت بترفض تعديلًا شرعيًا. بتروح مراجعة صاحب المحل
  -- يحسمها، وبعد موافقته (`app.review_approval`) لازم تعدّي — الفحص هنا بعد
  -- قراءة الموافقة، مش قبلها، وإلا القرار بيلف على نفسه للأبد.
  if v_performed < v_anchor and not v_approval then
    return 'late_arrival';
  end if;
  v_window := public.edit_window_state(p_shop, p_role, v_anchor, v_performed, v_received);
  if v_window = 'past_window' and not v_approval then
    return 'past_window';
  end if;
  v_late := (v_window = 'late_arrival') and not v_approval;

  -- تعديل من جهاز تاني (بند 1): مراجعة، مش رفض.
  if not v_approval
     and v_device is not null and v_sale.owner_device_code is not null
     and v_device <> v_sale.owner_device_code then
    return 'owner_changed';
  end if;

  -- ---------- الأساس: rev واللقطة ----------
  if p_payload ? 'base_rev' and jsonb_typeof(p_payload->'base_rev') <> 'null' then
    if jsonb_typeof(p_payload->'base_rev') <> 'number' then
      return 'bad_payload';
    end if;
    -- رقم عشري أو أكبر من int كان بيرمي استثناء جوه التحقق (مراجعة ميوز، عالي-7).
    if (p_payload->>'base_rev') !~ '^[0-9]{1,9}$' then
      return 'bad_payload';
    end if;
    if (p_payload->>'base_rev')::int <> v_sale.rev then
      return 'sale_rev_conflict';
    end if;
  end if;
  v_base := p_payload->'base_snapshot';
  if v_base is null or jsonb_typeof(v_base) <> 'object' then
    return 'bad_payload';
  end if;
  -- حقول اللقطة لازم تكون أرقام صحيحة، وإلا التحويل بيرمي (مراجعة ميوز، عالي-7).
  if not (
    coalesce(v_base->>'rev', '') ~ '^[0-9]{1,9}$'
    and coalesce(v_base->>'total', '') ~ '^[0-9]{1,9}$'
    and coalesce(v_base->>'paid_cash', '') ~ '^[0-9]{1,9}$'
    and coalesce(v_base->>'on_credit', '') ~ '^[0-9]{1,9}$'
  ) then
    return 'bad_payload';
  end if;
  v_digest := public.sale_edit_lines_digest(v_sale_id);
  if coalesce((v_base->>'rev')::int, -1) <> v_sale.rev
     or coalesce((v_base->>'total')::int, -1) <> v_sale.total
     or coalesce((v_base->>'paid_cash')::int, -1) <> v_sale.paid_cash
     or coalesce((v_base->>'on_credit')::int, -1) <> v_sale.on_credit
     or coalesce((v_base->>'lines_digest'), '') <> v_digest
     or (v_base->>'customer_id') is distinct from (v_sale.customer_id::text) then
    return 'stale_base';
  end if;

  -- ---------- الصلاحيات ----------
  if p_kind = 'edit_sale' then
    v_required := public.edit_required_permissions(p_shop, v_sale_id, p_payload);
  elsif p_kind = 'void_sale' then
    -- بند 6: الإلغاء صلاحية صريحة (void_sale)، ومكانها التحقق مش الشاشة.
    v_required := array['void_sale']::text[];
  elsif p_kind = 'change_customer' then
    v_required := array['change_customer']::text[];
  else
    v_required := array[]::text[];
  end if;
  foreach v_perm in array v_required loop
    if not public.has_cashier_permission(p_shop, p_role, v_perm) then
      if v_late then
        return 'late_arrival';
      end if;
      return 'permission_denied';
    end if;
  end loop;

  -- ---------- التسوية: الفائض ----------
  if p_kind = 'edit_sale' then
    if v_customer is distinct from v_sale.customer_id then
      -- تعديل بيغيّر العميل: الدين اللي بيتشال هو دين العميل القديم، فالفائض
      -- بيتحسب عليه هو مش على الجديد (مراجعة ميوز، جولة ٢ عالي-3).
      v_balance_after := public.customer_balance(p_shop, v_sale.customer_id);
      if v_sale.customer_id is not null then
        v_balance_after := v_balance_after - v_old_credit;
      end if;
    else
      v_balance_after := public.customer_balance(p_shop, v_customer);
      v_balance_after := v_balance_after + (v_credit - v_old_credit);
    end if;
  elsif p_kind = 'void_sale' then
    v_balance_after := public.customer_balance(p_shop, v_sale.customer_id);
    if v_sale.customer_id is not null then
      v_balance_after := v_balance_after - v_old_credit;
    end if;
  else
    v_balance_after := public.customer_balance(p_shop, v_sale.customer_id);
    if v_sale.customer_id is not null then
      v_balance_after := v_balance_after - v_old_credit;
    end if;
  end if;
  v_surplus := greatest(0, -v_balance_after);
  if v_surplus > 0 and v_settle is null then
    return 'settle_required';
  end if;
  if v_settle = 'refund' then
    -- (ع-٤) الرد النقدي للمالك بس، مش «مفتاح يقدر المالك يفتحه»: المفتاح
    -- `refund_customer_credit` كان معرّفًا كقابل للمنح وبلا استثناء في شاشة
    -- الصلاحيات، ففتحه خطأً كان بيمنح الكاشير رد نقدي — خلافًا لقرار «الرد للمالك
    -- فقط» وخلافًا لـ`forgive_customer_debt` المحروسة بالدور.
    if p_role is distinct from 'owner' then
      return 'permission_denied';
    end if;
    if v_refund <= 0 then
      return 'bad_payload';
    end if;
    if v_refund > v_surplus then
      return 'refund_exceeds_surplus';
    end if;
  end if;

  if v_late then
    return 'late_arrival';
  end if;
  return null;
exception when others then
  -- شبكة أمان (مراجعة ميوز، عالي-7): أي استثناء شكلي — تحويل uuid أو رقم غلط —
  -- كان بيلغي المعاملة كلها بما فيها صف `applied_ops`، فالجهاز يعيد المحاولة
  -- بلا نهاية والعملية تعلّق. الرفض النظيف بيخرج من الطابور.
  return 'bad_payload';
end;
$$;

revoke all on function public.validate_edit_operation(uuid, uuid, text, text, jsonb) from public;
revoke all on function public.validate_edit_operation(uuid, uuid, text, text, jsonb)
  from anon, authenticated;

-- ---------- (5) التنفيذ: الأثر الكامل في معاملة واحدة ----------
--
-- كل قيد بياخد business_date يوم الحدث (تعديل/إلغاء/إلغاء تحصيل = النهاردة)،
-- ومبيعات الفاتورة تفضل في يومها الأصلي (القسم 2).
create or replace function public.execute_edit_operation(
  p_shop uuid, p_user uuid, p_role text, p_kind text, p_payload jsonb, p_op_id uuid
)
returns int
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_sale public.sales%rowtype;
  v_line public.sale_lines%rowtype;
  v_entry public.customer_ledger%rowtype;
  v_product public.products%rowtype;
  v_customer_row public.customers%rowtype;
  v_sale_id uuid;
  v_entry_id uuid;
  v_line_id uuid;
  v_customer uuid;
  v_old_customer uuid;
  v_total int := 0;
  v_paid int;
  v_credit int;
  v_old_paid int;
  v_old_credit int;
  v_qty int;
  v_price int;
  v_orig int;
  v_unit text;
  v_removed boolean;
  v_item jsonb;
  v_before jsonb;
  v_after jsonb;
  v_today date;
  v_delta int;
  v_amount int;
  v_balance_after int;
  v_surplus int;
  -- صاحب الفائض: اللي عليه الدين اللي بيتشال. في تغيير العميل ده العميل القديم،
  -- مش الجديد (بند 4): الفائض بيرد لصاحب الدين اللي اتشال.
  v_surplus_customer uuid;
  v_refund int := 0;
  v_settle text := p_payload->>'settle';
  v_limit int;
  v_reason text := nullif(btrim(coalesce(p_payload->>'reason', '')), '');
  v_summary text;
  v_ledger_id uuid;
  v_new_rev int;
  v_lock_customer uuid;
begin
  -- (م-١) يوم العمل بتوقيت القاهرة مش منطقة الجلسة: `::date` على timestamptz
  -- بيحوّل بمنطقة الجلسة (UTC)، فكل تعديل أو إلغاء أو رد بين 00:00 و02:00
  -- (03:00 صيفًا) كان بيتسجل بتاريخ اليوم السابق.
  v_today := coalesce(
    (public.safe_timestamptz(p_payload->>'performed_at') at time zone 'Africa/Cairo')::date,
    (now() at time zone 'Africa/Cairo')::date
  );

  -- ---------- مسامحة الدين (بند 11) ----------
  if p_kind = 'forgive_customer_debt' then
    v_customer := (p_payload->>'customer_id')::uuid;
    v_amount := (p_payload->>'amount')::int;
    -- (ع-٧) نفس قفل العميل الاستشاري اللي عمليات الفاتورة بتاخده. قفل الصف
    -- (`for update`) كان ما بيحجبش القفل الاستشاري، فمسامحة ورد نقدي متزامنين
    -- على نفس العميل كانوا يقراوا الرصيد قبل التزام التاني.
    perform pg_advisory_xact_lock(hashtext('customer:' || v_customer::text));
    -- إعادة الفحص بعد القفل: الرصيد اللي التحقق شافه ممكن يكون اتغير قبل القفل،
    -- ومسامحتان بنفس الرصيد كانت بتنزّل الرصيد سالب.
    if public.customer_balance(p_shop, v_customer) < v_amount then
      raise exception 'forgive_exceeds_balance';
    end if;
    v_ledger_id := gen_random_uuid();
    insert into public.customer_ledger
      (id, shop_id, customer_id, amount, reason, ref_id, business_date, at, note, created_by)
    values (
      v_ledger_id, p_shop, v_customer, -v_amount, 'adjust', p_op_id, v_today, now(),
      v_reason, p_user
    );
    perform public.write_entity_revision(
      p_shop, 'customer_ledger', v_ledger_id, null,
      jsonb_build_object(
        'customer_id', v_customer, 'amount', -v_amount, 'reason', 'adjust',
        'ref_id', p_op_id, 'note', v_reason
      ),
      p_kind, p_user, p_op_id
    );
    select * into v_customer_row from public.customers c where c.id = v_customer;
    insert into public.op_log (id, shop_id, at, "by", kind, ref_type, ref_id, summary, scope, flags)
    values (
      p_op_id, p_shop, now(), p_user, p_kind, 'customer', v_customer,
      'مسامحة دين: ' || v_customer_row.name || ' = ' || v_amount::text,
      'owner',
      jsonb_build_object(
        'ledger_id', v_ledger_id, 'amount', v_amount,
        'balance_after', public.customer_balance(p_shop, v_customer)
      )
    );
    return 1;
  end if;

  -- ---------- إلغاء التحصيل (بند 6) ----------
  if p_kind = 'void_collection' then
    v_entry_id := coalesce(p_payload->>'entry_id', p_payload->>'collection_entry_id')::uuid;
    select * into v_entry
    from public.customer_ledger l where l.id = v_entry_id and l.shop_id = p_shop;
    perform pg_advisory_xact_lock(hashtext('customer:' || v_entry.customer_id::text));
    -- (م-٥) إعادة الفحص بعد القفل: التحقق شاف الحالة قبل القفل، فالسباق كان
    -- بيرمي `23505` (قيد عكس مكرر) ويتحول لمراجعة `server_error` بدل رفض نظيف
    -- `collection_already_void`، وإلغاء تحصيل على فاتورة اتلغت بعد التحقق كان
    -- بيكتب قيد عكس على فاتورة ملغية.
    if exists (
      select 1 from public.customer_ledger l where l.reversed_ref_id = v_entry.id
    ) then
      raise exception 'collection_already_void';
    end if;
    if v_entry.ref_id is not null and exists (
      select 1 from public.sales s where s.id = v_entry.ref_id and s.status = 'void'
    ) then
      raise exception 'void_after_collection_conflict';
    end if;
    v_ledger_id := gen_random_uuid();
    insert into public.customer_ledger
      (id, shop_id, customer_id, amount, reason, ref_id, reversed_ref_id, business_date, at, note,
       created_by)
    values (
      v_ledger_id, p_shop, v_entry.customer_id, -v_entry.amount, 'collection_void', p_op_id,
      v_entry.id, v_today, now(), v_reason, p_user
    );
    perform public.write_entity_revision(
      p_shop, 'customer_ledger', v_ledger_id,
      jsonb_build_object(
        'customer_id', v_entry.customer_id, 'amount', v_entry.amount,
        'reason', v_entry.reason, 'business_date', v_entry.business_date
      ),
      jsonb_build_object(
        'customer_id', v_entry.customer_id, 'amount', -v_entry.amount,
        'reason', 'collection_void', 'reversed_ref_id', v_entry.id,
        'business_date', v_today
      ),
      p_kind, p_user, p_op_id
    );
    insert into public.op_log (id, shop_id, at, "by", kind, ref_type, ref_id, summary, scope, flags)
    values (
      p_op_id, p_shop, now(), p_user, p_kind, 'customer_ledger', v_entry.id,
      'إلغاء تحصيل: ' || abs(v_entry.amount)::text, 'shared',
      jsonb_build_object(
        'collection_void', true, 'amount', -v_entry.amount,
        'balance_after', public.customer_balance(p_shop, v_entry.customer_id)
      )
    );
    return 1;
  end if;

  -- ---------- أنواع الفاتورة ----------
  v_sale_id := (p_payload->>'sale_id')::uuid;
  select * into v_sale from public.sales s where s.id = v_sale_id and s.shop_id = p_shop;
  v_old_paid := v_sale.paid_cash;
  v_old_credit := v_sale.on_credit;
  v_old_customer := v_sale.customer_id;

  -- ترتيب الأقفال ثابت: الفاتورة الأولى، وبعدها العملاء بترتيب المعرّف.
  perform pg_advisory_xact_lock(hashtext('sale_edit:' || v_sale_id::text));
  -- إعادة القراءة بعد القفل: عملية تانية كانت مستنية القفل بتنفّذ على أساس مات،
  -- والتحقق اللي عدّى قبل القفل مش حجة بعده. الأساس اللي اتبنى عليه الطلب لازم
  -- يكون لسه هو الحالي، وإلا رفض نظيف بدل قيود محسوبة من أساس ميت.
  select * into v_sale from public.sales s where s.id = v_sale_id and s.shop_id = p_shop;
  if jsonb_typeof(p_payload->'base_snapshot') = 'object'
     and coalesce((p_payload->'base_snapshot'->>'rev')::int, -1) <> v_sale.rev then
    raise exception 'sale_rev_conflict';
  end if;
  v_old_paid := v_sale.paid_cash;
  v_old_credit := v_sale.on_credit;
  v_old_customer := v_sale.customer_id;

  v_customer := v_sale.customer_id;
  if p_payload ? 'customer_id' then
    v_customer := case
      when jsonb_typeof(p_payload->'customer_id') = 'null' then null
      else (p_payload->>'customer_id')::uuid
    end;
  end if;
  -- (ع-٧) قفل العميل واحد في كل المسارات (الفاتورة، التحصيل، المسامحة)، وبترتيب
  -- المعرّف. قبل كده كان `change_customer` يقفل القديم وبعده الجديد من غير ترتيب،
  -- فعمليتان متزامنتان بيتقفلوا بالعكس ويحصل deadlock.
  for v_lock_customer in
    select c from unnest(array[v_old_customer, v_customer]) as c
    where c is not null
    group by c
    order by c
  loop
    perform pg_advisory_xact_lock(hashtext('customer:' || v_lock_customer::text));
  end loop;

  v_before := jsonb_build_object(
    'sale', to_jsonb(v_sale),
    'lines', coalesce((
      select jsonb_agg(to_jsonb(l) order by l.id) from public.sale_lines l
      where l.sale_id = v_sale_id
    ), '[]'::jsonb),
    'payments', coalesce((
      select jsonb_agg(to_jsonb(p) order by p.id) from public.sale_payments p
      where p.sale_id = v_sale_id
    ), '[]'::jsonb)
  );

  if p_kind = 'edit_sale' then
    for v_item in select * from jsonb_array_elements(p_payload->'lines') loop
      v_line_id := (v_item->>'line_id')::uuid;
      v_qty := (v_item->>'qty')::int;
      v_price := (v_item->>'price')::int;
      v_removed := (v_item->'removed')::boolean;
      v_unit := nullif(v_item->>'unit', '');
      select * into v_line
      from public.sale_lines l where l.id = v_line_id and l.sale_id = v_sale_id;
      if v_line.id is null then
        -- سطر جديد: الاسم والسعر الأصلي من الصنف، والوحدة من الصنف.
        select * into v_product
        from public.products p
        where p.id = (v_item->>'product_id')::uuid and p.shop_id = p_shop;
        v_unit := coalesce(v_unit, v_product.unit);
        -- السعر الأصلي من الصنف دايمًا: الحمولة ما تقدرش تخفي تخفيضًا
        -- (مراجعة ميوز، عالي-9).
        v_orig := coalesce(v_product.price, (v_item->>'original_price')::int);
        insert into public.sale_lines
          (id, shop_id, sale_id, product_id, name_snapshot, unit, qty,
           original_price_snapshot, price_snapshot, price_overridden, price_overridden_at,
           price_overridden_by, line_total, created_at, created_by)
        values (
          v_line_id, p_shop, v_sale_id, v_product.id, v_product.name, v_unit, v_qty,
          v_orig, v_price, (v_price <> v_orig),
          case when v_price <> v_orig then now() end,
          case when v_price <> v_orig then p_user end,
          public.sale_line_total(v_unit, v_qty, v_price), now(), p_user
        );
        v_total := v_total + public.sale_line_total(v_unit, v_qty, v_price);
      elsif v_removed then
        update public.sale_lines l
        set removed_at = now(), removed_by = p_user
        where l.id = v_line.id;
      else
        v_unit := coalesce(v_unit, v_line.unit);
        v_orig := v_line.original_price_snapshot;
        update public.sale_lines l
        set qty = v_qty,
            unit = v_unit,
            price_snapshot = v_price,
            price_overridden = (v_price <> v_orig),
            -- (م-٥ج) تعديل الكمية ما بيكتبش فوق حدث السعر: الحدث بيتغيّر لما السعر
            -- نفسه يتغيّر بس، وإلا تاب «سعر متغير» بيقول منفّذ ووقت غلط.
            price_overridden_at = case
              when v_price = v_line.price_snapshot then v_line.price_overridden_at
              when v_price <> v_orig then now()
              else null
            end,
            price_overridden_by = case
              when v_price = v_line.price_snapshot then v_line.price_overridden_by
              when v_price <> v_orig then p_user
              else null
            end,
            line_total = public.sale_line_total(v_unit, v_qty, v_price)
        where l.id = v_line.id;
        v_total := v_total + public.sale_line_total(v_unit, v_qty, v_price);
      end if;
    end loop;

    v_paid := coalesce((p_payload->>'paid_cash')::int, v_sale.paid_cash);
    v_credit := coalesce((p_payload->>'on_credit')::int, v_sale.on_credit);

    update public.sales s
    set total = v_total,
        paid_cash = v_paid,
        on_credit = v_credit,
        customer_id = v_customer,
        rev = s.rev + 1
    where s.id = v_sale_id;
    v_new_rev := v_sale.rev + 1;

    -- فرق النقدي (C1 − C0): موجب edit_extra، سالب edit_refund.
    v_delta := v_paid - v_old_paid;
    if v_delta <> 0 then
      insert into public.sale_payments
        (id, shop_id, sale_id, amount, kind, business_date, at, "by", created_by)
      values (
        gen_random_uuid(), p_shop, v_sale_id, v_delta,
        case when v_delta > 0 then 'edit_extra' else 'edit_refund' end,
        v_today, now(), p_user, p_user
      );
    end if;

    -- قيد الدفتر (القسم 2): نفس العميل → R1 − R0. عميل مختلف → −R0 على القديم
    -- و+R1 على الجديد، صراحةً مش فرق.
    if v_customer is not distinct from v_old_customer then
      v_amount := v_credit - v_old_credit;
      if v_amount <> 0 and v_customer is not null then
        insert into public.customer_ledger
          (id, shop_id, customer_id, amount, reason, ref_id, business_date, at, created_by)
        values (
          gen_random_uuid(), p_shop, v_customer, v_amount, 'adjust', p_op_id, v_today, now(),
          p_user
        );
      end if;
    else
      if v_old_customer is not null and v_old_credit <> 0 then
        insert into public.customer_ledger
          (id, shop_id, customer_id, amount, reason, ref_id, business_date, at, created_by)
        values (
          gen_random_uuid(), p_shop, v_old_customer, -v_old_credit, 'adjust', p_op_id, v_today,
          now(), p_user
        );
      end if;
      if v_customer is not null and v_credit <> 0 then
        insert into public.customer_ledger
          (id, shop_id, customer_id, amount, reason, ref_id, business_date, at, created_by)
        values (
          gen_random_uuid(), p_shop, v_customer, v_credit, 'adjust', p_op_id, v_today, now(),
          p_user
        );
      end if;
    end if;

    v_summary := 'تعديل فاتورة: ' || v_sale.receipt_no || ' = ' || v_total::text;
  elsif p_kind = 'void_sale' then
    update public.sales s
    set status = 'void',
        voided_at = now(),
        voided_by = p_user,
        void_reason = v_reason,
        rev = s.rev + 1
    where s.id = v_sale_id;
    v_new_rev := v_sale.rev + 1;
    v_total := v_sale.total;
    v_paid := v_sale.paid_cash;
    v_credit := v_sale.on_credit;

    if v_old_customer is not null and v_old_credit <> 0 then
      insert into public.customer_ledger
        (id, shop_id, customer_id, amount, reason, ref_id, business_date, at, note, created_by)
      values (
        gen_random_uuid(), p_shop, v_old_customer, -v_old_credit, 'void', p_op_id, v_today, now(),
        v_reason, p_user
      );
    end if;
    if v_old_paid <> 0 then
      insert into public.sale_payments
        (id, shop_id, sale_id, amount, kind, business_date, at, "by", created_by)
      values (
        gen_random_uuid(), p_shop, v_sale_id, -v_old_paid, 'void_refund', v_today, now(), p_user,
        p_user
      );
    end if;
    v_summary := 'إلغاء فاتورة: ' || v_sale.receipt_no;
  else
    -- تغيير العميل (نوع مستقل): sales.customer_id وبس، والدفتر صراحةً.
    update public.sales s
    set customer_id = v_customer, rev = s.rev + 1
    where s.id = v_sale_id;
    v_new_rev := v_sale.rev + 1;
    v_total := v_sale.total;
    v_paid := v_sale.paid_cash;
    v_credit := v_sale.on_credit;
    if v_old_customer is not null and v_old_credit <> 0 then
      insert into public.customer_ledger
        (id, shop_id, customer_id, amount, reason, ref_id, business_date, at, created_by)
      values (
        gen_random_uuid(), p_shop, v_old_customer, -v_old_credit, 'adjust', p_op_id, v_today, now(),
        p_user
      );
    end if;
    if v_customer is not null and v_credit <> 0 then
      insert into public.customer_ledger
        (id, shop_id, customer_id, amount, reason, ref_id, business_date, at, created_by)
      values (
        gen_random_uuid(), p_shop, v_customer, v_credit, 'adjust', p_op_id, v_today, now(),
        p_user
      );
    end if;
    v_summary := 'تغيير عميل فاتورة: ' || v_sale.receipt_no;
  end if;

  -- ---------- الفائض: رصيد دائن أو رد نقدي (القسم 2) ----------
  v_surplus_customer := case
    when p_kind = 'change_customer' then v_old_customer
    when v_customer is distinct from v_old_customer then v_old_customer
    else v_customer
  end;
  if v_surplus_customer is not null then
    v_balance_after := public.customer_balance(p_shop, v_surplus_customer);
  else
    v_balance_after := 0;
  end if;
  v_surplus := greatest(0, -v_balance_after);
  v_refund := coalesce((p_payload->>'refund_amount')::int, 0);
  -- إعادة فحص الرد بعد الأقفال: الرصيد اللي التحقق شافه ممكن يكون اتغير
  -- (مراجعة ميوز، جولة 2 عالي-6).
  if v_settle = 'refund' and v_refund > v_surplus then
    raise exception 'refund_exceeds_surplus';
  end if;
  if v_settle = 'refund' and v_refund > 0 then
    insert into public.sale_payments
      (id, shop_id, sale_id, amount, kind, business_date, at, "by", created_by)
    values (
      gen_random_uuid(), p_shop, v_sale_id, -v_refund, 'customer_refund', v_today, now(), p_user,
      p_user
    );
    -- الفائض بيرد على صاحب الدين اللي اتشال (بند 4). في تغيير العميل ده العميل
    -- القديم؛ قبل كده كان القيد بيتكتب على الجديد، فالفلوس كانت بتتحسب لمين مكانش
    -- عليه الدين أصلًا.
    insert into public.customer_ledger
      (id, shop_id, customer_id, amount, reason, ref_id, business_date, at, note, created_by)
    values (
      gen_random_uuid(), p_shop, v_surplus_customer, v_refund, 'adjust', p_op_id, v_today, now(),
      'رد فائض نقدي', p_user
    );
  end if;

  -- ---------- عدّى الحد (بند 1): Σ الدفتر بعد القيد > الحد ----------
  if v_customer is not null then
    select * into v_customer_row from public.customers c where c.id = v_customer;
    v_limit := v_customer_row.credit_limit;
    if v_limit is not null and public.customer_balance(p_shop, v_customer) > v_limit then
      update public.sales s
      set over_limit = true,
          over_limit_at = coalesce(s.over_limit_at, now())
      where s.id = v_sale_id;
    end if;
  end if;

  v_after := jsonb_build_object(
    'sale', (select to_jsonb(s) from public.sales s where s.id = v_sale_id),
    'lines', coalesce((
      select jsonb_agg(to_jsonb(l) order by l.id) from public.sale_lines l
      where l.sale_id = v_sale_id
    ), '[]'::jsonb),
    'payments', coalesce((
      select jsonb_agg(to_jsonb(p) order by p.id) from public.sale_payments p
      where p.sale_id = v_sale_id
    ), '[]'::jsonb)
  );

  perform public.write_entity_revision(
    p_shop, 'sale', v_sale_id, v_before, v_after,
    case p_kind when 'void_sale' then 'void'
                when 'change_customer' then 'change_customer'
                else 'edit' end,
    p_user, p_op_id
  );

  insert into public.op_log (id, shop_id, at, "by", kind, ref_type, ref_id, summary, scope, flags)
  values (
    p_op_id, p_shop, now(), p_user, p_kind, 'sale', v_sale_id, v_summary, 'shared',
    jsonb_build_object(
      'edit', p_kind = 'edit_sale',
      'void', p_kind = 'void_sale',
      'rev', v_new_rev,
      'total', v_total,
      'paid_cash', v_paid,
      'on_credit', v_credit,
      'cash_delta', v_paid - v_old_paid,
      'credit_delta', case
        when v_customer is not distinct from v_old_customer then v_credit - v_old_credit
        else v_credit
      end,
      'refund', v_refund,
      'surplus', v_surplus,
      'customer_id', v_customer
    )
  );

  return 1;
end;
$$;

revoke all on function public.execute_edit_operation(uuid, uuid, text, text, jsonb, uuid) from public;
revoke all on function public.execute_edit_operation(uuid, uuid, text, text, jsonb, uuid)
  from anon, authenticated;

-- ---------- (6) إعداد مهلة التراجع: التحقق والتنفيذ ----------
--
-- بند 4: إعداد واحد بالدقايق (مش أيام)، في المفاتيح المغلقة، بواجهة للمالك،
-- وبيتزامن لكل الأجهزة لأنه حاكم على سلوك الكاشير. المدى 0..10080.
-- القيمة بتتخزن `{minutes, at, history}` — الـtrigger في 0077 هو اللي بيصون
-- `at` و`history`، والدالتين دول بيتعاملوا مع `minutes` بس.
create or replace function public.validate_undo_setting(
  p_shop uuid, p_role text, p_payload jsonb
)
returns text
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_value jsonb := p_payload->'value';
  v_extra text;
begin
  if p_role is distinct from 'owner' then
    return 'owner_only';
  end if;
  -- (ل-2) مفاتيح الحمولة نفسها كمان: 0031 كان بيفحصها ومسار المرحلة 4 خد مكانه،
  -- فأي مفتاح زيادة كان بيعدّي من غير فحص.
  select string_agg(k, ',' order by k) into v_extra
  from jsonb_object_keys(p_payload) k
  where k <> all (array['op_id', 'kind', 'performed_at', 'key', 'value']);
  if v_extra is not null then
    return 'bad_payload';
  end if;
  if jsonb_typeof(v_value) <> 'object' or v_value is null then
    return 'bad_setting_value';
  end if;
  select string_agg(k, ',' order by k) into v_extra
  from jsonb_object_keys(v_value) k
  where k <> all (array['minutes']);
  if v_extra is not null then
    return 'bad_setting_value';
  end if;
  if jsonb_typeof(v_value->'minutes') <> 'number' then
    return 'bad_setting_value';
  end if;
  if not public.is_valid_piastres(v_value->'minutes', 0, 10080) then
    return 'bad_setting_value';
  end if;
  return null;
end;
$$;

revoke all on function public.validate_undo_setting(uuid, text, jsonb) from public;
revoke all on function public.validate_undo_setting(uuid, text, jsonb) from anon, authenticated;

create or replace function public.execute_undo_setting(
  p_shop uuid, p_user uuid, p_payload jsonb, p_op_id uuid
)
returns int
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_minutes int := (p_payload->'value'->>'minutes')::int;
  v_before jsonb;
  v_after jsonb;
  v_rows int := 0;
begin
  select to_jsonb(s) into v_before
  from public.settings s
  where s.shop_id = p_shop and s.key = 'cashier_undo_minutes';

  insert into public.settings (id, shop_id, key, value, created_by)
  values (gen_random_uuid(), p_shop, 'cashier_undo_minutes',
          jsonb_build_object('minutes', v_minutes), p_user)
  on conflict (shop_id, key) do update set value = excluded.value;
  get diagnostics v_rows = row_count;

  select to_jsonb(s) into v_after
  from public.settings s
  where s.shop_id = p_shop and s.key = 'cashier_undo_minutes';

  perform public.write_entity_revision(
    p_shop, 'setting', (select s.id from public.settings s
                        where s.shop_id = p_shop and s.key = 'cashier_undo_minutes'),
    v_before, v_after, 'update_setting', p_user, p_op_id
  );

  insert into public.op_log (id, shop_id, at, "by", kind, ref_type, ref_id, summary, scope, flags)
  values (
    p_op_id, p_shop, now(), p_user, 'update_setting', 'setting', p_shop,
    'مهلة التراجع: ' || v_minutes::text || ' دقيقة', 'owner',
    jsonb_build_object('key', 'cashier_undo_minutes', 'minutes', v_minutes)
  );

  return greatest(v_rows, 1);
end;
$$;

revoke all on function public.execute_undo_setting(uuid, uuid, jsonb, uuid) from public;
revoke all on function public.execute_undo_setting(uuid, uuid, jsonb, uuid)
  from anon, authenticated;

-- ---------- (7) apply_operation لأنواع المرحلة 4 ----------
-- أساس بطاقات الدفتر (تحصيل/مسامحة): مالهاش sale_id فـ`current` كان null
-- والبطاقة بتتعرض بلا عميل ولا مبلغ. الأساس هنا صف الدفتر نفسه، وللمالك بس
-- (نفس سياسة قراءة الفواتير في apply_edit_operation).
-- (ع-٥) التحويل الرقمي محروس هنا: `apply_edit_operation` بتنادي الدالة دي خارج
-- أي كتلة `exception`، فمعرّف مش UUID في حمولة `void_collection` أو
-- `forgive_customer_debt` كان بيرمي `22P02` ويلغي المعاملة كلها ويخرج العملية من
-- عقد الرفض النظيف.
-- (ل-٣) الجسم كان مكررًا حرفيًا في `ledger_card_state` و`ledger_card_base`؛
-- التنفيذ بقى هنا مرة واحدة والاتنين أغلفة.
create or replace function public.ledger_card_snapshot(p_shop uuid, p_kind text, p_payload jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_row public.customer_ledger%rowtype;
  v_customer public.customers%rowtype;
  v_id uuid;
begin
  if p_kind = 'void_collection' then
    if coalesce(p_payload->>'entry_id', p_payload->>'collection_entry_id') is null then
      return null;
    end if;
    begin
      v_id := coalesce(p_payload->>'entry_id', p_payload->>'collection_entry_id')::uuid;
    exception when others then
      return null;
    end;
    select * into v_row from public.customer_ledger l
    where l.id = v_id and l.shop_id = p_shop;
    if not found then
      return null;
    end if;
    return jsonb_build_object(
      'tables', jsonb_build_object('customer_ledger', jsonb_build_array(to_jsonb(v_row)))
    );
  end if;
  if p_kind = 'forgive_customer_debt' then
    if (p_payload->>'customer_id') is null then
      return null;
    end if;
    begin
      v_id := (p_payload->>'customer_id')::uuid;
    exception when others then
      return null;
    end;
    select * into v_customer from public.customers c
    where c.id = v_id and c.shop_id = p_shop;
    if not found then
      return null;
    end if;
    return jsonb_build_object(
      'tables', jsonb_build_object(
        'customers',
        jsonb_build_array(jsonb_build_object('id', v_customer.id, 'name', v_customer.name))
      )
    );
  end if;
  return null;
end;
$$;
revoke all on function public.ledger_card_snapshot(uuid, text, jsonb) from public;
revoke all on function public.ledger_card_snapshot(uuid, text, jsonb) from anon, authenticated;

create or replace function public.ledger_card_state(p_shop uuid, p_kind text, p_payload jsonb)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$ select public.ledger_card_snapshot(p_shop, p_kind, p_payload) $$;
revoke all on function public.ledger_card_state(uuid, text, jsonb) from public;
revoke all on function public.ledger_card_state(uuid, text, jsonb) from anon, authenticated;

-- نفس الأساس، بس من غير شرط المالك: ده اللي بيتخزن في `before_snapshot` وقت
-- توليد البطاقة. الشرط على `auth.uid()` بتاع المنادي كان بيخلي كل بطاقة كاشير
-- متأخر تتخزن null، لأن المنادي هو صاحب العملية مش المالك اللي هيقرر
-- (مراجعة ميوز، جولة 7 عالي-1). القراءة في الرد نفسه تفضل مقيدة بالمالك عبر
-- `ledger_card_state`، والدالة دي ممنوعة على anon/authenticated.
create or replace function public.ledger_card_base(p_shop uuid, p_kind text, p_payload jsonb)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$ select public.ledger_card_snapshot(p_shop, p_kind, p_payload) $$;
revoke all on function public.ledger_card_base(uuid, text, jsonb) from public;
revoke all on function public.ledger_card_base(uuid, text, jsonb) from anon, authenticated;

-- أساس البطاقة لأي نوع: الدفتر من صف الدفتر/العميل، والفاتورة من حالة الفاتورة.
-- قبل كده مسار العضو الموقوف كان بيستخدم `ledger_card_base` لوحده، فبطاقة
-- تعديل/إلغاء فاتورة لعضو موقوف كانت بتتخزن بلا أساس (مراجعة ميوز، جولة 9
-- عالي-2).
create or replace function public.card_base(p_shop uuid, p_kind text, p_payload jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_ledger jsonb;
  v_sale_id uuid;
begin
  v_ledger := public.ledger_card_base(p_shop, p_kind, p_payload);
  if v_ledger is not null then
    return v_ledger;
  end if;
  if (p_payload->>'sale_id') is null then
    return null;
  end if;
  begin
    v_sale_id := (p_payload->>'sale_id')::uuid;
  exception when others then
    return null;
  end;
  return public.sale_current_state(p_shop, v_sale_id);
end;
$$;
revoke all on function public.card_base(uuid, text, jsonb) from public;
revoke all on function public.card_base(uuid, text, jsonb) from anon, authenticated;

create or replace function public.apply_edit_operation(payload jsonb)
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
  v_stored text;
  v_reason text;
  v_rows int := 0;
  v_sale_id uuid;
  v_current jsonb;
  v_before jsonb;
  v_replay_current jsonb;
  v_dep jsonb;
  v_item jsonb;
  v_missing text;
  v_review text[] := array['stale_base', 'sale_rev_conflict', 'owner_changed',
                           'late_arrival'];
begin
  if v_user is null then
    return jsonb_build_object('status', 'rejected', 'reason', 'no_session');
  end if;
  begin
    v_op_id := (payload->>'op_id')::uuid;
  exception when others then
    return jsonb_build_object('status', 'rejected', 'reason', 'bad_op_id');
  end;

  insert into public.applied_ops (id, status, at) values (v_op_id, 'applied', now())
  on conflict (id) do nothing;
  get diagnostics v_marked = row_count;
  if v_marked = 0 then
    select a.status into v_stored from public.applied_ops a where a.id = v_op_id;
    -- إعادة إرسال عملية قديمة: الرد لازم يطابق رد 0032 في إنه بيرجّع حالة الفاتورة
    -- لصاحبها (المصالحة على الجهاز بتعتمد عليها)، ومن غيرها العملية تفضل بقيمها
    -- المتفائلة (مراجعة ميوز، متوسط).
    v_replay_current := null;
    if payload ? 'sale_id' and jsonb_typeof(payload->'sale_id') <> 'null' then
      begin
        v_sale_id := (payload->>'sale_id')::uuid;
      exception when others then
        v_sale_id := null;
      end;
      if v_sale_id is not null then
        select s.shop_id into v_shop
        from public.sales s
        where s.id = v_sale_id
          and (s.created_by = v_user or public.is_shop_owner(s.shop_id));
        if v_shop is not null then
          v_replay_current := public.sale_current_state(v_shop, v_sale_id);
        end if;
      end if;
    end if;
    return jsonb_build_object(
      'status', coalesce(v_stored, 'applied'),
      'reason', 'already_' || coalesce(v_stored, 'applied'),
      'op_id', v_op_id,
      'current', v_replay_current
    );
  end if;

  select count(*) into v_memberships
  from public.shop_members m
  where m.user_id = v_user and m.active and m.removed_at is null;

  if v_memberships = 0 then
    select m.shop_id into v_shop
    from public.shop_members m
    where m.user_id = v_user
    order by (m.removed_at is null) desc, m.active desc
    limit 1;
    if v_shop is null then
      update public.applied_ops set status = 'rejected' where id = v_op_id;
      return jsonb_build_object('status', 'rejected', 'reason', 'no_membership');
    end if;
    perform pg_advisory_xact_lock(hashtext('member_inactive_queue:' || v_user::text));
    if (
      select count(*) from public.review_queue q
      where q."by" = v_user and q.reason = 'member_inactive' and q.status = 'pending'
    ) >= 20 then
      perform public.mark_rejected(v_shop, v_user, v_op_id, coalesce(v_kind, 'unknown'),
                                  'queue_full', 'owner');
      return jsonb_build_object('status', 'rejected', 'reason', 'queue_full', 'op_id', v_op_id);
    end if;
    -- عضو موقوف: البطاقة كانت بتتخزن بلا أساس خالص، فالمالك كان بيقرر على
    -- «— / —». الأساس بيتحسب من صف الدفتر/العميل زي أي بطاقة تانية (مراجعة ميوز،
    -- جولة 8 عالي-1).
    perform public.enqueue_review(
      v_shop, v_user, v_op_id, coalesce(v_kind, 'unknown'), payload,
      public.card_base(v_shop, coalesce(v_kind, 'unknown'), payload),
      'member_inactive'
    );
    return jsonb_build_object('status', 'review', 'reason', 'member_inactive', 'op_id', v_op_id);
  end if;
  if v_memberships > 1 then
    update public.applied_ops set status = 'rejected' where id = v_op_id;
    return jsonb_build_object('status', 'rejected', 'reason', 'duplicate_membership');
  end if;

  select m.shop_id, m.role into v_shop, v_role
  from public.shop_members m
  where m.user_id = v_user and m.active and m.removed_at is null;

  if octet_length(payload::text) > 32768 then
    perform public.mark_rejected(v_shop, v_user, v_op_id, coalesce(v_kind, 'unknown'),
                                'bad_payload', 'owner');
    return jsonb_build_object('status', 'rejected', 'reason', 'bad_payload', 'op_id', v_op_id);
  end if;

  -- الاعتماديات (بند 1): عملية على أساس عملية لسه ما اترفعتش = رفض، والجهاز
  -- بيعيد المحاولة لما تعتمد. الفحص قبل التحقق عشان ما يتلخبطش مع stale_base.
  v_dep := payload->'depends_on';
  if v_dep is not null and jsonb_typeof(v_dep) = 'array' then
    for v_item in select * from jsonb_array_elements(v_dep) loop
      -- عنصر مش UUID كان بيرمي استثناء جوه البوابة ويعلّق الطابور
      -- (مراجعة ميوز، جولة 2 عالي-7).
      if coalesce(v_item #>> '{}', '')
         !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' then
        delete from public.applied_ops a where a.id = v_op_id;
        return jsonb_build_object(
          'status', 'rejected', 'reason', 'bad_payload', 'op_id', v_op_id
        );
      end if;
      if not exists (
        select 1 from public.applied_ops a
        where a.id = (v_item #>> '{}')::uuid and a.status = 'applied'
      ) then
        v_missing := v_item #>> '{}';
        -- الاعتمادية لسه ما اترفعتش: العملية ما تتستهلكش. كانت بتتعلّم `rejected`
        -- فإعادة الإرسال بنفس op_id ترجع `already_rejected` والعملية تضيع
        -- (مراجعة ميوز، متوسط). بنفك الحجز ونرجّع `deferred`، والعميل بيعتبرها
        -- إعادة محاولة (`readReply` بترجّع retry لأي حالة مش معروفة).
        delete from public.applied_ops a where a.id = v_op_id;
        return jsonb_build_object(
          'status', 'deferred', 'reason', 'dependency_pending', 'op_id', v_op_id,
          'missing', v_missing
        );
      end if;
    end loop;
  end if;

  v_sale_id := null;
  if payload ? 'sale_id' and jsonb_typeof(payload->'sale_id') <> 'null' then
    begin
      v_sale_id := (payload->>'sale_id')::uuid;
    exception when others then
      v_sale_id := null;
    end;
  end if;

  v_reason := public.validate_edit_operation(v_shop, v_user, v_role, v_kind, payload);
  -- حالة الفاتورة في الرد للقارئ المسموح له بس (بند 1). قبل كده الرد كان بيرجع
  -- الفاتورة وكل سطورها ودفعاتها وقيود دفتر عميلها مع أي رفض — حتى
  -- `not_sale_owner` — فكاشير كان يقدر يقرا فاتورة زميله وعميله بمعرفة المعرّف.
  v_current := case
    when v_sale_id is null then public.ledger_card_state(v_shop, v_kind, payload)
    when v_role = 'owner' then public.sale_current_state(v_shop, v_sale_id)
    when exists (
      select 1 from public.sales s
      where s.id = v_sale_id and s.shop_id = v_shop and s.created_by = v_user
    ) then public.sale_current_state(v_shop, v_sale_id)
    else null
  end;

  if v_reason is not null and v_reason = any (v_review) then
    v_before := case
      when v_sale_id is null then public.ledger_card_base(v_shop, v_kind, payload)
      else v_current
    end;
    perform public.enqueue_review(v_shop, v_user, v_op_id, v_kind, payload, v_before, v_reason);
    return jsonb_build_object(
      'status', 'review', 'reason', v_reason, 'op_id', v_op_id, 'current', v_current
    );
  end if;
  if v_reason is not null then
    perform public.mark_rejected(v_shop, v_user, v_op_id, v_kind, v_reason,
                                public.operation_reason_scope(v_reason));
    return jsonb_build_object(
      'status', 'rejected', 'reason', v_reason, 'op_id', v_op_id, 'current', v_current
    );
  end if;

  begin
    v_rows := public.execute_edit_operation(v_shop, v_user, v_role, v_kind, payload, v_op_id);
    if v_rows <> 1 then
      raise exception 'apply_edit_operation: لم يتم كتابة أي صف للعملية %', v_op_id;
    end if;
  exception when others then
    -- الحالتان اللي بيكشفهما القفل (بند 1 و11): تعارض الأساس بيروح مراجعة زي
    -- `sale_rev_conflict` في التحقق، والمسامحة اللي عدّت الرصيد بترجع رفض نظيف.
    if sqlerrm = 'sale_rev_conflict' then
      perform public.enqueue_review(v_shop, v_user, v_op_id, v_kind, payload, v_current, sqlerrm);
      return jsonb_build_object(
        'status', 'review', 'reason', sqlerrm, 'op_id', v_op_id, 'current', v_current
      );
    end if;
    if sqlerrm in ('forgive_exceeds_balance', 'refund_exceeds_surplus',
                   'collection_already_void', 'void_after_collection_conflict') then
      perform public.mark_rejected(v_shop, v_user, v_op_id, v_kind, sqlerrm,
                                  public.operation_reason_scope(sqlerrm));
      return jsonb_build_object(
        'status', 'rejected', 'reason', sqlerrm, 'op_id', v_op_id, 'current', v_current
      );
    end if;
    perform public.enqueue_review(v_shop, v_user, v_op_id, v_kind, payload, v_current, sqlerrm);
    -- (ل-٤) `current` كان بيسقط من رد الخطأ، فالجهاز ما كانش يعرف يرجع الصفوف
    -- لقيمتها الحقيقية بعد ما العملية راحت المراجعة.
    return jsonb_build_object(
      'status', 'review', 'reason', 'server_error', 'op_id', v_op_id, 'current', v_current
    );
  end;

  return jsonb_build_object(
    'status', 'applied',
    'op_id', v_op_id,
    'rows', v_rows,
    'rev', case when v_sale_id is null then null
                else (select s.rev from public.sales s where s.id = v_sale_id) end,
    'base_snapshot', case when v_sale_id is null then null
                          else public.sale_base_snapshot(v_shop, v_sale_id) end
  );
end;
$$;

revoke all on function public.apply_edit_operation(jsonb) from public;
revoke all on function public.apply_edit_operation(jsonb) from anon, authenticated;

-- إعداد المهلة بيمر بنفس الطابور، فبينفع أوفلاين زي أي عملية.
create or replace function public.apply_undo_setting(payload jsonb)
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
  v_op_id uuid;
  v_marked int := 0;
  v_stored text;
  v_reason text;
  v_rows int := 0;
begin
  if v_user is null then
    return jsonb_build_object('status', 'rejected', 'reason', 'no_session');
  end if;
  begin
    v_op_id := (payload->>'op_id')::uuid;
  exception when others then
    return jsonb_build_object('status', 'rejected', 'reason', 'bad_op_id');
  end;
  insert into public.applied_ops (id, status, at) values (v_op_id, 'applied', now())
  on conflict (id) do nothing;
  get diagnostics v_marked = row_count;
  if v_marked = 0 then
    select a.status into v_stored from public.applied_ops a where a.id = v_op_id;
    return jsonb_build_object(
      'status', coalesce(v_stored, 'applied'),
      'reason', 'already_' || coalesce(v_stored, 'applied'),
      'op_id', v_op_id
    );
  end if;
  select count(*) into v_memberships
  from public.shop_members m
  where m.user_id = v_user and m.active and m.removed_at is null;
  if v_memberships <> 1 then
    update public.applied_ops set status = 'rejected' where id = v_op_id;
    -- (ل-2) العضو الموقوف مش «مفيش عضوية»: ليه صف عضوية بس مش نشط، والرد لازم
    -- يقول كده بدل كود مضلل.
    return jsonb_build_object(
      'status', 'rejected',
      'reason', case
        when v_memberships > 1 then 'duplicate_membership'
        when exists (select 1 from public.shop_members m where m.user_id = v_user)
          then 'member_inactive'
        else 'no_membership'
      end
    );
  end if;
  select m.shop_id, m.role into v_shop, v_role
  from public.shop_members m
  where m.user_id = v_user and m.active and m.removed_at is null;

  v_reason := public.validate_undo_setting(v_shop, v_role, payload);
  if v_reason is not null then
    perform public.mark_rejected(v_shop, v_user, v_op_id, 'update_setting', v_reason, 'owner');
    return jsonb_build_object('status', 'rejected', 'reason', v_reason, 'op_id', v_op_id);
  end if;

  begin
    v_rows := public.execute_undo_setting(v_shop, v_user, payload, v_op_id);
  exception when others then
    perform public.enqueue_review(v_shop, v_user, v_op_id, 'update_setting', payload, null,
                                 sqlerrm);
    return jsonb_build_object('status', 'review', 'reason', 'server_error', 'op_id', v_op_id);
  end;

  return jsonb_build_object(
    'status', 'applied', 'op_id', v_op_id, 'rows', v_rows,
    'value', (select s.value from public.settings s
              where s.shop_id = v_shop and s.key = 'cashier_undo_minutes')
  );
end;
$$;

revoke all on function public.apply_undo_setting(jsonb) from public;
revoke all on function public.apply_undo_setting(jsonb) from anon, authenticated;

-- ---------- (8) توسيع نقاط الدخول ----------
--
-- نفس أسلوب 0033 مع 0032: الدوال القديمة بتتشال من الاسم، والجديدة بتوزّع.
-- `validate_operation` و`execute_operation` بيتوسّعوا كمان عشان `decide_review`
-- (الموافقة) تمشي على نفس مصدر التحقق والتنفيذ — قاعدة «مفيش نسختين».

-- التوقيع هنا خمسة معاملات مش أربعة: 0048 (المرحلة 3) شالت الرباعي وخلّت
-- الخماسي (`p_approved`)، والنداء على الرباعي في الشجرة المدموجة بيفشل
-- (`does not exist`). الاسم `validate_operation_0031` فضل زي ما هو لأنه مجرد
-- تسمية للنسخة اللي تحته، والموزّع بيمرّر `p_approved` لها.
alter function public.validate_operation(uuid, text, text, jsonb, boolean)
  rename to validate_operation_0031;
alter function public.execute_operation(uuid, uuid, text, text, jsonb, uuid)
  rename to execute_operation_0031;
-- الاسم `apply_operation_0033` محجوز: 0051 (المرحلة 3) سمّت بيه نسخة 0033 الأصلية
-- قبل ما تحط نسختها. فإعادة التسمية هنا باسم مختلف، والموزّع بيفوّض له.
alter function public.apply_operation(jsonb) rename to apply_operation_phase4_base;

-- النداء المباشر للنسخة القديمة بعد إعادة التسمية كان بيفضل ممنوح لـauthenticated
-- (0032/0033 كانوا بيسحبوا المنح بعد التسمية). نداء مباشر بعملية مرحلة 4 كان
-- بيحرق op_id معروف ويوصفها `unknown_kind` (مراجعة ميوز، متوسط).
revoke all on function public.apply_operation_phase4_base(jsonb) from public;
revoke all on function public.apply_operation_phase4_base(jsonb) from anon, authenticated;

create or replace function public.validate_operation(
  p_shop uuid, p_role text, p_kind text, p_payload jsonb, p_approved boolean default false
)
returns text
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  -- المنفّذ: `apply_operation` بيشتغل بـauth.uid()، و`decide_review` بيحط
  -- صاحب العملية في `app.acting_user` قبل النداء (الموافقة مش تنفيذ باسم الموافق).
  v_user uuid := coalesce(
    nullif(current_setting('app.acting_user', true), '')::uuid,
    auth.uid()
  );
begin
  if p_kind in ('edit_sale', 'void_sale', 'void_collection', 'change_customer',
                'forgive_customer_debt') then
    return public.validate_edit_operation(p_shop, v_user, p_role, p_kind, p_payload);
  end if;
  if p_kind = 'update_setting' and (p_payload->>'key') = 'cashier_undo_minutes' then
    return public.validate_undo_setting(p_shop, p_role, p_payload);
  end if;
  -- أنواع المرحلة 6 (0070) لسه في نسختها، والموزّع هنا هو اللي بيوصلها.
  if p_kind in ('record_stock_count', 'set_opening_zero_ack') then
    return public.validate_operation_0070(p_shop, p_role, p_kind, p_payload);
  end if;
  return public.validate_operation_0031(p_shop, p_role, p_kind, p_payload, p_approved);
end;
$$;

revoke all on function public.validate_operation(uuid, text, text, jsonb, boolean) from public;
revoke all on function public.validate_operation(uuid, text, text, jsonb, boolean)
  from anon, authenticated;

create or replace function public.execute_operation(
  p_shop uuid, p_user uuid, p_role text, p_kind text, p_payload jsonb, p_op_id uuid
)
returns int
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if p_kind in ('edit_sale', 'void_sale', 'void_collection', 'change_customer',
                'forgive_customer_debt') then
    return public.execute_edit_operation(p_shop, p_user, p_role, p_kind, p_payload, p_op_id);
  end if;
  if p_kind = 'update_setting' and (p_payload->>'key') = 'cashier_undo_minutes' then
    return public.execute_undo_setting(p_shop, p_user, p_payload, p_op_id);
  end if;
  if p_kind in ('record_stock_count', 'set_opening_zero_ack') then
    return public.execute_operation_0070(p_shop, p_user, p_role, p_kind, p_payload, p_op_id);
  end if;
  return public.execute_operation_0031(p_shop, p_user, p_role, p_kind, p_payload, p_op_id);
end;
$$;

revoke all on function public.execute_operation(uuid, uuid, text, text, jsonb, uuid) from public;
revoke all on function public.execute_operation(uuid, uuid, text, text, jsonb, uuid)
  from anon, authenticated;

create or replace function public.apply_operation(payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if coalesce(payload->>'kind', '') in ('edit_sale', 'void_sale', 'void_collection',
                                        'change_customer', 'forgive_customer_debt') then
    return public.apply_edit_operation(payload);
  end if;
  if coalesce(payload->>'kind', '') = 'update_setting'
     and coalesce(payload->>'key', '') = 'cashier_undo_minutes' then
    return public.apply_undo_setting(payload);
  end if;
  if coalesce(payload->>'kind', '') in ('record_stock_count', 'set_opening_zero_ack') then
    return public.apply_operation_0070(payload);
  end if;
  return public.apply_operation_phase4_base(payload);
end;
$$;

revoke all on function public.apply_operation(jsonb) from public;
revoke all on function public.apply_operation(jsonb) from anon;
grant execute on function public.apply_operation(jsonb) to authenticated;

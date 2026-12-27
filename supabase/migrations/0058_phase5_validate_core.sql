-- المرحلة 5 (بند 2): تحقق العقد — الموزّع والمساعدات وقايمة الأنواع.
--
-- القاعدة اللي بتحكم الملف كله: **مصدر تحقق واحد**. `validate_operation` في 0031
-- فضلت هي البوابة، والملف ده بيعمل حاجتين:
--   1) بيحوّل اسمها لـ`validate_operation_core` (الأنواع اللي قبل المرحلة 5 زي
--      ما هي بالحرف)، وبيعيد بناء `validate_operation` كموزّع: نوع من المرحلة 5
--      بيروح للتحقق الجديد، وأي نوع تاني بيروح للنسخة القديمة.
--   2) بيكتب الموزّع: الصلاحية، سقف الحمولة، والمفاتيح المغلقة لكل نوع (أي مفتاح
--      زيادة = `bad_payload`)، وبيفوّض التفاصيل لتحقق الموردين/الفلوس (0059)
--      وتحقق المصروفات/الهالك (0060).
--
-- ليه rename مش إعادة كتابة: نسخة 0031 من `validate_operation` 440 سطر، ونسخها
-- في ملف جديد معناه نسختين من نفس الشرط — وده اللي بيمنعه قرار 0029 (مصدر واحد).

-- التوقيع اللي بنعيد تسميته هو توقيع 0048 (خمسة معاملات، `p_approved` افتراضي
-- false)، مش توقيع 0031 القديم: 0048 شالت الأربعة صراحةً وخلّت الخمسة. لو
-- الفرعين اتدمجوا، النداء على الأربعة هنا بيفشل (`does not exist`) — عشان كده
-- إعادة التسمية والموزّع الاتنين بخمسة معاملات، والموزّع بيمرّر `p_approved`
-- للأصل عشان فحص الحالة في `sale_precheck` (0049) يفضل شغال.
alter function public.validate_operation(uuid, text, text, jsonb, boolean)
  rename to validate_operation_core;

revoke all on function public.validate_operation_core(uuid, text, text, jsonb, boolean) from public;
revoke all on function public.validate_operation_core(uuid, text, text, jsonb, boolean)
  from anon, authenticated;

-- قايمة أنواع المرحلة 5 في مكان واحد: التحقق والتنفيذ والموزّع بيقروا منها كلهم.
create or replace function public.phase5_kinds()
returns text[]
language sql
immutable
as $$
  select array[
    -- موردين
    'create_supplier', 'update_supplier', 'set_supplier_active',
    'record_supplier_opening_balance', 'adjust_supplier_debt',
    -- مشتريات ودفعات
    'record_purchase', 'edit_purchase', 'void_purchase',
    'record_supplier_payment', 'edit_supplier_payment', 'void_supplier_payment',
    -- مصروفات وفئاتها
    'record_expense', 'edit_expense', 'void_expense',
    'create_expense_category', 'set_expense_category_active',
    -- هالك
    'record_waste', 'correct_waste'
  ];
$$;

revoke all on function public.phase5_kinds() from public;
revoke all on function public.phase5_kinds() from anon, authenticated;

-- تاريخ `YYYY-MM-DD` موجود فعلًا: الشكل، والتحويل، وإن التحويل ما غيّرش اليوم
-- (`2026-02-30` بيرمي في التحويل، و`2026-2-3` بيفشل من الشكل).
create or replace function public.is_valid_date_text(p_value jsonb)
returns boolean
language plpgsql
immutable
as $$
declare
  v_text text;
  v_date date;
begin
  if p_value is null or jsonb_typeof(p_value) <> 'string' then
    return false;
  end if;
  v_text := p_value #>> '{}';
  if v_text !~ '^\d{4}-\d{2}-\d{2}$' then
    return false;
  end if;
  begin
    v_date := v_text::date;
  exception when others then
    return false;
  end;
  return to_char(v_date, 'YYYY-MM-DD') = v_text;
end;
$$;

revoke all on function public.is_valid_date_text(jsonb) from public;
revoke all on function public.is_valid_date_text(jsonb) from anon, authenticated;

-- نص مطلوب بعد trim: من 1 لـp_max حرف.
create or replace function public.is_valid_text(p_value jsonb, p_max int)
returns boolean
language sql
immutable
as $$
  select p_value is not null
    and jsonb_typeof(p_value) = 'string'
    and char_length(btrim(p_value #>> '{}')) between 1 and p_max;
$$;

revoke all on function public.is_valid_text(jsonb, int) from public;
revoke all on function public.is_valid_text(jsonb, int) from anon, authenticated;

-- نص اختياري: `null` مسموح (معناها «مفيش»)، وغير كده ≤ p_max بعد trim.
create or replace function public.is_valid_optional_text(p_value jsonb, p_max int)
returns boolean
language sql
immutable
as $$
  select p_value is null
    or jsonb_typeof(p_value) = 'null'
    or (jsonb_typeof(p_value) = 'string' and char_length(btrim(p_value #>> '{}')) <= p_max);
$$;

revoke all on function public.is_valid_optional_text(jsonb, int) from public;
revoke all on function public.is_valid_optional_text(jsonb, int) from anon, authenticated;

-- «المفتاح موجود بقيمة» — القيمة `null` معناها «مفيش» في الحمولة، لأن الكلاينت
-- بيبعت كل مفاتيح النوع دايمًا (قاعدة العقد في specs-phase5.ts).
create or replace function public.p5_has(p_payload jsonb, p_key text)
returns boolean
language sql
immutable
as $$
  select p_payload ? p_key and jsonb_typeof(p_payload -> p_key) <> 'null';
$$;

revoke all on function public.p5_has(jsonb, text) from public;
revoke all on function public.p5_has(jsonb, text) from anon, authenticated;

-- الموزّع: صلاحية النوع، سقف الحمولة، والمفاتيح المغلقة.
create or replace function public.validate_phase5_operation(
  p_shop uuid, p_role text, p_kind text, p_payload jsonb
)
returns text
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_allowed text[];
  v_extra text;
begin
  -- الصلاحية (بند 4): الموردين والمشتريات بصلاحية واحدة، المصروفات وفئاتها
  -- بصلاحية تانية، الهالك على `manage_products` (مفيش `manage_waste` — مش مفتاح
  -- في الملزمة ولا في cashier_permissions)، والافتتاحي وتعديل الدين للمالك.
  if p_kind in ('record_purchase', 'edit_purchase', 'void_purchase',
                'record_supplier_payment', 'edit_supplier_payment', 'void_supplier_payment',
                'create_supplier', 'update_supplier', 'set_supplier_active') then
    if not public.has_cashier_permission(p_shop, p_role, 'manage_suppliers_purchases') then
      return 'permission_denied';
    end if;
  elsif p_kind in ('record_expense', 'edit_expense', 'void_expense',
                   'create_expense_category', 'set_expense_category_active') then
    if not public.has_cashier_permission(p_shop, p_role, 'manage_expenses') then
      return 'permission_denied';
    end if;
  elsif p_kind in ('record_waste', 'correct_waste') then
    if not public.has_cashier_permission(p_shop, p_role, 'manage_products') then
      return 'permission_denied';
    end if;
  elsif p_kind in ('adjust_supplier_debt', 'record_supplier_opening_balance') then
    if p_role is distinct from 'owner' then
      return 'owner_only';
    end if;
  end if;

  if octet_length(p_payload::text) > 32768 then
    return 'bad_payload';
  end if;

  v_allowed := array['op_id', 'kind', 'performed_at'] || case p_kind
    when 'create_supplier' then array['supplier_id', 'name', 'phone', 'note']
    when 'update_supplier' then array['supplier_id', 'base_rev', 'name', 'phone', 'note']
    when 'set_supplier_active' then array['supplier_id', 'base_rev', 'active']
    when 'record_supplier_opening_balance' then
      array['entry_id', 'supplier_id', 'amount', 'business_date', 'note']
    when 'adjust_supplier_debt' then array['supplier_id', 'amount', 'reason', 'business_date']
    when 'record_purchase' then
      array['purchase_id', 'supplier_id', 'business_date', 'heads', 'net_grams',
            'price_per_kg', 'total', 'paid', 'payment_id', 'note']
    when 'edit_purchase' then
      array['purchase_id', 'base_rev', 'supplier_id', 'heads', 'net_grams',
            'price_per_kg', 'total', 'settle', 'refund_amount', 'reason']
    when 'void_purchase' then array['purchase_id', 'base_rev', 'settle', 'refund_amount', 'reason']
    when 'record_supplier_payment' then
      array['payment_id', 'supplier_id', 'purchase_id', 'amount', 'business_date', 'note']
    when 'edit_supplier_payment' then array['payment_id', 'base_rev', 'amount', 'reason']
    when 'void_supplier_payment' then array['payment_id', 'base_rev', 'reason']
    when 'record_expense' then
      array['expense_id', 'category_id', 'amount', 'business_date', 'note']
    when 'edit_expense' then
      array['expense_id', 'base_rev', 'category_id', 'amount', 'business_date', 'note', 'reason']
    when 'void_expense' then array['expense_id', 'base_rev', 'reason']
    when 'create_expense_category' then array['category_id', 'name']
    when 'set_expense_category_active' then array['category_id', 'base_rev', 'active']
    when 'record_waste' then array['waste_id', 'product_id', 'qty', 'unit', 'note']
    when 'correct_waste' then
      array['waste_id', 'base_rev', 'correction_of', 'qty', 'unit', 'note']
    else null
  end;

  if v_allowed is null then
    return 'unknown_kind';
  end if;

  select string_agg(k, ', ' order by k) into v_extra
  from jsonb_object_keys(p_payload) k
  where k <> all (v_allowed);
  if v_extra is not null then
    return 'bad_payload';
  end if;

  if p_kind in ('record_expense', 'edit_expense', 'void_expense',
                'create_expense_category', 'set_expense_category_active',
                'record_waste', 'correct_waste') then
    return public.validate_phase5_expenses_operation(p_shop, p_role, p_kind, p_payload);
  end if;
  return public.validate_phase5_money_operation(p_shop, p_role, p_kind, p_payload);
end;
$$;

revoke all on function public.validate_phase5_operation(uuid, text, text, jsonb) from public;
revoke all on function public.validate_phase5_operation(uuid, text, text, jsonb) from anon, authenticated;

-- الموزّع اللي 0031 بيعرف: نوع المرحلة 5 للتحقق الجديد، والباقي للنسخة القديمة.
create or replace function public.validate_operation(
  p_shop uuid, p_role text, p_kind text, p_payload jsonb, p_approved boolean default false
)
returns text
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if p_kind = any (public.phase5_kinds()) then
    return public.validate_phase5_operation(p_shop, p_role, p_kind, p_payload);
  end if;
  return public.validate_operation_core(p_shop, p_role, p_kind, p_payload, p_approved);
end;
$$;

revoke all on function public.validate_operation(uuid, text, text, jsonb, boolean) from public;
revoke all on function public.validate_operation(uuid, text, text, jsonb, boolean)
  from anon, authenticated;

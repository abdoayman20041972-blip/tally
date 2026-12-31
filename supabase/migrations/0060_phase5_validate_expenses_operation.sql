-- المرحلة 5 (بند 2): تحقق المصروفات وفئاتها والهالك.
--
-- الهالك مش أثر مالي في المرحلة 5 (بند 1): مفيش مبلغ في الحمولة ولا في الجدول.
-- اللي بيتحقق هنا: الكمية والوحدة (لازم تطابق وحدة الصنف)، والتصحيح بسقف
-- مجموع التصحيحات ≤ كمية الأصل.

-- كمية (هالك/تصحيح): نفس فحص العدد الصحيح الموجب المستخدم للفلوس، باسم يوصّف
-- الاستخدام. الهالك مخزّن بالجرام لأصناف الكيلو وبالعدد للقطعة/الراس، والسقف
-- مليون وحدة — يعني 1000 كجم كحد أقصى للصنف الواحد.
create or replace function public.is_valid_qty(p_value jsonb, p_min int, p_max int)
returns boolean
language sql
immutable
as $$
  select public.is_valid_piastres(p_value, p_min, p_max);
$$;

revoke all on function public.is_valid_qty(jsonb, int, int) from public;
revoke all on function public.is_valid_qty(jsonb, int, int) from anon, authenticated;

create or replace function public.validate_phase5_expenses_operation(
  p_shop uuid, p_role text, p_kind text, p_payload jsonb
)
returns text
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_category public.expense_categories%rowtype;
  v_expense public.expenses%rowtype;
  v_waste public.waste_logs%rowtype;
  v_product public.products%rowtype;
  v_base_rev int;
  v_qty bigint;
begin
  -- جولة موس 2 (عالي-2): نفس سبب قفل 0059 — مسار موافقة المالك بيمر من هنا
  -- من غير قفل المرحلة، فقفل المعاملة بيتاخد هنا (قابل لإعادة الدخول).
  perform public.phase5_lock(p_shop, 'expenses');
  if p_kind in ('edit_expense', 'void_expense', 'set_expense_category_active', 'correct_waste') then
    if not public.is_valid_piastres(p_payload->'base_rev', 0, 100000000) then
      return 'bad_payload';
    end if;
    v_base_rev := (p_payload->>'base_rev')::int;
  end if;

  -- ---------- فئات المصروفات ----------
  if p_kind = 'create_expense_category' then
    if not public.is_valid_uuid_text(p_payload->'category_id') then
      return 'bad_payload';
    end if;
    if not public.is_valid_text(p_payload->'name', 80) then
      return 'bad_payload';
    end if;
    if exists (
      select 1 from public.expense_categories c
      where c.shop_id = p_shop and btrim(c.name) = btrim(p_payload->>'name')
    ) then
      return 'duplicate_name';
    end if;
    return null;
  end if;

  if p_kind = 'set_expense_category_active' then
    if not public.is_valid_uuid_text(p_payload->'category_id') then
      return 'bad_payload';
    end if;
    if jsonb_typeof(p_payload->'active') <> 'boolean' then
      return 'bad_payload';
    end if;
    select * into v_category from public.expense_categories c
    where c.id = (p_payload->>'category_id')::uuid and c.shop_id = p_shop;
    if v_category.id is null then
      return 'not_found';
    end if;
    if v_category.rev <> v_base_rev then
      return 'rev_conflict';
    end if;
    return null;
  end if;

  -- ---------- المصروفات ----------
  if p_kind in ('record_expense', 'edit_expense', 'void_expense') then
    if not public.is_valid_uuid_text(p_payload->'expense_id') then
      return 'bad_payload';
    end if;

    if p_kind <> 'record_expense' then
      select * into v_expense from public.expenses e
      where e.id = (p_payload->>'expense_id')::uuid and e.shop_id = p_shop;
      if v_expense.id is null then
        return 'not_found';
      end if;
      if v_expense.status = 'void' then
        return 'already_voided';
      end if;
      if v_expense.rev <> v_base_rev then
        return 'rev_conflict';
      end if;
      if p_role is distinct from 'owner' and v_expense.created_by is distinct from auth.uid() then
        return 'not_owner_row';
      end if;
    end if;

    if public.p5_has(p_payload, 'category_id') then
      if not public.is_valid_uuid_text(p_payload->'category_id') then
        return 'bad_payload';
      end if;
      select * into v_category from public.expense_categories c
      where c.id = (p_payload->>'category_id')::uuid and c.shop_id = p_shop;
      if v_category.id is null then
        return 'not_found';
      end if;
      -- الفئة الموقوفة ما بتقبلش مصروف جديد ولا نقل مصروف إليها؛ المصروف القديم
      -- بيفضل شايل لقطته، فتعديل مبلغه أو تاريخه من غير تغيير الفئة مسموح —
      -- نفس قاعدة `edit_purchase` مع المورد الموقوف (جولة الفحص الخارجي، متوسط-7).
      if not v_category.active
         and (p_payload->>'category_id')::uuid is distinct from v_expense.category_id then
        return 'category_inactive';
      end if;
    elsif p_kind = 'record_expense' then
      return 'bad_payload';
    end if;

    if public.p5_has(p_payload, 'amount') then
      if not public.is_valid_piastres(p_payload->'amount', 1, 100000000) then
        return 'bad_amount';
      end if;
    elsif p_kind = 'record_expense' then
      return 'bad_payload';
    end if;

    if public.p5_has(p_payload, 'business_date') then
      if not public.is_valid_date_text(p_payload->'business_date') then
        return 'bad_payload';
      end if;
    elsif p_kind = 'record_expense' then
      return 'bad_payload';
    end if;

    if public.p5_has(p_payload, 'note') and not public.is_valid_optional_text(p_payload->'note', 500) then
      return 'bad_payload';
    end if;
    if p_kind = 'void_expense' then
      -- الإلغاء بسبب (بند 2 و7): نفس قاعدة الشراء والدفعة، عشان كشف الشهر
      -- يفسّر نفسه من غير ما يقرا `op_log` (جولة الفحص الخارجي، متوسط-11).
      if not public.is_valid_text(p_payload->'reason', 500) then
        return 'reason_required';
      end if;
    elsif public.p5_has(p_payload, 'reason')
          and not public.is_valid_optional_text(p_payload->'reason', 500) then
      return 'bad_payload';
    end if;
    return null;
  end if;

  -- ---------- الهالك ----------
  if p_kind = 'record_waste' then
    if not public.is_valid_uuid_text(p_payload->'waste_id')
       or not public.is_valid_uuid_text(p_payload->'product_id') then
      return 'bad_payload';
    end if;
    select * into v_product from public.products p
    where p.id = (p_payload->>'product_id')::uuid and p.shop_id = p_shop;
    if v_product.id is null then
      return 'not_found';
    end if;
    -- صنف موقوف ما يقبلش هالك جديد: الهالك بيخص مخزون شغّال، والتصحيح على هالك
    -- قديم لصنف اتوقف لسه مسموح (بيتصحح في `correct_waste`).
    if not v_product.active then
      return 'product_inactive';
    end if;
    if not public.is_valid_qty(p_payload->'qty', 1, 1000000) then
      return 'bad_qty';
    end if;
    if p_payload->>'unit' is distinct from v_product.unit then
      return 'bad_unit';
    end if;
    if public.p5_has(p_payload, 'note') and not public.is_valid_optional_text(p_payload->'note', 500) then
      return 'bad_payload';
    end if;
    return null;
  end if;

  if p_kind = 'correct_waste' then
    if not public.is_valid_uuid_text(p_payload->'waste_id')
       or not public.is_valid_uuid_text(p_payload->'correction_of') then
      return 'bad_payload';
    end if;
    select * into v_waste from public.waste_logs w
    where w.id = (p_payload->>'correction_of')::uuid and w.shop_id = p_shop;
    if v_waste.id is null then
      return 'not_found';
    end if;
    -- التصحيح بيشاور على هالك أصلي بس، ومش على تصحيح تاني.
    if v_waste.kind <> 'waste' then
      return 'bad_payload';
    end if;
    if v_waste.rev <> v_base_rev then
      return 'rev_conflict';
    end if;
    -- الملكية: الكاشير بيصحح اللي هو سجّله بس، والمالك أي حاجة — نفس قاعدة
    -- `edit_purchase`/`edit_expense` (جولة الفحص الخارجي، متوسط-9).
    if p_role is distinct from 'owner' and v_waste.created_by is distinct from auth.uid() then
      return 'not_owner_row';
    end if;
    if not public.is_valid_qty(p_payload->'qty', 1, 1000000) then
      return 'bad_qty';
    end if;
    if p_payload->>'unit' is distinct from v_waste.unit then
      return 'bad_unit';
    end if;
    if public.p5_has(p_payload, 'note') and not public.is_valid_optional_text(p_payload->'note', 500) then
      return 'bad_payload';
    end if;
    -- السقف: مجموع التصحيحات + التصحيح الجديد ≤ كمية الأصل.
    v_qty := (p_payload->>'qty')::bigint;
    if v_qty + coalesce((
      select sum(w.qty) from public.waste_logs w
      where w.shop_id = p_shop and w.correction_of = v_waste.id
    ), 0) > v_waste.qty then
      return 'over_correction';
    end if;
    return null;
  end if;

  return 'unknown_kind';
end;
$$;

revoke all on function public.validate_phase5_expenses_operation(uuid, text, text, jsonb) from public;
revoke all on function public.validate_phase5_expenses_operation(uuid, text, text, jsonb) from anon, authenticated;

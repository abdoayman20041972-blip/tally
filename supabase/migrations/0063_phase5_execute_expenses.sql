-- المرحلة 5 (بند 3 و7): تنفيذ المصروفات وفئاتها والهالك.
--
-- المصروف بيشيل **لقطة اسم الفئة** (`category` و`category_name_snapshot`) مع
-- `category_id`: تعديل اسم الفئة بعدين ما بيغيّرش كشوف الشهور القديمة، والفئة
-- الموقوفة ما بتقبلش مصروف جديد (التحقق في 0060).
--
-- الهالك مش أثر مالي: مفيش مبلغ هنا خالص، والتصحيح بيقلل صافي الهالك بس.

create or replace function public.execute_phase5_expenses_operation(
  p_shop uuid, p_user uuid, p_role text, p_kind text, p_payload jsonb, p_op_id uuid
)
returns int
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_rows int := 0;
  v_entity uuid;
  v_category public.expense_categories%rowtype;
  v_expense public.expenses%rowtype;
  v_waste public.waste_logs%rowtype;
  v_before jsonb;
  v_after jsonb;
  v_summary text;
  v_ref_type text;
  v_ref_id uuid;
  v_flags jsonb := '{}'::jsonb;
  v_at timestamptz;
  v_date date;
  v_note text;
  v_reason text;
begin
  v_at := public.safe_timestamptz(p_payload->>'performed_at');
  -- تاريخ العمل بتوقيت القاهرة، مش منطقة جلسة القاعدة: `v_at::date` كان بيحسب
  -- بتوقيت السيرفر، فهالك 11 مساءً كان ممكن يقع في يوم تاني (جولة موس 1، منخفض-3).
  v_date := (v_at at time zone 'Africa/Cairo')::date;
  v_note := nullif(btrim(coalesce(p_payload->>'note', '')), '');
  v_reason := nullif(btrim(coalesce(p_payload->>'reason', '')), '');

  -- قفل المحل: فئات المصروفات والهالك بيتحاسبوا على نفس المحل، والتسلسل بيمنع
  -- تعارض فئتين بنفس الاسم في نفس اللحظة.
  perform public.phase5_lock(p_shop, 'expenses');

  -- ---------- فئات المصروفات ----------
  if p_kind = 'create_expense_category' then
    v_entity := (p_payload->>'category_id')::uuid;
    insert into public.expense_categories (id, shop_id, name, active, created_by)
    values (v_entity, p_shop, btrim(p_payload->>'name'), true, p_user);
    get diagnostics v_rows = row_count;
    v_after := jsonb_build_object('name', btrim(p_payload->>'name'), 'active', true, 'rev', 0);
    perform public.write_entity_revision(p_shop, 'expense_category', v_entity, null, v_after, p_kind, p_user, p_op_id);
    v_summary := 'فئة مصروف جديدة: ' || btrim(p_payload->>'name');
    v_ref_type := 'expense_category';
    v_ref_id := v_entity;

  elsif p_kind = 'set_expense_category_active' then
    v_entity := (p_payload->>'category_id')::uuid;
    select * into v_category from public.expense_categories c
    where c.id = v_entity and c.shop_id = p_shop for update;
    v_before := jsonb_build_object('name', v_category.name, 'active', v_category.active, 'rev', v_category.rev);
    update public.expense_categories c
    set active = (p_payload->'active')::boolean, rev = c.rev + 1
    where c.id = v_entity and c.shop_id = p_shop;
    get diagnostics v_rows = row_count;
    v_after := jsonb_build_object('name', v_category.name,
                                  'active', (p_payload->'active')::boolean, 'rev', v_category.rev + 1);
    perform public.write_entity_revision(p_shop, 'expense_category', v_entity, v_before, v_after, p_kind, p_user, p_op_id);
    v_summary := case when (p_payload->'active')::boolean then 'تفعيل فئة: ' else 'إيقاف فئة: ' end
                 || v_category.name;
    v_ref_type := 'expense_category';
    v_ref_id := v_entity;

  -- ---------- المصروفات ----------
  elsif p_kind = 'record_expense' then
    v_entity := (p_payload->>'expense_id')::uuid;
    v_date := (p_payload->>'business_date')::date;
    select * into v_category from public.expense_categories c
    where c.id = (p_payload->>'category_id')::uuid and c.shop_id = p_shop;
    insert into public.expenses
      (id, shop_id, category, category_id, category_name_snapshot, amount,
       business_date, at, status, note, created_by)
    values
      (v_entity, p_shop, v_category.name, v_category.id, v_category.name,
       (p_payload->>'amount')::int, v_date, v_at, 'final', v_note, p_user);
    get diagnostics v_rows = row_count;
    v_after := jsonb_build_object(
      'category_id', v_category.id, 'category_name', v_category.name,
      'amount', (p_payload->>'amount')::int, 'business_date', v_date, 'status', 'final'
    );
    perform public.write_entity_revision(p_shop, 'expense', v_entity, null, v_after, p_kind, p_user, p_op_id);
    v_flags := jsonb_build_object('amount', (p_payload->>'amount')::int, 'category', v_category.name);
    v_summary := 'مصروف ' || v_category.name || ': ' || public.p5_money_text((p_payload->>'amount')::int);
    v_ref_type := 'expense';
    v_ref_id := v_entity;

  elsif p_kind = 'edit_expense' then
    v_entity := (p_payload->>'expense_id')::uuid;
    select * into v_expense from public.expenses e
    where e.id = v_entity and e.shop_id = p_shop for update;
    v_before := jsonb_build_object(
      'category_id', v_expense.category_id, 'category_name', v_expense.category_name_snapshot,
      'amount', v_expense.amount, 'business_date', v_expense.business_date,
      'note', v_expense.note, 'status', v_expense.status
    );
    if public.p5_has(p_payload, 'category_id') then
      select * into v_category from public.expense_categories c
      where c.id = (p_payload->>'category_id')::uuid and c.shop_id = p_shop;
    else
      v_category := null;
    end if;
    update public.expenses e
    set category = coalesce(v_category.name, e.category),
        category_id = coalesce(v_category.id, e.category_id),
        category_name_snapshot = coalesce(v_category.name, e.category_name_snapshot),
        amount = coalesce((p_payload->>'amount')::int, e.amount),
        business_date = coalesce((p_payload->>'business_date')::date, e.business_date),
        -- `null` = سيب الملاحظة زي ما هي، و`''` = امسحها (متوسط-5).
        note = case when public.p5_has(p_payload, 'note') then v_note else e.note end,
        rev = e.rev + 1
    where e.id = v_entity and e.shop_id = p_shop;
    get diagnostics v_rows = row_count;
    select * into v_expense from public.expenses e where e.id = v_entity;
    v_after := jsonb_build_object(
      'category_id', v_expense.category_id, 'category_name', v_expense.category_name_snapshot,
      'amount', v_expense.amount, 'business_date', v_expense.business_date,
      'note', v_expense.note, 'status', v_expense.status
    );
    perform public.write_entity_revision(p_shop, 'expense', v_entity, v_before, v_after, p_kind, p_user, p_op_id);
    v_summary := 'تعديل مصروف: ' || public.p5_money_text(v_expense.amount);
    v_ref_type := 'expense';
    v_ref_id := v_entity;

  elsif p_kind = 'void_expense' then
    v_entity := (p_payload->>'expense_id')::uuid;
    select * into v_expense from public.expenses e
    where e.id = v_entity and e.shop_id = p_shop for update;
    v_before := jsonb_build_object('amount', v_expense.amount, 'status', v_expense.status);
    update public.expenses e
    set status = 'void', voided_at = now(), voided_by = p_user,
        void_reason = v_reason, rev = e.rev + 1
    where e.id = v_entity and e.shop_id = p_shop;
    get diagnostics v_rows = row_count;
    v_after := jsonb_build_object('amount', v_expense.amount, 'status', 'void', 'reason', v_reason);
    perform public.write_entity_revision(p_shop, 'expense', v_entity, v_before, v_after, p_kind, p_user, p_op_id);
    v_summary := 'إلغاء مصروف: ' || public.p5_money_text(v_expense.amount);
    v_ref_type := 'expense';
    v_ref_id := v_entity;

  -- ---------- الهالك ----------
  elsif p_kind = 'record_waste' then
    v_entity := (p_payload->>'waste_id')::uuid;
    insert into public.waste_logs
      (id, shop_id, product_id, qty, unit, business_date, at, "by", note, created_by, kind, rev)
    values
      (v_entity, p_shop, (p_payload->>'product_id')::uuid, (p_payload->>'qty')::int,
       p_payload->>'unit', v_date, v_at, p_user, v_note, p_user, 'waste', 0);
    get diagnostics v_rows = row_count;
    v_after := jsonb_build_object(
      'product_id', p_payload->>'product_id', 'qty', (p_payload->>'qty')::int,
      'unit', p_payload->>'unit', 'kind', 'waste'
    );
    perform public.write_entity_revision(p_shop, 'waste', v_entity, null, v_after, p_kind, p_user, p_op_id);
    v_flags := jsonb_build_object('qty', (p_payload->>'qty')::int, 'unit', p_payload->>'unit');
    v_summary := 'هالك: ' || public.p5_qty_text((p_payload->>'qty')::int, p_payload->>'unit');
    v_ref_type := 'waste';
    v_ref_id := v_entity;

  elsif p_kind = 'correct_waste' then
    v_entity := (p_payload->>'waste_id')::uuid;
    select * into v_waste from public.waste_logs w
    where w.id = (p_payload->>'correction_of')::uuid and w.shop_id = p_shop for update;
    v_before := jsonb_build_object('qty', v_waste.qty, 'unit', v_waste.unit,
                                   'net_qty', v_waste.qty - coalesce((
                                     select sum(c.qty) from public.waste_logs c
                                     where c.shop_id = p_shop and c.correction_of = v_waste.id
                                   ), 0));
    insert into public.waste_logs
      (id, shop_id, product_id, qty, unit, business_date, at, "by", note, created_by,
       kind, correction_of, rev)
    values
      (v_entity, p_shop, v_waste.product_id, (p_payload->>'qty')::int, v_waste.unit,
       v_date, v_at, p_user, v_note, p_user, 'correction', v_waste.id, 0);
    get diagnostics v_rows = row_count;
    -- عدّاد الأصل بيتحرك: تصحيحين متزامنين على نفس الأصل ما يعدّوش السقف سوا.
    update public.waste_logs w set rev = w.rev + 1 where w.id = v_waste.id;
    v_after := jsonb_build_object('qty', v_waste.qty, 'unit', v_waste.unit,
                                  'net_qty', v_waste.qty - coalesce((
                                    select sum(c.qty) from public.waste_logs c
                                    where c.shop_id = p_shop and c.correction_of = v_waste.id
                                  ), 0));
    perform public.write_entity_revision(p_shop, 'waste', v_waste.id, v_before, v_after, p_kind, p_user, p_op_id);
    v_flags := jsonb_build_object('correction_of', v_waste.id, 'correction_id', v_entity,
                                  'qty', (p_payload->>'qty')::int);
    v_summary := 'تصحيح هالك: ' || public.p5_qty_text((p_payload->>'qty')::int, v_waste.unit);
    -- المرجع هو الهالك الأصلي (اللي اتغيّر صافيه) مش صف التصحيح: السجل والمراجعة
    -- الاتنين على نفس الكيان (متوسط-4).
    v_ref_type := 'waste';
    v_ref_id := v_waste.id;
  end if;

  if v_rows <> 1 then
    return v_rows;
  end if;

  -- `scope` من الخطة (بند 4): الهالك والتصحيح `shared` — مالوش أثر مالي، فمالوش
  -- سبب يختفي من زميل ممنوح. المصروفات وفئاتها `owner` (فيها مبالغ).
  insert into public.op_log (id, shop_id, at, "by", kind, ref_type, ref_id, summary, scope, flags)
  values (p_op_id, p_shop, now(), p_user, p_kind, v_ref_type, v_ref_id, v_summary,
          case when p_kind in ('record_waste', 'correct_waste') then 'shared' else 'owner' end,
          v_flags);

  return v_rows;
end;
$$;

revoke all on function public.execute_phase5_expenses_operation(uuid, uuid, text, text, jsonb, uuid) from public;
revoke all on function public.execute_phase5_expenses_operation(uuid, uuid, text, text, jsonb, uuid) from anon, authenticated;

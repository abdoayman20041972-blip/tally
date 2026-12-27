-- المرحلة ٣ (بند ٢): تنفيذ أنواع البيع والتحصيل — الأثر الكامل لكل نوع.
--
-- `execute_operation` في 0031 فضل زي ما هو باسم `execute_base_operation`،
-- والنسخة دي بتفوّض: الأنواع الـ١٥ القديمة بتروح للقديمة بالحرف، والأنواع
-- الـ١١ الجديدة بتروح لـ`execute_sale_operation`. السبب: 0031 اتطبق على الحي
-- ومش بيتعدل، والتفويض بيمنع نسختين من نفس المنطق.
--
-- كل نوع بيلتزم بجدول `rows` في الخطة: صف واحد لكل نوع، و`finalize_sale` =
-- ١ + صف الدفعة (لو paid_cash > 0) + صف قيد الآجل (لو on_credit > 0).
-- صفوف `op_log` والترايجري مش محسوبة.

alter function public.execute_operation(uuid, uuid, text, text, jsonb, uuid)
  rename to execute_base_operation;

revoke all on function public.execute_base_operation(uuid, uuid, text, text, jsonb, uuid) from public;
revoke all on function public.execute_base_operation(uuid, uuid, text, text, jsonb, uuid) from anon, authenticated;

create or replace function public.execute_sale_operation(
  p_shop uuid, p_user uuid, p_role text, p_kind text, p_payload jsonb, p_op_id uuid
)
returns int
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_rows int := 0;
  v_sale_id uuid;
  v_line_id uuid;
  v_customer_id uuid;
  v_product public.products%rowtype;
  v_customer public.customers%rowtype;
  v_sale public.sales%rowtype;
  v_entry public.customer_ledger%rowtype;
  v_qty int;
  v_price int;
  v_orig int;
  v_unit text;
  v_removed boolean := false;
  v_total int;
  v_paid int;
  v_credit int;
  v_balance int;
  v_over boolean := false;
  v_before jsonb;
  v_after jsonb;
  v_summary text;
  v_ref_type text := 'sale';
  v_ref_id uuid;
  v_note text;
  v_device text := p_payload->>'device_code';
begin
  if p_kind in ('add_sale_line', 'update_sale_line', 'set_sale_customer', 'finalize_sale',
                'void_open_sale', 'take_over_open_sale', 'set_sale_note') then
    v_sale_id := (p_payload->>'sale_id')::uuid;
    -- قفل الصف: إتمامان متزامنان — التاني بيلاقي الحالة اتغيرت ويرجع sale_not_open
    -- من precheck قبل ما يوصل هنا، والقفل بيمنع السباق نفسه.
    select * into v_sale from public.sales s
    where s.id = v_sale_id and s.shop_id = p_shop
    for update;
  end if;

  -- ---------- فتح فاتورة ----------
  if p_kind = 'open_sale' then
    v_sale_id := (p_payload->>'sale_id')::uuid;
    insert into public.sales
      (id, shop_id, receipt_no, day_seq, opened_date, status, customer_id, owner_device_code,
       opened_at, total, paid_cash, on_credit, rev, note, created_at, created_by)
    values (
      v_sale_id, p_shop, p_payload->>'receipt_no', (p_payload->>'day_seq')::int,
      (p_payload->>'opened_date')::date, 'open',
      case when jsonb_typeof(p_payload->'customer_id') = 'null' then null
           else (p_payload->>'customer_id')::uuid end,
      v_device, (p_payload->>'opened_at')::timestamptz, 0, 0, 0, 0,
      case when jsonb_typeof(p_payload->'note') = 'null' then null else p_payload->>'note' end,
      now(), p_user
    );
    v_rows := 1;
    v_summary := 'فتح فاتورة: ' || (p_payload->>'receipt_no');
    v_ref_id := v_sale_id;

  -- ---------- إضافة سطر ----------
  elsif p_kind = 'add_sale_line' then
    v_line_id := (p_payload->>'line_id')::uuid;
    select * into v_product from public.products p
    where p.id = (p_payload->>'product_id')::uuid and p.shop_id = p_shop;
    v_qty := (p_payload->>'qty')::int;
    v_price := (p_payload->>'price')::int;
    v_orig := (p_payload->>'original_price')::int;
    insert into public.sale_lines
      (id, shop_id, sale_id, product_id, name_snapshot, unit, qty, original_price_snapshot,
       price_snapshot, price_overridden, price_drift_minor, line_total, created_at, created_by)
    values (
      v_line_id, p_shop, v_sale_id, v_product.id, v_product.name, v_product.unit, v_qty,
      v_product.price, v_price,
      v_price <> v_product.price,
      -- انحراف صغير (تحت العتبة) بيتعلم ويتكتب بلا مراجعة (بند ٢).
      v_price <> v_product.price and v_orig <> v_product.price,
      public.sale_line_total(v_product.unit, v_qty, v_price), now(), p_user
    );
    update public.sales s set rev = s.rev + 1 where s.id = v_sale_id;
    v_rows := 1;
    v_summary := 'إضافة سطر: ' || v_product.name || ' × ' || v_qty::text;
    v_ref_id := v_sale_id;

  -- ---------- تعديل سطر (كمية/سعر/شيل) ----------
  elsif p_kind = 'update_sale_line' then
    v_line_id := (p_payload->>'line_id')::uuid;
    select l.unit, l.qty, l.price_snapshot into v_unit, v_qty, v_price
    from public.sale_lines l
    where l.id = v_line_id and l.sale_id = v_sale_id and l.shop_id = p_shop;
    if p_payload ? 'qty' then
      v_qty := (p_payload->>'qty')::int;
    end if;
    if p_payload ? 'price' then
      v_price := (p_payload->>'price')::int;
    end if;
    if p_payload ? 'removed' then
      v_removed := (p_payload->'removed')::boolean;
    end if;
    update public.sale_lines l
    set qty = v_qty,
        price_snapshot = v_price,
        line_total = public.sale_line_total(l.unit, v_qty, v_price),
        removed_at = case when v_removed then coalesce(l.removed_at, now()) else null end,
        removed_by = case when v_removed then p_user else null end
    where l.id = v_line_id and l.sale_id = v_sale_id and l.shop_id = p_shop;
    get diagnostics v_rows = row_count;
    update public.sales s set rev = s.rev + 1 where s.id = v_sale_id;
    v_summary := case when v_removed then 'شيل سطر' else 'تعديل سطر' end;
    v_ref_id := v_sale_id;

  -- ---------- عميل الفاتورة والملاحظة ----------
  elsif p_kind = 'set_sale_customer' then
    update public.sales s
    set customer_id = case when jsonb_typeof(p_payload->'customer_id') = 'null' then null
                           else (p_payload->>'customer_id')::uuid end,
        rev = s.rev + 1
    where s.id = v_sale_id;
    get diagnostics v_rows = row_count;
    v_summary := 'عميل الفاتورة';
    v_ref_id := v_sale_id;

  elsif p_kind = 'set_sale_note' then
    update public.sales s
    set note = case when jsonb_typeof(p_payload->'note') = 'null' then null
                    else p_payload->>'note' end,
        rev = s.rev + 1
    where s.id = v_sale_id;
    get diagnostics v_rows = row_count;
    v_summary := 'ملاحظة الفاتورة';
    v_ref_id := v_sale_id;

  -- ---------- استلام فاتورة (المالك) ----------
  elsif p_kind = 'take_over_open_sale' then
    update public.sales s
    set owner_device_code = v_device, taken_over_by = p_user, taken_over_at = now(),
        rev = s.rev + 1
    where s.id = v_sale_id;
    get diagnostics v_rows = row_count;
    v_summary := 'استلام فاتورة: ' || v_sale.receipt_no;
    v_ref_id := v_sale_id;

  -- ---------- إلغاء فاتورة مفتوحة ----------
  elsif p_kind = 'void_open_sale' then
    update public.sales s
    set status = 'void', voided_at = now(), voided_by = p_user,
        void_reason = p_payload->>'reason', rev = s.rev + 1
    where s.id = v_sale_id;
    get diagnostics v_rows = row_count;
    v_summary := 'إلغاء فاتورة مفتوحة: ' || v_sale.receipt_no;
    v_ref_id := v_sale_id;

  -- ---------- الإتمام ----------
  elsif p_kind = 'finalize_sale' then
    v_total := (p_payload->>'total')::int;
    v_paid := (p_payload->>'paid_cash')::int;
    v_credit := (p_payload->>'on_credit')::int;
    v_customer_id := case when jsonb_typeof(p_payload->'customer_id') = 'null' then null
                          else (p_payload->>'customer_id')::uuid end;

    -- حد الدين بصيغة الملزمة حرفيًا (6.2): الرصيد الصافي قبل الفاتورة + الآجل.
    if v_customer_id is not null then
      select * into v_customer from public.customers c
      where c.id = v_customer_id and c.shop_id = p_shop;
      select coalesce(sum(l.amount), 0) into v_balance
      from public.customer_ledger l
      where l.shop_id = p_shop and l.customer_id = v_customer_id;
      v_over := v_customer.credit_limit is not null
                and (v_balance + v_credit) > v_customer.credit_limit;
    end if;

    v_before := public.sale_snapshot(v_sale_id);
    update public.sales s
    set total = v_total, paid_cash = v_paid, on_credit = v_credit, over_limit = v_over,
        business_date = (p_payload->>'business_date')::date,
        finalized_at = (p_payload->>'finalized_at')::timestamptz,
        status = 'final', customer_id = v_customer_id, rev = s.rev + 1
    -- الشرط جزء من التحديث نفسه: فاتورة اتقفلت في اللحظة دي ما بتتحدّثش.
    where s.id = v_sale_id and s.status = 'open';
    get diagnostics v_rows = row_count;
    if v_rows <> 1 then
      raise exception 'rows_mismatch';
    end if;

    if v_paid > 0 then
      insert into public.sale_payments
        (id, shop_id, sale_id, amount, kind, business_date, at, "by", created_at, created_by)
      values (
        (p_payload->>'payment_id')::uuid, p_shop, v_sale_id, v_paid, 'sale_cash',
        (p_payload->>'business_date')::date, now(), p_user, now(), p_user
      );
      v_rows := v_rows + 1;
    end if;
    if v_credit > 0 then
      insert into public.customer_ledger
        (id, shop_id, customer_id, amount, reason, ref_id, business_date, at, note,
         created_at, created_by)
      values (
        (p_payload->>'ledger_entry_id')::uuid, p_shop, v_customer_id, v_credit, 'sale_credit',
        v_sale_id, (p_payload->>'business_date')::date, now(), null, now(), p_user
      );
      v_rows := v_rows + 1;
    end if;

    v_after := public.sale_snapshot(v_sale_id);
    perform public.write_entity_revision(
      p_shop, 'sale', v_sale_id, v_before, v_after, 'create', p_user, p_op_id
    );
    v_summary := 'إتمام فاتورة: ' || v_sale.receipt_no || ' = ' || v_total::text;
    v_ref_id := v_sale_id;

  -- ---------- تحصيل دين ----------
  elsif p_kind = 'collect_debt' then
    v_customer_id := (p_payload->>'customer_id')::uuid;
    v_line_id := (p_payload->>'collection_id')::uuid;
    insert into public.customer_ledger
      (id, shop_id, customer_id, amount, reason, ref_id, business_date, at, note,
       created_at, created_by)
    values (
      v_line_id, p_shop, v_customer_id, -(p_payload->>'amount')::int, 'collection', v_line_id,
      (p_payload->>'business_date')::date, now(),
      case when jsonb_typeof(p_payload->'note') = 'null' then null else p_payload->>'note' end,
      now(), p_user
    );
    v_rows := 1;
    v_ref_type := 'customer';
    v_ref_id := v_customer_id;
    v_summary := 'تحصيل: ' || (p_payload->>'amount');

  -- ---------- تصحيح الرصيد الافتتاحي ----------
  elsif p_kind = 'adjust_customer_balance' then
    v_customer_id := (p_payload->>'customer_id')::uuid;
    v_line_id := (p_payload->>'adjustment_id')::uuid;
    insert into public.customer_ledger
      (id, shop_id, customer_id, amount, reason, ref_id, business_date, at, note,
       created_at, created_by)
    values (
      v_line_id, p_shop, v_customer_id, (p_payload->>'amount')::int, 'adjust', v_line_id,
      (p_payload->>'business_date')::date, now(), p_payload->>'reason', now(), p_user
    );
    v_rows := 1;
    v_ref_type := 'customer';
    v_ref_id := v_customer_id;
    v_summary := 'تصحيح رصيد افتتاحي: ' || (p_payload->>'amount');

  -- ---------- إلغاء تحصيل ----------
  elsif p_kind = 'void_collection' then
    select * into v_entry from public.customer_ledger l
    where l.id = (p_payload->>'collection_entry_id')::uuid and l.shop_id = p_shop;
    insert into public.customer_ledger
      (id, shop_id, customer_id, amount, reason, ref_id, reversed_ref_id, business_date, at,
       note, created_at, created_by)
    values (
      gen_random_uuid(), p_shop, v_entry.customer_id, -v_entry.amount, 'collection_void',
      v_entry.id, v_entry.id, (p_payload->>'business_date')::date, now(),
      p_payload->>'reason', now(), p_user
    );
    v_rows := 1;
    v_ref_type := 'customer';
    v_ref_id := v_entry.customer_id;
    v_summary := 'إلغاء تحصيل: ' || v_entry.amount::text;
  end if;

  insert into public.op_log (id, shop_id, at, "by", kind, ref_type, ref_id, summary, scope, flags)
  values (
    p_op_id, p_shop, now(), p_user, p_kind, v_ref_type, v_ref_id, v_summary, 'shared',
    jsonb_build_object('rows', v_rows, 'over_limit', v_over)
  );

  return v_rows;
end;
$$;

revoke all on function public.execute_sale_operation(uuid, uuid, text, text, jsonb, uuid) from public;
revoke all on function public.execute_sale_operation(uuid, uuid, text, text, jsonb, uuid) from anon, authenticated;

-- الموزّع: نفس التوقيع القديم، فكل النداءات (apply_operation وdecide_review
-- وexecute_admin_operation) بتفضل شغالة من غير تغيير.
create or replace function public.execute_operation(
  p_shop uuid, p_user uuid, p_role text, p_kind text, p_payload jsonb, p_op_id uuid
)
returns int
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if p_kind in ('open_sale', 'add_sale_line', 'update_sale_line', 'set_sale_customer',
                'finalize_sale', 'void_open_sale', 'take_over_open_sale', 'collect_debt',
                'adjust_customer_balance', 'set_sale_note', 'void_collection') then
    return public.execute_sale_operation(p_shop, p_user, p_role, p_kind, p_payload, p_op_id);
  end if;
  return public.execute_base_operation(p_shop, p_user, p_role, p_kind, p_payload, p_op_id);
end;
$$;

revoke all on function public.execute_operation(uuid, uuid, text, text, jsonb, uuid) from public;
revoke all on function public.execute_operation(uuid, uuid, text, text, jsonb, uuid) from anon, authenticated;

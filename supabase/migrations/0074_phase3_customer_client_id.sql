-- المرحلة ٣ (بند ٦): معرّف العميل الجديد بييجي من الجهاز.
--
-- المشكلة: `create_customer` في 0031 بيدرج بـ`gen_random_uuid()`، فالجهاز ما يعرفش
-- معرّف العميل إلا بعد ما المزامنة ترجّع الصف. يعني كاشير في محل شبكته ضعيفة
-- يضيف عميل ويريد يبيع له آجل: مفيش معرّف يشاور عليه، فإما يستنى الشبكة أو
-- الفاتورة تبقى نقدي. والحالة دي عادية مش طرفية.
--
-- الحل: معرّف العميل = `op_id` (الجهاز هو اللي بيولّده). الجهاز بيكتب الصف
-- المتفائل بنفس المعرّف، والسيرفر بيدرج بنفس المعرّف، فالصف اللي بينزل من
-- المزامنة بيطابق المحلي بالحرف، والفاتورة الآجلة بتشاور على عميل له معرّف من
-- أول لحظة. مفيش مفتاح جديد في الحمولة، فمفيش توسيع لمفاتيح `create_customer`
-- المقبولة ولا تغيير في عقد الحمولة (`op-contract-parity`).
--
-- التكرار محمي بالبناء: `applied_ops` بتمنع تنفيذ نفس `op_id` مرتين، ومعرّف
-- العميل نفسه هو مفتاح الصف، فأي إعادة إدراج بتفشل بدل ما تعمل عميل تاني.

create or replace function public.execute_operation(
  p_shop uuid, p_user uuid, p_role text, p_kind text, p_payload jsonb, p_op_id uuid
)
returns int
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_name text;
  v_after jsonb;
begin
  -- الأنواع الـ11 بتاعة المرحلة ٣ (نفس تفويض 0050).
  if p_kind in ('open_sale', 'add_sale_line', 'update_sale_line', 'set_sale_customer',
                'finalize_sale', 'void_open_sale', 'take_over_open_sale', 'collect_debt',
                'adjust_customer_balance', 'set_sale_note', 'void_collection') then
    return public.execute_sale_operation(p_shop, p_user, p_role, p_kind, p_payload, p_op_id);
  end if;

  if p_kind = 'create_customer' then
    v_name := btrim(coalesce(p_payload->>'name', ''));
    insert into public.customers (id, shop_id, name, phone, note, credit_limit, active, created_by)
    values (
      p_op_id, p_shop, v_name,
      nullif(btrim(coalesce(p_payload->>'phone', '')), ''),
      nullif(btrim(coalesce(p_payload->>'note', '')), ''),
      null, true, p_user
    );
    v_after := public.customer_snapshot(p_op_id);
    perform public.write_entity_revision(p_shop, 'customer', p_op_id, null, v_after, p_kind,
                                         p_user, p_op_id);
    insert into public.op_log (id, shop_id, at, "by", kind, ref_type, ref_id, summary, scope)
    values (p_op_id, p_shop, now(), p_user, p_kind, 'customer', p_op_id,
            'عميل جديد: ' || (v_after->>'name'), 'shared');
    return 1;
  end if;

  return public.execute_base_operation(p_shop, p_user, p_role, p_kind, p_payload, p_op_id);
end;
$$;

revoke all on function public.execute_operation(uuid, uuid, text, text, jsonb, uuid) from public;
revoke all on function public.execute_operation(uuid, uuid, text, text, jsonb, uuid) from anon, authenticated;

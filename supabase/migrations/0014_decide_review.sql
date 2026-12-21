-- المرحلة 1 (بند 4): قرار المالك على عمليات `review_queue`.
--
-- قواعد مقصودة:
-- - المالك النشط في نفس المحل بس.
-- - القرار بيتم مرة واحدة: العملية اللي اتقرر فيها ما بتتقبلش تاني (`already_decided`).
-- - الموافقة بتنفّذ العملية **مرة واحدة** وتعلّم `applied_ops` كـ`applied`، والرفض
--   بيقفلها من غير أي أثر على الأرقام (ملاحظة إلزامية في الرفض).
-- - كل حاجة في معاملة واحدة: التنفيذ وتحديث الحالة مع بعض أو ولا حاجة.

-- تنفيذ الأنواع الإدارية التلاتة — نفس منطق apply_operation، مفصول عشان قرار المراجعة
-- يستخدمه بدل ما يكرر التحقق.
create or replace function public.execute_admin_operation(
  p_shop uuid, p_user uuid, p_kind text, p_payload jsonb
)
returns int
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_rows int := 0;
begin
  if p_kind = 'set_cashier_permission' then
    update public.cashier_permissions p
    set allowed = (p_payload->'allowed')::boolean, updated_at = now(), updated_by = p_user
    where p.shop_id = p_shop and p.action = p_payload->>'action';
    get diagnostics v_rows = row_count;
  elsif p_kind = 'register_device' then
    insert into public.devices (id, shop_id, code, name, created_by)
    values (gen_random_uuid(), p_shop, p_payload->>'device_code', btrim(p_payload->>'name'), p_user)
    on conflict (shop_id, code) do nothing;
    get diagnostics v_rows = row_count;
  elsif p_kind = 'rename_device' then
    update public.devices d
    set name = btrim(p_payload->>'name')
    where d.shop_id = p_shop and d.code = p_payload->>'device_code';
    get diagnostics v_rows = row_count;
  elsif p_kind = 'update_setting' then
    insert into public.settings (id, shop_id, key, value, created_by)
    values (gen_random_uuid(), p_shop, p_payload->>'key', p_payload->'value', p_user)
    on conflict (shop_id, key) do update set value = excluded.value;
    get diagnostics v_rows = row_count;
  end if;
  return v_rows;
end;
$$;

revoke all on function public.execute_admin_operation(uuid, uuid, text, jsonb) from public;
revoke all on function public.execute_admin_operation(uuid, uuid, text, jsonb) from anon, authenticated;

create or replace function public.decide_review(p_op_id uuid, p_decision text, p_note text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := auth.uid();
  v_shop uuid;
  v_row public.review_queue%rowtype;
  v_rows int := 0;
begin
  if v_user is null then
    return jsonb_build_object('status', 'rejected', 'reason', 'no_session');
  end if;
  if p_decision not in ('approve', 'reject') then
    return jsonb_build_object('status', 'rejected', 'reason', 'bad_decision');
  end if;

  select * into v_row from public.review_queue r where r.op_id = p_op_id;
  if not found then
    return jsonb_build_object('status', 'rejected', 'reason', 'not_found');
  end if;

  v_shop := v_row.shop_id;
  if not public.is_shop_owner(v_shop) then
    return jsonb_build_object('status', 'rejected', 'reason', 'owner_only');
  end if;
  if v_row.status <> 'pending' then
    return jsonb_build_object('status', 'rejected', 'reason', 'already_decided');
  end if;
  if p_decision = 'reject' and (p_note is null or btrim(p_note) = '') then
    return jsonb_build_object('status', 'rejected', 'reason', 'note_required');
  end if;

  if p_decision = 'approve' then
    v_rows := public.execute_admin_operation(v_shop, v_user, v_row.kind, v_row.payload);
    if v_rows <> 1 then
      raise exception 'decide_review: لم يتم كتابة أي صف للعملية %', p_op_id;
    end if;
    insert into public.applied_ops (id, status, at)
    values (p_op_id, 'applied', now())
    on conflict (id) do update set status = 'applied';
  else
    update public.applied_ops set status = 'rejected' where id = p_op_id;
  end if;

  update public.review_queue r
  set status = case when p_decision = 'approve' then 'approved' else 'rejected' end,
      decided_by = v_user,
      decision_note = p_note
  where r.op_id = p_op_id and r.status = 'pending';

  insert into public.op_log (id, shop_id, at, "by", kind, ref_type, ref_id, summary, scope, flags)
  values (
    gen_random_uuid(), v_shop, now(), v_user, 'review_decision', 'review', p_op_id,
    p_decision || coalesce(': ' || nullif(btrim(p_note), ''), ''),
    'owner', jsonb_build_object('decision', p_decision)
  );

  return jsonb_build_object('status', 'decided', 'decision', p_decision, 'rows', v_rows);
exception when others then
  raise;
end;
$$;

revoke all on function public.decide_review(uuid, text, text) from public;
revoke all on function public.decide_review(uuid, text, text) from anon;
grant execute on function public.decide_review(uuid, text, text) to authenticated;

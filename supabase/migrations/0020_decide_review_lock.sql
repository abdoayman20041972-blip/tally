-- المرحلة 1 (إصلاح مراجعة): قرار المراجعة بقى بقفل صف.
--
-- 0014 بيقرأ الصف بلا `for update` ويتحقق من `status = 'pending'` بعد التنفيذ، فطلبين
-- متزامنين الاتنين بينفذوا `execute_admin_operation` وبيسجلوا مرتين (مراجعة هليوم،
-- عالي-8 ومراجعة GLM، متوسط-4). القاعدة: مفيش تعديل على migration قديمة، فالدالة
-- معادة بالكامل هنا بفرق القفل وفحص `row_count`.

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
  v_decided int := 0;
begin
  if v_user is null then
    return jsonb_build_object('status', 'rejected', 'reason', 'no_session');
  end if;
  if p_decision not in ('approve', 'reject') then
    return jsonb_build_object('status', 'rejected', 'reason', 'bad_decision');
  end if;

  -- قفل الصف: قرارين متزامنين على نفس العملية كانوا الاتنين ينفذوا
  -- execute_admin_operation قبل ما التحديث يحسم واحد (مراجعة هليوم، عالي-8).
  select * into v_row from public.review_queue r where r.op_id = p_op_id for update;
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
  get diagnostics v_decided = row_count;
  if v_decided <> 1 then
    -- القرار اتحسم من طلب تاني في نفس اللحظة: مفيش تنفيذ تاني.
    return jsonb_build_object('status', 'rejected', 'reason', 'already_decided');
  end if;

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

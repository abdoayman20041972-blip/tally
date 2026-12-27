-- دمج المرحلتين 3 و5: إعادة بناء بوّابة `apply_operation`.
--
-- 0064 (المرحلة 5) كانت بتعمل rename لنسخة 0051 وتحط بوّابة بتحوّل أنواع
-- المرحلة 5 لمسارها والباقي لـ`apply_operation_core`. بعدها 0072 (المرحلة 3)
-- أعادت بناء `apply_operation` هي كمان وبعتت كل نوع مش بتاعها لـ
-- `apply_operation_0033` — يعني بوّابة 5 اختفت من السلسلة، وأنواع 5 بقت
-- ترجع `rejected` / `unknown_kind` (اتكشف في pgTAP بعد دمج الفرعين).
--
-- القاعدة في الريبو: مفيش تعديل على ترحيل قديم. فالتصحيح هنا: النسخة الحالية
-- (0072، المرحلة 3) بتتعاد تسميتها، وبوّابة 0064 بتتعاد تحت اسم
-- `apply_operation_phase5`، و`apply_operation` بقت موزّع صغير بين الاتنين.
-- سلسلة النداء بعد الدمج: apply_operation → (نوع 5) apply_operation_phase5،
-- أو (أي نوع تاني) apply_operation_phase3 → apply_operation_0033 عند اللزوم.

alter function public.apply_operation(jsonb) rename to apply_operation_phase3;

revoke all on function public.apply_operation_phase3(jsonb) from public;
revoke all on function public.apply_operation_phase3(jsonb) from anon, authenticated;

create or replace function public.apply_operation_phase5(payload jsonb)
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
  v_reason text;
  v_stored text;
begin
  -- الأنواع القديمة بتروح لنسخة 0031 زي ما هي — مفيش نسخة تانية من قواعدها.
  if not coalesce(v_kind = any (public.phase5_kinds()), false) then
    return public.apply_operation_core(payload);
  end if;

  if v_user is null then
    return jsonb_build_object('status', 'rejected', 'reason', 'no_session');
  end if;

  begin
    v_op_id := (payload->>'op_id')::uuid;
  exception when others then
    return jsonb_build_object('status', 'rejected', 'reason', 'bad_op_id');
  end;

  -- idempotency أول حاجة، زي 0031: الصف بيتكتب قبل التحقق.
  insert into public.applied_ops (id, status, at) values (v_op_id, 'applied', now())
  on conflict (id) do nothing;
  get diagnostics v_marked = row_count;
  if v_marked = 0 then
    select a.status into v_stored from public.applied_ops a where a.id = v_op_id;
    return jsonb_build_object('status', coalesce(v_stored, 'applied'),
                              'reason', 'already_' || coalesce(v_stored, 'applied'),
                              'op_id', v_op_id);
  end if;

  select count(*) into v_memberships from public.shop_members m
  where m.user_id = v_user and m.active and m.removed_at is null;
  if v_memberships = 0 then
    select m.shop_id into v_shop from public.shop_members m
    where m.user_id = v_user order by (m.removed_at is null) desc, m.active desc limit 1;
    if v_shop is null then
      update public.applied_ops set status = 'rejected' where id = v_op_id;
      return jsonb_build_object('status', 'rejected', 'reason', 'no_membership');
    end if;
    perform public.enqueue_review(v_shop, v_user, v_op_id, v_kind, payload, null, 'member_inactive');
    return jsonb_build_object('status', 'review', 'reason', 'member_inactive', 'op_id', v_op_id);
  end if;
  if v_memberships > 1 then
    update public.applied_ops set status = 'rejected' where id = v_op_id;
    return jsonb_build_object('status', 'rejected', 'reason', 'duplicate_membership');
  end if;

  select m.shop_id, m.role into v_shop, v_role from public.shop_members m
  where m.user_id = v_user and m.active and m.removed_at is null;

  -- القفل قبل التحقق مش بعده: التحقق بيقرا rev والرصيد والحالة.
  if v_kind in ('record_expense', 'edit_expense', 'void_expense',
                'create_expense_category', 'set_expense_category_active',
                'record_waste', 'correct_waste') then
    perform public.phase5_lock(v_shop, 'expenses');
  else
    perform public.phase5_lock(v_shop, 'suppliers');
  end if;

  v_reason := public.validate_operation(v_shop, v_role, v_kind, payload);
  if v_reason is not null then
    if v_reason = 'permission_denied' then
      perform public.enqueue_review(v_shop, v_user, v_op_id, v_kind, payload, null, 'permission_pending');
      return jsonb_build_object('status', 'review', 'reason', 'permission_pending', 'op_id', v_op_id);
    end if;
    perform public.mark_rejected(v_shop, v_user, v_op_id, v_kind, v_reason,
                                public.operation_reason_scope(v_reason));
    return jsonb_build_object('status', 'rejected', 'reason', v_reason);
  end if;

  begin
    v_rows := public.execute_operation(v_shop, v_user, v_role, v_kind, payload, v_op_id);
    if v_rows <> 1 then
      raise exception 'apply_operation: لم يتم كتابة أي صف للعملية %', v_op_id;
    end if;
  exception when others then
    -- `enqueue_review` (0031) بتحوّل `applied_ops` لـ`review` جوه نفس الاستدعاء،
    -- فالصف ما بيفضلش `applied` لعملية ما اتنفذتش، وإعادة الإرسال بترجع
    -- `already_review` مش `already_applied`. الحارس على السلوك ده في
    -- `phase5_external_fixes.sql` (بند عالي-1 عند المتكيف).
    perform public.enqueue_review(v_shop, v_user, v_op_id, v_kind, payload, null, sqlerrm);
    return jsonb_build_object('status', 'review', 'reason', 'server_error', 'op_id', v_op_id);
  end;

  return jsonb_build_object('status', 'applied', 'op_id', v_op_id, 'rows', v_rows);
end;
$$;

revoke all on function public.apply_operation_phase5(jsonb) from public;
revoke all on function public.apply_operation_phase5(jsonb) from anon, authenticated;

create or replace function public.apply_operation(payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_kind text := payload->>'kind';
begin
  if coalesce(v_kind = any (public.phase5_kinds()), false) then
    return public.apply_operation_phase5(payload);
  end if;
  return public.apply_operation_phase3(payload);
end;
$$;

revoke all on function public.apply_operation(jsonb) from public;
revoke all on function public.apply_operation(jsonb) from anon;
grant execute on function public.apply_operation(jsonb) to authenticated;

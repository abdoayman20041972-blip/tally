-- دمج المرحلتين 3 و5: إعادة بوّابة `execute_operation`.
--
-- نفس اللي حصل في `apply_operation` (0083): 0064 عملت بوّابة لتنفيذ أنواع
-- المرحلة 5، وبعدها 0074 و0075 (المرحلة 3) أعادوا بناء `execute_operation`،
-- و0075 سمّت النسخة اللي قبلها `execute_base_operation` — يعني بوّابة 5 خرجت من
-- السلسلة، وأنواع 5 بقت ترجع صفر صفوف ("لم يتم كتابة أي صف للعملية").
--
-- التصحيح: النسخة الحالية (0075) بقت `execute_operation_phase3`، وبوّابة 0064
-- اتعادت باسم `execute_operation_phase5`، والموزّع بيروح بأنواع 5 لبوّابة 5
-- وأي نوع تاني لنسخة 3.

alter function public.execute_operation(uuid, uuid, text, text, jsonb, uuid)
  rename to execute_operation_phase3;

revoke all on function public.execute_operation_phase3(uuid, uuid, text, text, jsonb, uuid) from public;
revoke all on function public.execute_operation_phase3(uuid, uuid, text, text, jsonb, uuid) from anon, authenticated;

  p_shop uuid, p_user uuid, p_role text, p_kind text, p_payload jsonb, p_op_id uuid
)
returns int
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if p_kind = any (public.phase5_kinds()) then
    if p_kind in ('record_expense', 'edit_expense', 'void_expense',
                  'create_expense_category', 'set_expense_category_active',
                  'record_waste', 'correct_waste') then
      return public.execute_phase5_expenses_operation(p_shop, p_user, p_role, p_kind, p_payload, p_op_id);
    end if;
    return public.execute_phase5_money_operation(p_shop, p_user, p_role, p_kind, p_payload, p_op_id);
  end if;
  return public.execute_operation_core(p_shop, p_user, p_role, p_kind, p_payload, p_op_id);
end;
$$;

revoke all on function public.execute_operation(uuid, uuid, text, text, jsonb, uuid) from public;

revoke all on function public.execute_operation_phase5(uuid, uuid, text, text, jsonb, uuid) from public;
revoke all on function public.execute_operation_phase5(uuid, uuid, text, text, jsonb, uuid) from anon, authenticated;

create or replace function public.execute_operation(
  p_shop uuid, p_user uuid, p_role text, p_kind text, p_payload jsonb, p_op_id uuid
)
returns int
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if coalesce(p_kind = any (public.phase5_kinds()), false) then
    return public.execute_operation_phase5(p_shop, p_user, p_role, p_kind, p_payload, p_op_id);
  end if;
  return public.execute_operation_phase3(p_shop, p_user, p_role, p_kind, p_payload, p_op_id);
end;
$$;

revoke all on function public.execute_operation(uuid, uuid, text, text, jsonb, uuid) from public;
revoke all on function public.execute_operation(uuid, uuid, text, text, jsonb, uuid) from anon, authenticated;

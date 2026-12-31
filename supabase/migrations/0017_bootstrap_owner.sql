-- المرحلة 1 (بند 9 — خطة 8.1 و15.2): أول مالك.
--
-- أول حساب مالك بيتعمل وقت الإعداد، مش من التطبيق (التطبيق بيعمل كاشيرين بس،
-- 7.8). قبل 0016 كان لازم حد يكتب `app_metadata.shop_id` بالإيد في الداشبورد؛
-- بعد الهوك بقى الـclaim بيتحسب من `shop_members`، فالمطلوب بقى صف محل + صف
-- عضوية مالك — والدالة دي بتعملهم مع بعض بشكل idempotent.
--
-- بتتندى من SQL Editor في الداشبورد (postgres) أو من سكربت الإعداد، ومش متاحة
-- لأي دور عميل: من غير كده أي حساب مسجّل يقدر يعمل محل ويبقى مالكه.

create or replace function public.bootstrap_owner(
  p_shop_name text,
  p_user_id uuid,
  p_display_name text
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_shop_id uuid;
  v_existing uuid;
  v_name text := btrim(coalesce(p_shop_name, ''));
  v_display text := btrim(coalesce(p_display_name, ''));
begin
  if p_user_id is null then
    raise exception 'bootstrap_owner: user_id مطلوب' using errcode = 'null_value_not_allowed';
  end if;
  if v_name = '' then
    raise exception 'bootstrap_owner: اسم المحل مطلوب' using errcode = 'check_violation';
  end if;
  if v_display = '' then
    raise exception 'bootstrap_owner: اسم العرض مطلوب' using errcode = 'check_violation';
  end if;

  -- idempotent: لو الحساب عضو أصلًا، بنرجّع محله بدل ما نعمل محل تاني.
  select m.shop_id into v_existing
  from public.shop_members m
  where m.user_id = p_user_id and m.removed_at is null
  limit 1;
  if v_existing is not null then
    return v_existing;
  end if;

  insert into public.shops (id, name, created_by)
  values (gen_random_uuid(), v_name, p_user_id)
  returning id into v_shop_id;

  -- trigger shops_seed_permissions بيكتب الـ19 صلاحية الافتراضية للمحل الجديد.
  insert into public.shop_members (id, user_id, shop_id, display_name, role, active, created_by)
  values (gen_random_uuid(), p_user_id, v_shop_id, v_display, 'owner', true, p_user_id);

  return v_shop_id;
end;
$$;

revoke all on function public.bootstrap_owner(text, uuid, text) from public;
revoke all on function public.bootstrap_owner(text, uuid, text) from anon, authenticated;

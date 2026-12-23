-- المرحلة 1 (إصلاح مراجعة): حراسة `app_metadata` في الهوك وقفل إعداد أول مالك.
--
-- (أ) الهوك في 0016 بيعمل `coalesce(claims->'app_metadata', '{}')`؛ لو القيمة موجودة
--     بس مش object (نص أو مصفوفة) الكاست بيرمي ويفشل إصدار التوكن (مراجعة هليوم، متوسط).
-- (ب) `bootstrap_owner` من غير قفل: نداءان متزامنان بينشئوا محلين وعضويتين
--     (مراجعة هليوم/GLM/المتكيف). بنضيف قفل استشاري على مستوى المعاملة.
--
-- القاعدة: مفيش تعديل على migration قديم، فالدالتان معادتان بالكامل هنا بفرق الحراسة والقفل.

create or replace function public.custom_access_token_hook(event jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid;
  v_claims jsonb;
  v_meta jsonb;
  v_count int;
  v_member public.shop_members%rowtype;
begin
  begin
    v_user := (event->>'user_id')::uuid;
  exception when others then
    -- حدث مش مفهوم: بنرجّعه زي ما هو بدل ما نكسر إصدار التوكن.
    return event;
  end;

  if v_user is null then
    return event;
  end if;

  v_claims := coalesce(event->'claims', '{}'::jsonb);
  -- أي شكل غير object بيرجع {} بدل ما يرمي ويفشل إصدار التوكن.
  v_meta := case
    when jsonb_typeof(v_claims->'app_metadata') = 'object' then v_claims->'app_metadata'
    else '{}'::jsonb
  end;

  -- الإزالة (removed_at) بتشيل العضوية من الحساب حتى لو الصف لسه active،
  -- زي is_active_member بعد 0015.
  select count(*) into v_count
  from public.shop_members m
  where m.user_id = v_user and m.removed_at is null;

  if v_count = 1 then
    select * into v_member
    from public.shop_members m
    where m.user_id = v_user and m.removed_at is null;

    v_meta := v_meta || jsonb_build_object(
      'shop_id', v_member.shop_id,
      'shop_role', v_member.role,
      'member_active', v_member.active
    );
  else
    -- مفيش عضوية، أو أكتر من واحدة (حالة مرفوضة أصلًا في apply_operation):
    -- ما بنحطش محل ولا دور، وبنشيل أي قيمة قديمة عشان توكن قديم ما يفضلش شغال.
    v_meta := (v_meta - 'shop_id' - 'shop_role') || jsonb_build_object('member_active', false);
  end if;

  v_claims := jsonb_set(v_claims, '{app_metadata}', v_meta, true);
  return jsonb_set(event, '{claims}', v_claims, true);
end;
$$;

-- الهوك بيتنادى من خدمة Auth بس. مفيش دور عميل بيقدر ينفّذه.
revoke all on function public.custom_access_token_hook(jsonb) from public;
revoke all on function public.custom_access_token_hook(jsonb) from anon, authenticated;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'supabase_auth_admin') then
    execute 'grant execute on function public.custom_access_token_hook(jsonb) to supabase_auth_admin';
    execute 'grant select on public.shop_members to supabase_auth_admin';
  end if;
end $$;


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

  -- قفل استشاري: نداءان متزامنان كانوا بينشئوا محلين وعضويتين مكررتين.
  perform pg_advisory_xact_lock(hashtext('public.bootstrap_owner'));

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

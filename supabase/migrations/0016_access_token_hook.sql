-- المرحلة 1 (بند 8 — خطة 7.2 و7.3): الـclaim بتاع المحل والدور بيتحسب من
-- `shop_members` وقت إصدار التوكن، مش بيتكتب بالإيد في الداشبورد.
--
-- ليه: سياسة `poc_notes` (0004) بتقرا `app_metadata.shop_id`، والاستريمات
-- بتقرا `shop_members` مباشرة. الـclaim نفسه كان ممكن يتحط غلط من الداشبورد،
-- وساعتها الحساب يقرا ويكتب في محل مش بتاعه. الهوك ده بيقفل الفتحة: التوكن
-- الجديد بياخد المحل والدور من العضوية الفعلية، ولو مفيش عضوية (أو أكتر من
-- واحدة) بيتشالوا خالص.
--
-- بيتفعّل من إعدادات Supabase (Authentication → Hooks) أو من config.toml
-- محليًا؛ الدالة نفسها مش بتشتغل من الكلاينت.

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
  v_meta := coalesce(v_claims->'app_metadata', '{}'::jsonb);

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

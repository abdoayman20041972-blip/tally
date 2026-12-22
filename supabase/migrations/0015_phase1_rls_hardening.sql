-- المرحلة 1 (بند 5.3 — تشديد لقيته بوابة pgTAP): العضوية «النشطة» لازم تكون
-- كمان «مش مشالة»، والدالتين المساعدتين بتوع RLS ما يبقوش متاحين لـanon.
--
-- 1) is_active_member كانت بتتأكد من active بس. الإزالة بتتسجل في removed_at،
--    فالعضو المشال لو الصف فضل active = true كان لسه بيقرا أجهزة وإعدادات
--    وصلاحيات وسجل عمليات المحل (0013 بتستخدم الدالة دي في كل سياسات القراءة).
--    التطبيق نفسه (membershipState في src/domain/auth.ts) بيعتبر removed_at
--    إزالة مهما كانت active — فالـRLS لازم تقول نفس الكلام.
-- 2) is_active_member وis_shop_owner اتخلقوا في 0001 و0007 و0012 بـrevoke من
--    public بس، والـdefault ACL بتاعة Supabase بتدي anon EXECUTE على أي دالة
--    جديدة في public، فالـanon كان لسه معاه EXECUTE على الاتنين. الدالتين
--    بترجّع false لـanon (auth.uid() فاضي) فمفيش تسريب، بس الصلاحية نفسها
--    ما ينفعش تفضل.

create or replace function public.is_active_member(target_shop uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
    from public.shop_members m
    where m.user_id = auth.uid()
      and m.shop_id = target_shop
      and m.active
      and m.removed_at is null
  );
$$;

revoke all on function public.is_active_member(uuid) from public;
revoke all on function public.is_active_member(uuid) from anon;
grant execute on function public.is_active_member(uuid) to authenticated;

-- is_shop_owner نفس الحكاية: المنطق بتاعها صح (بتبص على removed_at)، الناقص
-- هو سحب EXECUTE الافتراضي من anon.
revoke all on function public.is_shop_owner(uuid) from public;
revoke all on function public.is_shop_owner(uuid) from anon;
grant execute on function public.is_shop_owner(uuid) to authenticated;

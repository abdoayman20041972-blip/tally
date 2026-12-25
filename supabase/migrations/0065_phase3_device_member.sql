-- المرحلة ٣: ربط كود الجهاز بعضوية حقيقية (مراجعة جولة ٦، ع-١٠ النص الثاني).
--
-- كود الجهاز كان **ادعاء** من العميل: أي حد يعرف كود جهاز المالك يكتبه في
-- الحمولة، والفحوص اللي بتعتمد عليه (owner_changed، والاستلام) بتبقى على ورق.
-- العمود ده بيربط الجهاز بعضو، والفحص بيرفض الجهاز المربوط بعضو تاني.
--
-- القيمة الافتراضية null: الأجهزة الموجودة قبل الترحيل بلا ربط، وبتفضل شغالة
-- (الربط إجراء إداري، مش شرط لتشغيل جهاز موجود).

alter table public.devices
  add column if not exists member_id uuid references public.shop_members(id) on delete set null;

create index if not exists devices_member_idx on public.devices (member_id);

-- الجهاز المربوط بعضو: لازم يكون صاحب العملية. غير المربوط: مسموح (زي قبل كده).
create or replace function public.device_member_ok(p_shop uuid, p_code text, p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce((
    select case
      -- الجهاز غير المربوط: شغال زي قبل كده.
      when d.member_id is null then true
      -- المالك بيشتغل على أي جهاز في محلّه، حتى لو كاشير سجّله: محل صغير
      -- بجهاز أو اتنين، وقفل المالك على جهازه مش حماية (مراجعة GLM، عالي-1).
      when exists (
        select 1 from public.shop_members o
        where o.shop_id = p_shop and o.user_id = p_user and o.role = 'owner'
          and o.active and o.removed_at is null
      ) then true
      -- الكاشير مربوط بجهازه: ما يشتغلش على جهاز عضو تاني.
      else exists (
        select 1 from public.shop_members m
        where m.id = d.member_id and m.user_id = p_user and m.shop_id = p_shop
      )
    end
    from public.devices d
    where d.shop_id = p_shop and d.code = p_code
  ), false);
$$;

revoke all on function public.device_member_ok(uuid, text, uuid) from public;
revoke all on function public.device_member_ok(uuid, text, uuid) from anon, authenticated;

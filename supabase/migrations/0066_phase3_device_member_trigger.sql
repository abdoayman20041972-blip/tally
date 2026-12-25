-- المرحلة ٣: ربط الجهاز بعضويته وقت التسجيل (تكملة 0065، مراجعة جولة ٧).
--
-- 0065 ضاف `devices.member_id` وفحص `device_member_ok`، لكن مفيش حاجة كانت
-- بتكتب العمود: كل الأجهزة بتفضل null والفحص بيعدّي دايمًا — يعني الربط كان
-- ميت عمليًا. الـtrigger ده بيسجّل العضو اللي سجّل الجهاز، من غير ما نلمس
-- `execute_admin_operation` في 0031 (ترحيل قديم ما يتعدّلش).

create or replace function public.devices_set_member()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if new.member_id is null and new.created_by is not null then
    select m.id into new.member_id
    from public.shop_members m
    where m.shop_id = new.shop_id
      and m.user_id = new.created_by
      and m.active
      and m.removed_at is null
    limit 1;
  end if;
  return new;
end;
$$;

revoke all on function public.devices_set_member() from public;
revoke all on function public.devices_set_member() from anon, authenticated;

drop trigger if exists devices_set_member on public.devices;
create trigger devices_set_member
  before insert on public.devices
  for each row execute function public.devices_set_member();

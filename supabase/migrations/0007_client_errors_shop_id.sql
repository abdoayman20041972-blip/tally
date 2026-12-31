-- إصلاح بند عالي (الفحص المجمع — الجولة 0): client_errors بلا shop_id، وسياسة الإدراج
-- كانت بتفحص user_id = auth.uid() بس من غير فحص العضوية النشطة (خطة 7.3).
-- 0001 اتصلح للمشاريع الجديدة، والملف ده بيوصّل المشروع اللي اتعمل قبل كده.

alter table public.client_errors
  add column if not exists shop_id uuid references public.shops(id);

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
  );
$$;

revoke all on function public.is_active_member(uuid) from public;
grant execute on function public.is_active_member(uuid) to authenticated;

drop policy if exists client_errors_insert_own on public.client_errors;
create policy client_errors_insert_own on public.client_errors
for insert to authenticated
with check (
  user_id = auth.uid()
  and shop_id is not null
  and public.is_active_member(shop_id)
);

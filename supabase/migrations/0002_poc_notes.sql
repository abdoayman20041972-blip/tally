-- Tally phase 0: poc_notes (PoC-only table, dropped in phase 1)
-- Source of truth: the statements executed on the live project
-- (vkyldrsnbkttzrxiruoe) on 2026-12-21, as recorded in the phase 0 report §3.4.
-- Text columns on purpose: the PoC only proves offline sync, it is not a domain table.

create table if not exists public.poc_notes (
  id text primary key,
  shop_id text not null,
  body text not null,
  created_by text,
  created_at text
);

alter table public.poc_notes enable row level security;
alter table public.poc_notes force row level security;

-- الـdefault ACL بتاعة Supabase بتمنح anon وauthenticated كل الصلاحيات على أي جدول
-- جديد في public. TRUNCATE ما بيمشيش على RLS، فممنوع يفضل على جدول محمي بيه:
-- بنسحب كل حاجة الأول، وبعدين نمنح الأربعة المقصودين بس.
revoke all on public.poc_notes from anon;
revoke all on public.poc_notes from authenticated;

-- signed-in users only, and only their own shop's rows (plan 7.2/7.3).
-- The shop comes from the server-set app_metadata claim, never from the client body.
-- no delete for anybody (plan 5.1: corrections are reversals).
drop policy if exists poc_notes_read on public.poc_notes;
create policy poc_notes_read on public.poc_notes for select to authenticated
using (shop_id = (auth.jwt() -> 'app_metadata' ->> 'shop_id'));

drop policy if exists poc_notes_write on public.poc_notes;
create policy poc_notes_write on public.poc_notes for insert to authenticated
with check (shop_id = (auth.jwt() -> 'app_metadata' ->> 'shop_id'));

drop policy if exists poc_notes_update on public.poc_notes;
create policy poc_notes_update on public.poc_notes for update to authenticated
using (shop_id = (auth.jwt() -> 'app_metadata' ->> 'shop_id'))
with check (shop_id = (auth.jwt() -> 'app_metadata' ->> 'shop_id'));

grant select, insert, update on public.poc_notes to authenticated;

-- PowerSync replication: the table must be in the publication, and the
-- replication role needs SELECT or stream validation fails with
-- "permission denied for table poc_notes".
do $$
begin
  alter publication powersync add table public.poc_notes;
exception
  when duplicate_object then null;
  when undefined_object then
    raise notice 'publication powersync not found - create the PowerSync publication first';
end $$;

-- The replication role is created by the PowerSync guided setup, so its name
-- is project-specific. On the live project it is powersync_ca0f88aba98c92cac12f0fdc.
do $$
declare
  r text;
begin
  for r in select rolname from pg_roles where rolname like 'powersync\_%'
  loop
    execute format('grant select on public.poc_notes to %I', r);
  end loop;
end $$;

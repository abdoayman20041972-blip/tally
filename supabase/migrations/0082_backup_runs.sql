-- 7أ (خطة المرحلة ٧، بند ١ خطوة ٤ وبند ٥) — كتابة `backup_runs` من الـworkflow
-- وقراءتها للمالك.
--
-- `backup_runs` موجود من 0001 بأربعة أعمدة. اللي بيتضاف هنا: عمود `error`
-- (سبب الفشل للنص اللي بيظهر في الكارت)، ودالة الكتابة الوحيدة، وسياسة القراءة.
--
-- مفيش insert مباشر لأي دور: الكتابة عن طريق `record_backup_run` بس، والمنح
-- لدور النسخ بس (backup_role). مفيش `p_release_tag` حر: الدالة بتتحقق من نمط
-- اسم النسخة، فالاسم اللي بيدخل الجدول هو نفسه اسم الملف اللي اترفع.

alter table public.backup_runs
  add column if not exists error text;

create or replace function public.record_backup_run(
  p_status text,
  p_release_tag text,
  p_error text
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_id uuid := gen_random_uuid();
begin
  if p_status is null or p_status not in ('success', 'failed') then
    raise exception 'invalid backup status: %', coalesce(p_status, 'null')
      using errcode = '22023';
  end if;

  -- نفس نمط اسم النسخة في بند ١: tally-YYYYMMDDTHHMMSSZ-<sha7>-<sha256_12>
  if p_release_tag is null
     or p_release_tag !~ '^tally-[0-9]{8}T[0-9]{6}Z-[0-9a-f]{7}-[0-9a-f]{12}$' then
    raise exception 'invalid release tag: %', coalesce(p_release_tag, 'null')
      using errcode = '22023';
  end if;

  if p_status = 'success' and p_error is not null then
    raise exception 'a successful run must not carry an error'
      using errcode = '22023';
  end if;

  -- الحد في السيرفر مش في العميل بس: نفس left(p_detail, 500) اللي في 0081 (ل-2).
  insert into public.backup_runs (id, ran_at, status, release_tag, error)
  values (v_id, now(), p_status, p_release_tag, left(p_error, 500));

  return v_id;
end $$;

revoke all on function public.record_backup_run(text, text, text) from public, anon, authenticated, service_role;
grant execute on function public.record_backup_run(text, text, text) to backup_role;

-- القراءة: المالك بس، من شاشة الإعدادات باستعلام مباشر (مفيش استريم ولا جدول
-- محلي — القرار مسجل في DECISIONS.md: `backup_runs` صفوف مشروع كاملة بلا
-- `shop_id`، والاستريم بصيغة IN (SELECT …) على جدول بلا shop_id مش مضمون).
create policy backup_runs_select_owner on public.backup_runs
  for select to authenticated
  using (public.is_any_shop_owner());

grant select on public.backup_runs to authenticated;

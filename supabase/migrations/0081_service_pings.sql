-- 7أ (خطة المرحلة ٧، بند ٣) — سجل النبض، والتوكنات اللي بيكتب بيه.
--
-- الفكرة: الـdead-man محتاج مصدر حقيقة مستقل عن `backup_runs` (لأن مشروع
-- Supabase الموقوف بيوقف الفحص نفسه). فكل بينج بيتكتب صف هنا، والقراءة للسجل
-- للمالك من الشاشة، وللـdead-man عن طريق `last_service_ping` بدور مخصص.
--
-- `anon` مالوش أي صلاحية، و`backup_role` مش مستخدم في job النبض: دور النبض
-- (`ping_role`) بينفّذ دالتين بس ومش بيقرا أي جدول.

create table if not exists public.private_tokens (
  name text primary key,
  -- الهاش بس. التوكن الخام مش مخزّن في القاعدة؛ والهاش بيدخل النسخة
  -- الاحتياطية (نطاق public كامل) وهو جوه أرشيف مشفّر بـage — قررناه صريح
  -- في DECISIONS.md بدل ما ندّعي إنه برّه النسخة.
  token_hash text not null check (token_hash ~ '^[0-9a-f]{64}$'),
  created_at timestamptz not null default now(),
  rotated_at timestamptz
);

create table if not exists public.service_pings (
  id uuid primary key default gen_random_uuid(),
  source text not null check (source in ('supabase', 'powersync')),
  at timestamptz not null default now(),
  ok boolean not null default true,
  detail text
);

create index if not exists service_pings_source_at_idx
  on public.service_pings (source, at desc);

alter table public.private_tokens enable row level security;
alter table public.private_tokens force row level security;
alter table public.service_pings enable row level security;
alter table public.service_pings force row level security;

-- لا صلاحية لأي دور عميل. مفيش سياسة على `private_tokens` خالص: الجدول
-- بيتقرا من الدوال الـsecurity definer بس.
-- public كمان صريح: الاعتماد على إن PUBLIC مالوش صلاحية افتراضيًا مش ضمان،
-- و0001 مش في اللقطة اللي المراجعين قروا منها (ل-2).
revoke all on public.private_tokens from public, anon, authenticated;
revoke all on public.service_pings from public, anon, authenticated;

-- ---------- دالة مساعدة: مالك أي محل ----------
-- مكانها هنا مش في 0082 زي ما الخطة قالت، عشان سياسة `service_pings` في نفس
-- الترحيل ده محتاجاها (الملحق، بند مفتوح ٤: دائرية M1/M2). سياسة
-- `backup_runs` في 0082 بتستخدم نفس الدالة.
create or replace function public.is_any_shop_owner()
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
      and m.role = 'owner'
      and m.active
      -- 0015: الإزالة بتتسجل في removed_at والصف ممكن يفضل active، فمن غير
      -- الشرط ده مالك مُزال يفضل يقرا backup_runs وservice_pings للأبد.
      and m.removed_at is null
  );
$$;

revoke all on function public.is_any_shop_owner() from public, anon, authenticated, service_role;
grant execute on function public.is_any_shop_owner() to authenticated;

-- ---------- الكتابة: دالة واحدة بتوكن ----------
-- المعاملين الأولين هما العقد اللي في الخطة (المصدر والتوكن). `p_ok` و`p_detail`
-- اتزادوا بافتراضي عشان اللي بينادي بالشكل القديم يفضل شغال: بينج فاشل بيتسجل
-- بصف `ok = false` بدل ما يختفي، و`last_service_ping` بيتجاهله فيبان في الـdead-man.
create or replace function public.record_service_ping(
  p_source text,
  p_token text,
  p_ok boolean default true,
  p_detail text default null
)
returns timestamptz
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_at timestamptz := now();
  v_hash text;
begin
  if p_source is null or p_source not in ('supabase', 'powersync') then
    raise exception 'unknown ping source: %', coalesce(p_source, 'null')
      using errcode = '22023';
  end if;

  -- توكن فاضي بيترفض صريح: من غير الشرط ده كان بيفشل «آمنًا» بمقارنة الهاش،
  -- لكن الرسالة كانت بتقول «توكن غلط» بدل «توكن ناقص» (ل-2).
  if p_token is null or p_token = '' then
    raise exception 'ping token is required' using errcode = '22023';
  end if;

  -- sha256 المدمج (PG11+) — من غير ما نعتمد على مكان pgcrypto في search_path.
  v_hash := encode(sha256(convert_to(p_token, 'UTF8')), 'hex');

  if not exists (
    select 1 from public.private_tokens t
    where t.name = p_source and t.token_hash = v_hash
  ) then
    raise exception 'invalid ping token' using errcode = '42501';
  end if;

  insert into public.service_pings (source, at, ok, detail)
  values (p_source, v_at, coalesce(p_ok, true), left(p_detail, 500));

  return v_at;
end $$;

revoke all on function public.record_service_ping(text, text, boolean, text) from public, anon, authenticated, service_role;
grant execute on function public.record_service_ping(text, text, boolean, text) to ping_role;

-- ---------- القراءة: للـdead-man دور مخصص، وللمالك شاشة ----------
create or replace function public.last_service_ping(p_source text)
returns timestamptz
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select max(p.at)
  from public.service_pings p
  where p.source = p_source
    and p.ok;
$$;

revoke all on function public.last_service_ping(text) from public, anon, authenticated, service_role;
grant execute on function public.last_service_ping(text) to ping_role;

-- شبكة أمان backup_role على الجدولين اللي الترحيل ده بيعملهم: 0080 بيلف على
-- الجداول الموجودة وقتها بس، والجدولين دول بيتعملوا بعده (مراجعة ميوز، 27
-- ديسمبر). الشرط زي 0080: السياسة بتتعمل بس لو BYPASSRLS مش متاح.
do $$
declare
  t text;
begin
  if (select rolbypassrls from pg_roles where rolname = 'backup_role') then
    return;
  end if;
  foreach t in array array['private_tokens', 'service_pings'] loop
    execute format('drop policy if exists backup_role_read on public.%I', t);
    execute format('create policy backup_role_read on public.%I for select to backup_role using (true)', t);
  end loop;
end $$;

create policy service_pings_select_owner on public.service_pings
  for select to authenticated
  using (public.is_any_shop_owner());

grant select on public.service_pings to authenticated;

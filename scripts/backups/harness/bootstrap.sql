-- شكل Supabase المصغّر لقاعدة الاختبار (CI بس).
--
-- الـdrill بيشغّل ترحيلات التطبيق الحقيقية على Postgres عادي، فمحتاج الحاجات
-- اللي Supabase بيوفّرها قبل أي ترحيل: الأدوار (anon/authenticated/service_role/
-- supabase_auth_admin)، وسكيما auth بدوالها، وجدول سجل الترحيلات.
--
-- ده مش بديل عن drill على مشروع Supabase حقيقي (شوف DEBT.md في التطبيق)، ده
-- بيخلي السكربتات نفسها تتحقق في CI على كل تعديل.

-- Supabase بيثبّت pgcrypto في schema `extensions` مش في `public`، وترحيلات
-- التطبيق بتستدعي الدوال بالاسم الكامل (`extensions.digest` في 0047). السكيما
-- دي كانت ناقصة هنا، فالـdrill كان بيفشل عند أول ترحيل بيستخدمها رغم إنها
-- موجودة على الحي.
create schema if not exists extensions;

create extension if not exists pgcrypto with schema extensions;

do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'create role anon nologin noinherit';
  end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then
    execute 'create role authenticated nologin noinherit';
  end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then
    execute 'create role service_role nologin noinherit bypassrls';
  end if;
  if not exists (select 1 from pg_roles where rolname = 'supabase_auth_admin') then
    execute 'create role supabase_auth_admin nologin noinherit';
  end if;
end $$;

create schema if not exists auth;

create table if not exists auth.users (
  id uuid primary key,
  email text,
  encrypted_password text,
  email_confirmed_at timestamptz,
  raw_user_meta_data jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists auth.identities (
  id uuid primary key,
  user_id uuid not null references auth.users (id),
  provider text not null,
  provider_id text,
  identity_data jsonb,
  created_at timestamptz not null default now()
);

create or replace function auth.jwt()
returns jsonb
language sql
stable
as $$
  select coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb, '{}'::jsonb);
$$;

create or replace function auth.uid()
returns uuid
language sql
stable
as $$
  select nullif(auth.jwt() ->> 'sub', '')::uuid;
$$;

create or replace function auth.role()
returns text
language sql
stable
as $$
  select coalesce(auth.jwt() ->> 'role', current_setting('role', true));
$$;

grant usage on schema auth to anon, authenticated, service_role, supabase_auth_admin;
grant usage on schema extensions to anon, authenticated, service_role, supabase_auth_admin;

create schema if not exists supabase_migrations;

create table if not exists supabase_migrations.schema_migrations (
  version text primary key,
  name text
);

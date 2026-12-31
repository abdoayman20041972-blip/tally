-- المرحلة 1 (إصلاح مراجعة): مصفوفة الدوال والسياسات — مش قايمة ثابتة.
--
-- permissions.sql بيفحص أسماء سياسات ودوال محددة؛ هنا بنفحص كل `public`:
-- مفيش دالة بينفذها anon، ومفيش سياسة تعبيرها `true` حرفيًا، وكل جدول RLS شغال.
begin;
set search_path = public, extensions;
select plan(4);

-- 1. أي دالة في public ينفذها anon؟ لازم صفر.
select is(
  (
    select coalesce(string_agg(p.proname, ', ' order by p.proname), '')
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and has_function_privilege('anon', p.oid, 'execute')
      -- `keepalive_ping` استثناء مقصود من المرحلة 0: anon بيناديها عشان
      -- التطبيق يعرف إن الشبكة شغالة، وهي بترجع وقت بس.
      and p.proname <> 'keepalive_ping'
  ),
  '',
  'مفيش دالة في public ينفذها anon'
);

-- 2. الهوك مش متاح لأي دور عميل.
select is(
  has_function_privilege('authenticated', 'public.custom_access_token_hook(jsonb)', 'execute'),
  false,
  'custom_access_token_hook مش متاح لـauthenticated'
);

-- 3. مفيش سياسة في public بتعبير `true` حرفي (using أو with check).
select is(
  (
    select coalesce(string_agg(c.relname || '.' || pol.polname, ', ' order by c.relname), '')
    from pg_policy pol
    join pg_class c on c.oid = pol.polrelid
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and (
        coalesce(pg_get_expr(pol.polqual, pol.polrelid), '') = 'true'
        or coalesce(pg_get_expr(pol.polwithcheck, pol.polrelid), '') = 'true'
      )
  ),
  '',
  'مفيش سياسة بتعبير true حرفي'
);

-- 4. كل جدول في public عليه RLS.
select is(
  (
    select coalesce(string_agg(c.relname, ', ' order by c.relname), '')
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relkind = 'r'
      and not c.relrowsecurity
  ),
  '',
  'كل جداول public عليها RLS'
);

select * from finish();
rollback;

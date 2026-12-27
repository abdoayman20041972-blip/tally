-- 7ب (خطة المرحلة ٧، بند ٦) — `client_errors`: العمود اللي بيقول «مقروء»،
-- ومسار الكتابة الوحيد، والحدود، والتنقية، والمسح الدوري.
--
-- اللي في 0001 كان: `insert` مباشر لـauthenticated بسياسة `client_errors_insert_own`،
-- ومفيش `read_at`، ومفيش حد على السيرفر، ومفيش تنقية محتوى. البند ٦ بيقفل الأربعة:
--
--   * `read_at` + سياسة قراءة للمالك + سياسة حذف للمالك.
--   * الإدراج كله بيمر على `submit_client_errors(p_batch jsonb)`: بتشتق `shop_id`
--     و`user_id` من `auth.uid()` وعضويته النشطة (مش من حمولة العميل)، وبتعمل
--     العدّ والإدراج في معاملة واحدة، وبترفض أي حقل زيادة على السيرفر.
--   * الحد: ٢٠ صف للدفعة و١٠٠ لكل `device_code` في اليوم (بتوقيت السيرفر).
--   * التنقية: الإيميلات وأرقام الهواتف وأي سلسلة ٦+ أرقام وأي توكن JWT.
--   * `created_at` سيرفر دايمًا؛ `at` من العميل للعرض بس.
--   * `purge_client_errors(keep_days)` بدور `cleanup_role` (execute على الدالة بس).
--
-- الانحراف عن الملزمة 7.2 (المالك بيستلم `client_errors` بالاستريم) مسجّل في
-- `DECISIONS.md` بسببه: الجدول صفوف مشروع كاملة مش محل، والقراءة استعلام مباشر.

alter table public.client_errors
  add column if not exists read_at timestamptz;

-- `created_at` بيتكتب بالسيرفر في الدالة؛ العمود نفسه عليه default من 0001،
-- والسطر ده بيثبّته لو الجدول اتعدّل يوم.
alter table public.client_errors
  alter column created_at set default now();

-- الاستعلامات: عدّ اليوم لكل جهاز، وترتيب شاشة المالك، ومسح الأقدم من ٣٠ يوم.
create index if not exists client_errors_device_day_idx
  on public.client_errors (device_code, created_at desc);
create index if not exists client_errors_shop_created_idx
  on public.client_errors (shop_id, created_at desc);

-- ---------- تنقية المحتوى ----------

create or replace function public.client_error_sanitize(p_text text, p_max int)
returns text
language plpgsql
immutable
set search_path = pg_catalog, pg_temp
as $$
declare
  v text := coalesce(p_text, '');
begin
  -- الترتيب مقصود: الإيميل قبل الهاتف (الإيميل فيه أرقام)، والتوكن قبل الأرقام.
  v := regexp_replace(v, 'eyJ[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{5,}', '[token]', 'g');
  -- نفس أنماط `src/infra/logger.ts` (مراجعة ميوز، مانع-3): المفاتيح اللي مش JWT،
  -- وBearer، وأي `key=value` لاسم حساس.
  v := regexp_replace(v, '\msb_(?:publishable|secret)_[A-Za-z0-9_-]{8,}', '[key]', 'g');
  v := regexp_replace(v, '\mBearer\s+[A-Za-z0-9._~+/-]{8,}=*', 'Bearer [redacted]', 'gi');
  v := regexp_replace(v,
    '\m(access_token|refresh_token|apikey|api_key|token|password|secret|pin|key)\s*[:=]\s*[^&\s,;"'']{3,}',
    '\1=[redacted]', 'gi');
  v := regexp_replace(v, '[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}', '[email]', 'g');
  -- الهاتف بيتكتب بنقط وشرطات كمان، والأرقام المشرقية (٠-٩ و۰-۹) كانت بتعدّي.
  v := regexp_replace(v, '\+?[0-9][0-9 .()_-]{6,}[0-9]', '[number]', 'g');
  v := regexp_replace(v, '[0-9]{6,}', '[number]', 'g');
  v := regexp_replace(v, '[\u0660-\u0669\u06F0-\u06F9]{6,}', '[number]', 'g');
  -- مسافات وأسطر مكررة: الصف بيتبعت في JSON، مش ملف لوج.
  v := regexp_replace(v, '\s+', ' ', 'g');
  return left(btrim(v), greatest(coalesce(p_max, 0), 0));
end $$;

revoke all on function public.client_error_sanitize(text, int) from public, anon, authenticated;

-- ---------- مسار الكتابة الوحيد ----------

create or replace function public.submit_client_errors(p_batch jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := auth.uid();
  v_shop uuid;
  v_row jsonb;
  v_device text;
  v_extra text;
  v_today int;
  v_user_today int;
  v_inserted int := 0;
  v_invalid int := 0;
  v_limited int := 0;
  v_allowed text[] := array['id', 'device_code', 'area', 'message', 'stack', 'at'];
begin
  if v_user is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;

  -- العضوية النشطة هي مصدر المحل والمستخدم: حمولة العميل ما بتحكمش فيهم.
  select m.shop_id into v_shop
    from public.shop_members m
   where m.user_id = v_user
     and m.active
     and m.removed_at is null;
  if v_shop is null then
    raise exception 'member_inactive' using errcode = '42501';
  end if;

  if p_batch is null or jsonb_typeof(p_batch) <> 'array' then
    raise exception 'invalid_batch' using errcode = '22023';
  end if;
  if jsonb_array_length(p_batch) > 20 then
    raise exception 'batch_too_large' using errcode = '22023';
  end if;

  -- قفل على المستخدم قبل أي عدّ: من غير كده دفعتين متوازيتين بيعدّوا الحد
  -- (العدّ والإدراج في معاملة واحدة، بس العدّ مش متسلسل).
  perform pg_advisory_xact_lock(hashtext(v_user::text));

  for v_row in select value from jsonb_array_elements(p_batch) loop
    -- savepoint لكل صف: صف وحش بيتحسب invalid والباقي بيدخل.
    begin
      if jsonb_typeof(v_row) <> 'object' then
        raise exception 'row_not_object';
      end if;

      select string_agg(k, ',' order by k) into v_extra
        from jsonb_object_keys(v_row) k
       where k <> all (v_allowed);
      if v_extra is not null then
        raise exception 'unknown_field:%', v_extra;
      end if;

      -- شكل الكود نفسه: `device_code` حمولة عميل، فبنرفض أي حاجة مش كود جهاز
      -- (كان إيميل أو توكن بيعدّي ويتخزن ويتعرض للمالك — مراجعة ميوز، مانع-3).
      v_device := nullif(btrim(coalesce(v_row ->> 'device_code', '')), '');
      if v_device is null or v_device !~ '^[A-Za-z0-9-]{2,16}$' then
        raise exception 'bad_device_code';
      end if;
      if nullif(btrim(coalesce(v_row ->> 'area', '')), '') is null then
        raise exception 'bad_area';
      end if;

      select count(*) into v_today
        from public.client_errors
       where device_code = v_device
         and created_at >= date_trunc('day', now());
      if v_today >= 100 then
        v_limited := v_limited + 1;
        continue;
      end if;

      -- الحد الأساسي على المستخدم مش على الجهاز (مانع-2): الكود من حمولة
      -- العميل، فتبديله كل صف كان بيلف الحد. الاتنين بيتقاسوا.
      select count(*) into v_user_today
        from public.client_errors
       where user_id = v_user
         and created_at >= date_trunc('day', now());
      if v_user_today >= 200 then
        v_limited := v_limited + 1;
        continue;
      end if;

      insert into public.client_errors
        (id, device_code, shop_id, user_id, area, message, stack, at, created_at)
      values (
        coalesce(nullif(v_row ->> 'id', '')::uuid, gen_random_uuid()),
        v_device,
        v_shop,
        v_user,
        public.client_error_sanitize(v_row ->> 'area', 100),
        public.client_error_sanitize(v_row ->> 'message', 500),
        public.client_error_sanitize(v_row ->> 'stack', 2000),
        coalesce(nullif(v_row ->> 'at', '')::timestamptz, now()),
        now()
      )
      on conflict (id) do nothing;

      if found then
        v_inserted := v_inserted + 1;
      else
        -- نفس المعرّف اترفع قبل كده (إعادة محاولة بعد قطع نت): مش خطأ.
        v_invalid := v_invalid + 1;
      end if;
    exception
      when others then
        v_invalid := v_invalid + 1;
    end;
  end loop;

  return jsonb_build_object(
    'status', case when v_limited > 0 then 'rate_limited' else 'ok' end,
    'inserted', v_inserted,
    'invalid', v_invalid,
    'limited', v_limited
  );
end $$;

-- ---------- «مسح المقروء» ----------

create or replace function public.mark_client_errors_read(p_ids uuid[])
returns int
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := auth.uid();
  v_shop uuid;
  v_n int;
begin
  if v_user is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;

  select m.shop_id into v_shop
    from public.shop_members m
   where m.user_id = v_user
     and m.role = 'owner'
     and m.active
     and m.removed_at is null;
  if v_shop is null then
    raise exception 'owner_only' using errcode = '42501';
  end if;

  update public.client_errors
     set read_at = now()
   where id = any (p_ids)
     and shop_id = v_shop
     and read_at is null;
  get diagnostics v_n = row_count;
  return v_n;
end $$;

-- ---------- المسح الدوري ----------

-- الدور اللي `cleanup.yml` في ريبو النسخ بيشغل بيه: execute على الدالة دي بس،
-- ومفيش أي صلاحية جدول (مش service role). الباسورد بيتحط بالسكربت، مش هنا.
do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'cleanup_role') then
    begin
      execute 'create role cleanup_role login inherit';
    exception
      when insufficient_privilege then
        -- قاعدة الاستعادة في drill بتتبني بدور مش سوبر يوزر (شكل Supabase
        -- الحقيقي). الدور في الحالة دي بيتعمل من الداشبورد، والترحيل بيكمّل.
        raise notice 'cleanup_role: create role needs CREATEROLE; create it from the dashboard';
    end;
  else
    begin
      execute 'alter role cleanup_role login inherit';
    exception
      when insufficient_privilege then
        raise notice 'cleanup_role exists but cannot be altered by this role; leaving it as is';
    end;
  end if;
end $$;

create or replace function public.purge_client_errors(p_keep_days int)
returns int
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_n int;
begin
  if p_keep_days is null or p_keep_days < 1 or p_keep_days > 3650 then
    raise exception 'invalid_keep_days' using errcode = '22023';
  end if;

  delete from public.client_errors
   where created_at < now() - make_interval(days => p_keep_days);
  get diagnostics v_n = row_count;
  return v_n;
end $$;

-- ---------- الصلاحيات ----------

revoke all on function public.submit_client_errors(jsonb) from public, anon;
revoke all on function public.mark_client_errors_read(uuid[]) from public, anon;
revoke all on function public.purge_client_errors(int) from public, anon, authenticated;

grant execute on function public.submit_client_errors(jsonb) to authenticated;
grant execute on function public.mark_client_errors_read(uuid[]) to authenticated;
-- المنح مشروط بوجود الدور: لو الترحيل اتنفذ بدور مش قادر ينشئه (شكل الاستعادة
-- على قاعدة مش سوبر يوزر)، الدور بيتعمل من الداشبورد والمنح بيحصل في السكربت.
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'cleanup_role') then
    execute 'grant execute on function public.purge_client_errors(int) to cleanup_role';
  end if;
end $$;

-- الإدراج المباشر اتسحب: كل صف بيدخل من الدالة (اللي بتشتق المحل والمستخدم).
drop policy if exists client_errors_insert_own on public.client_errors;
revoke insert on public.client_errors from authenticated, anon;

-- المالك بيقرا أخطاء محله ويحذفها (البند ٦). الكاشير ما بيشوفش أخطاء غيره —
-- ولا أخطاء نفسه، عشان الصفوف بتاعة كل الأعضاء في جدول واحد.
create policy client_errors_select_owner on public.client_errors
  for select to authenticated
  using (public.is_shop_owner(shop_id));

create policy client_errors_delete_owner on public.client_errors
  for delete to authenticated
  using (public.is_shop_owner(shop_id));

grant select, delete on public.client_errors to authenticated;

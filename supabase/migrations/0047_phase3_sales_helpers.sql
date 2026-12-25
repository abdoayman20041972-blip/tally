-- المرحلة ٣ (بند ٢ و٤): دوال البيع المشتركة — حساب السطر، بصمة الأسطر، لقطة
-- الفاتورة، وهوية الجهاز. كل شرط مكتوب مرة واحدة هنا، والتحقق والتنفيذ
-- والموافقة بينادوا نفس الدوال (قاعدة «مفيش نسختين من نفس القاعدة»).
--
-- حساب السطر (خطة 6.1، بند ٤):
--   كيلو: floor((grams * price + 50000) / 100000) * 100
--   قطعة/راس: floor((qty * price + 50) / 100) * 100
-- الاتنين بيرجّعوا قروش صحيحة، والتقريب على السطر نفسه مش على الفاتورة.

create or replace function public.sale_line_total(p_unit text, p_qty int, p_price int)
returns int
language sql
immutable
as $$
  select case
    when p_unit = 'kg' then (((p_qty::bigint * p_price) + 50000) / 100000)::int * 100
    else (((p_qty::bigint * p_price) + 50) / 100)::int * 100
  end;
$$;

revoke all on function public.sale_line_total(text, int, int) from public;
revoke all on function public.sale_line_total(text, int, int) from anon, authenticated;

-- بصمة الأسطر (بند ٢) — pgcrypto مركّب في schema `extensions` (زي seed.sql)،
-- فالدالة بتتنادى بالاسم الكامل؛ من غيره `db reset` بيفشل عند الترحيل ده.: SHA-256 على سطور مرتبة بـline_id تصاعديًا، كل سطر
-- `line_id|qty|price|removed` مفصولة بـ\n بدون مسافة أخيرة. السطور المشالة
-- بتدخل بـremoved=1 (مش بتتشال) — أي اختلاف بين الجهاز والسيرفر = lines_diverged.
create or replace function public.sale_lines_digest(p_sale uuid)
returns text
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select encode(
    extensions.digest(
      coalesce(
        string_agg(
          l.id::text || '|' || l.qty::text || '|' || l.price_snapshot::text || '|' ||
          case when l.removed_at is null then '0' else '1' end,
          E'\n' order by l.id
        ),
        ''
      ),
      'sha256'
    ),
    'hex'
  )
  from public.sale_lines l
  where l.sale_id = p_sale;
$$;

revoke all on function public.sale_lines_digest(uuid) from public;
revoke all on function public.sale_lines_digest(uuid) from anon, authenticated;

-- عدد السطور غير المشالة — بيتقارن بـlines_count في finalize_sale.
create or replace function public.sale_lines_live_count(p_sale uuid)
returns int
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select count(*)::int from public.sale_lines l
  where l.sale_id = p_sale and l.removed_at is null;
$$;

revoke all on function public.sale_lines_live_count(uuid) from public;
revoke all on function public.sale_lines_live_count(uuid) from anon, authenticated;

-- الإجمالي من المخزن بنفس حساب السطر (السيرفر بيعيد الحساب، مش بيثق في الجهاز).
create or replace function public.sale_stored_total(p_sale uuid)
returns int
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce(sum(public.sale_line_total(l.unit, l.qty, l.price_snapshot)), 0)::int
  from public.sale_lines l
  where l.sale_id = p_sale and l.removed_at is null;
$$;

revoke all on function public.sale_stored_total(uuid) from public;
revoke all on function public.sale_stored_total(uuid) from anon, authenticated;

-- لقطة الفاتورة: شكل `current` اللي بيرجع مع review، والمصالحة على الجهاز
-- بتطبقه على الأعمدة دي بس.
create or replace function public.sale_snapshot(p_sale uuid)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select jsonb_build_object(
    'id', s.id,
    'status', s.status,
    'rev', s.rev,
    'total', s.total,
    'paid_cash', s.paid_cash,
    'on_credit', s.on_credit,
    'customer_id', s.customer_id,
    'note', s.note,
    'business_date', s.business_date,
    'owner_device_code', s.owner_device_code,
    'taken_over_by', s.taken_over_by,
    'taken_over_at', s.taken_over_at,
    'finalized_at', s.finalized_at
  )
  from public.sales s where s.id = p_sale;
$$;

revoke all on function public.sale_snapshot(uuid) from public;
revoke all on function public.sale_snapshot(uuid) from anon, authenticated;

-- لقطة الأسطر المخزنة: بتترجع مع lines_diverged عشان الجهاز يعيد المزامنة بدل
-- ما يفضل يحاول. مش بتترجع في الحالة العادية.
create or replace function public.sale_lines_snapshot(p_sale uuid)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select jsonb_build_object(
    'lines', coalesce(jsonb_agg(jsonb_build_object(
      'line_id', l.id,
      'qty', l.qty,
      'price', l.price_snapshot,
      'removed', (l.removed_at is not null)
    ) order by l.id), '[]'::jsonb),
    'total', public.sale_stored_total(p_sale),
    'lines_count', public.sale_lines_live_count(p_sale)
  )
  from public.sale_lines l
  where l.sale_id = p_sale;
$$;

revoke all on function public.sale_lines_snapshot(uuid) from public;
revoke all on function public.sale_lines_snapshot(uuid) from anon, authenticated;

-- هوية الجهاز (بند ٧): device_code ادعاء بيتحول لصف `devices` في نفس المحل.
-- `POC-` أجهزة مرحلة ٠/١ — شاشة البيع بترفضها (device_not_sale). الدالة بترجع
-- الصف كامل عشان التنفيذ يسجل `devices.id` و`created_by`.
create or replace function public.sale_device(p_shop uuid, p_code text)
returns public.devices
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select d.* from public.devices d
  where d.shop_id = p_shop and d.code = p_code;
$$;

revoke all on function public.sale_device(uuid, text) from public;
revoke all on function public.sale_device(uuid, text) from anon, authenticated;

-- الملكية (قرار ٤): الملكية = `created_by` (المستخدم)، والجهاز مجرد مكان.
-- المالك بيعدّل أي فاتورة، والكاشير فواتيره هو بس.
--
-- الاستلام بينقل الملكية: فاتورة عليها `taken_over_by` مالكها المستلِم مش
-- المنشئ (مراجعة ميوز جولة ٨). نفس قاعدة `sale_precheck` في 0049.
create or replace function public.sale_is_owner(p_shop uuid, p_sale uuid, p_user uuid, p_role text)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.sales s
    where s.id = p_sale and s.shop_id = p_shop
      and (
        p_role = 'owner'
        or case
          when s.taken_over_by is not null then s.taken_over_by = p_user
          else s.created_by = p_user
        end
      )
  );
$$;

revoke all on function public.sale_is_owner(uuid, uuid, uuid, text) from public;
revoke all on function public.sale_is_owner(uuid, uuid, uuid, text) from anon, authenticated;

-- انحراف التاريخ (قرار ٢): قاعدة واحدة لكل العمليات المالية — الفرق بين
-- business_date وتاريخ performed_at في القاهرة ≤ يوم واحد.
create or replace function public.business_date_skew(p_business date, p_performed timestamptz)
returns int
language sql
stable
as $$
  select abs(
    (p_business - ((coalesce(p_performed, now()) at time zone 'Africa/Cairo')::date))
  )::int;
$$;

revoke all on function public.business_date_skew(date, timestamptz) from public;
revoke all on function public.business_date_skew(date, timestamptz) from anon, authenticated;

-- تاريخ آمن: التحويل المباشر `::date` بيرمي استثناء على تاريخ مستحيل زي
-- 2026-02-30 (الـregex بيعديه)، والاستثناء بيلغي المعاملة كلها بما فيها
-- applied_ops، فالجهاز يعيد الإرسال في حلقة. الدالة دي بترجع null بدل ما ترمي.
create or replace function public.safe_date(raw text)
returns date
language plpgsql
immutable
as $$
declare
  v_out date;
begin
  if raw is null then return null; end if;
  begin
    v_out := raw::date;
  exception when others then
    return null;
  end;
  return v_out;
end;
$$;

revoke all on function public.safe_date(text) from public;
revoke all on function public.safe_date(text) from anon, authenticated;

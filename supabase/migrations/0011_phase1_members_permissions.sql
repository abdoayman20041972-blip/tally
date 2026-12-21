-- المرحلة 1 (بند 1): قيود العضوية وحماية آخر مالك + الـ19 صلاحية الافتراضية.
--
-- اتأكدت من الكود الحالي قبل الكتابة: `role in ('owner','cashier')` موجود من 0001،
-- فمش بنكرره. اللي ناقص فعلًا: منع الاسم الفاضي، حارس آخر مالك، فهرس `user_id`
-- (الاستريم والـRLS بيسألوا عليه في كل استعلام)، والـseed بتاع الصلاحيات.

-- 1) الاسم ما يبقاش فاضي. NOT VALID عشان الصفوف الموجودة على الحي ما توقفش التطبيق،
--    والقيود على الصفوف الجديدة بتتطبق فورًا.
do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'shop_members_display_name_not_blank'
      and conrelid = 'public.shop_members'::regclass
  ) then
    alter table public.shop_members
      add constraint shop_members_display_name_not_blank
      check (btrim(display_name) <> '') not valid;
  end if;
end;
$$;

-- 2) فهرس البحث اللي الاستريم والـRLS بيعتمدوا عليه.
create index if not exists shop_members_user_active_idx
  on public.shop_members (user_id)
  where active;

-- 3) حارس آخر مالك: ممنوع إيقاف أو إزالة أو تنزيل دور آخر مالك نشط في المحل.
--    (UPDATE هو مسار الإيقاف والإزالة، والحارس بيغطي DELETE كمان عشان صف المالك ما يتمسحش من اللوحة.)
create or replace function public.shop_members_keep_last_owner()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  -- DELETE مالوش `new`، فبنفصل الحالتين بدل ما نعتمد على NULL في الشرط.
  if tg_op = 'DELETE' then
    if old.role = 'owner' and old.active and old.removed_at is null then
      if not exists (
        select 1 from public.shop_members m
        where m.shop_id = old.shop_id
          and m.id <> old.id
          and m.role = 'owner'
          and m.active
          and m.removed_at is null
      ) then
        raise exception 'آخر مالك في المحل ما ينفعش يتوقف أو يتشال'
          using errcode = 'check_violation';
      end if;
    end if;
    return old;
  end if;

  if old.role = 'owner' and old.active and old.removed_at is null
     and not (new.role = 'owner' and new.active and new.removed_at is null) then
    if not exists (
      select 1
      from public.shop_members m
      where m.shop_id = old.shop_id
        and m.id <> old.id
        and m.role = 'owner'
        and m.active
        and m.removed_at is null
    ) then
      raise exception 'آخر مالك في المحل ما ينفعش يتوقف أو يتشال'
        using errcode = 'check_violation';
    end if;
  end if;
  return new;
end;
$$;

revoke execute on function public.shop_members_keep_last_owner() from public;
revoke execute on function public.shop_members_keep_last_owner() from anon, authenticated;

drop trigger if exists shop_members_keep_last_owner on public.shop_members;
create trigger shop_members_keep_last_owner
  before update or delete on public.shop_members
  for each row execute function public.shop_members_keep_last_owner();

-- 4) الـ19 صلاحية (خطة 7.7) وقيمها الافتراضية — مصدر واحد للحقيقة.
create or replace function public.seed_cashier_permissions(p_shop_id uuid)
returns void
language sql
security definer
set search_path = public, pg_temp
as $$
  insert into public.cashier_permissions (id, shop_id, action, allowed)
  select gen_random_uuid(), p_shop_id, d.action, d.allowed
  from (values
    ('sale_open', true),
    ('collect_debt', true),
    ('edit_line_price', true),
    ('daily_prices', true),
    ('void_sale', true),
    ('fix_weight', true),
    ('fix_price', true),
    ('edit_saved_sale_items', true),
    ('change_customer_or_payment', true),
    ('void_collection', true),
    ('add_customer', true),
    ('set_credit_limit', false),
    ('full_edit_history', false),
    ('manage_products', false),
    ('manage_suppliers_purchases', false),
    ('manage_expenses', false),
    ('stock_count', false),
    ('full_daily_summary', false),
    ('monthly_report', false)
  ) as d(action, allowed)
  on conflict (shop_id, action) do nothing;
$$;

revoke execute on function public.seed_cashier_permissions(uuid) from public;
revoke execute on function public.seed_cashier_permissions(uuid) from anon, authenticated;

-- المحلات الموجودة بتاخد مفاتيحها مرة واحدة (idempotent).
select public.seed_cashier_permissions(s.id) from public.shops s;

-- أي محل جديد بياخدها تلقائيًا.
create or replace function public.shops_seed_permissions()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  perform public.seed_cashier_permissions(new.id);
  return new;
end;
$$;

revoke execute on function public.shops_seed_permissions() from public;
revoke execute on function public.shops_seed_permissions() from anon, authenticated;

drop trigger if exists shops_seed_permissions on public.shops;
create trigger shops_seed_permissions
  after insert on public.shops
  for each row execute function public.shops_seed_permissions();

-- 5) updated_at بيتحدّث لوحده على جدول الصلاحيات.
create or replace function public.touch_updated_at()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

revoke execute on function public.touch_updated_at() from public;
revoke execute on function public.touch_updated_at() from anon, authenticated;

drop trigger if exists cashier_permissions_touch_updated_at on public.cashier_permissions;
create trigger cashier_permissions_touch_updated_at
  before update on public.cashier_permissions
  for each row execute function public.touch_updated_at();

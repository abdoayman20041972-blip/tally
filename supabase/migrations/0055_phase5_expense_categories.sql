-- المرحلة 5 (بند 1 — ترحيل M1، الجزء الأول): فئات المصروفات.
--
-- الفئة كانت نص حر في `expenses.category` (0001). المرحلة 5 بتحوّلها لفئة
-- معرّفة للمحل، ومعاها **لقطة الاسم** على المصروف نفسه: تعديل اسم الفئة بعدين
-- ما بيغيّرش كشوف الشهور القديمة (بند 7).
--
-- القاعدة: `expenses.category` (text) فضل موجود ومطلوب — هو اللقطة اللي بيقراها
-- كشف الشهر والتقارير. `category_id` بيربط الفئة الحالية، و`category_name_snapshot`
-- هو الاسم وقت التسجيل. الصفوف القديمة بتاخد category_id = null.

create table if not exists public.expense_categories (
  id uuid primary key,
  shop_id uuid not null references public.shops(id),
  name text not null,
  active boolean not null default true,
  -- عدّاد التعديلات: حمولة تعديل/إيقاف الفئة بتحمل base_rev، ولازم عمود يقارن عليه.
  rev integer not null default 0,
  created_at timestamptz not null default now(),
  created_by uuid,
  unique (shop_id, name)
);

create index if not exists expense_categories_shop_idx
  on public.expense_categories (shop_id);

-- بذر فئات الملزمة (6.6) لكل محل. الأسماء من الملزمة بالحرف، والـid وshop_id
-- بيتولدوا في الإدخال — مش من عمود default، عشان 0001 بيعرّف الـid من غير default.
create or replace function public.seed_expense_categories(p_shop_id uuid)
returns void
language sql
security definer
set search_path = public, pg_temp
as $$
  insert into public.expense_categories (id, shop_id, name, active)
  select gen_random_uuid(), p_shop_id, c.name, true
  from (values ('إيجار'), ('كهرباء'), ('مية'), ('يوميات'), ('أخرى')) as c(name)
  on conflict (shop_id, name) do nothing;
$$;

revoke all on function public.seed_expense_categories(uuid) from public;
revoke all on function public.seed_expense_categories(uuid) from anon, authenticated;

-- المحلات الموجودة بتاخد فئاتها مرة واحدة (idempotent)، وأي محل جديد بياخدها
-- بنفس نمط `shops_seed_permissions` في 0011.
select public.seed_expense_categories(s.id) from public.shops s;

create or replace function public.shops_seed_expense_categories()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  perform public.seed_expense_categories(new.id);
  return new;
end;
$$;

revoke all on function public.shops_seed_expense_categories() from public;
revoke all on function public.shops_seed_expense_categories() from anon, authenticated;

drop trigger if exists shops_seed_expense_categories on public.shops;
create trigger shops_seed_expense_categories
  after insert on public.shops
  for each row execute function public.shops_seed_expense_categories();

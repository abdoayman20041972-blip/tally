-- المرحلة 5 (بند 1 — ترحيل M1، الجزء الثاني): أعمدة الإلغاء والهالك والـrev.
--
-- الإلغاء في المرحلة 5 مش حذف: الصف بيفضل، و`status` بيتحول `void`، ومعاه
-- وقت الإلغاء ومين عمله والسبب. السبب إلزامي في العقد (بند 2)، والعمود هنا
-- بيحفظه عشان كشف الحساب يشرح نفسه من غير ما يقرا `op_log`.

-- كل عمود في جملة لوحده: حارس schema-parity بيقرا `alter table ... add column`
-- واحدة واحدة، والجملة المجمّعة كانت بتخلي الأعمدة اللي بعد الأول تتوه.
alter table public.purchases add column if not exists voided_at timestamptz;
alter table public.purchases add column if not exists voided_by uuid;
alter table public.purchases add column if not exists void_reason text;

alter table public.expenses add column if not exists voided_at timestamptz;
alter table public.expenses add column if not exists voided_by uuid;
alter table public.expenses add column if not exists void_reason text;
alter table public.expenses add column if not exists category_id uuid
  references public.expense_categories(id);
alter table public.expenses add column if not exists category_name_snapshot text;

-- الهالك: نوع الصف (هالك أصلي / تصحيح) ومرجع الأصل.
-- **مفيش `unit_cost`** — الهالك مش أثر مالي في المرحلة 5 (بند 1)، وقيمته
-- الاسترشادية للعرض بتتحسب من `products.price` وقت العرض.
alter table public.waste_logs add column if not exists kind text not null default 'waste'
  check (kind in ('waste', 'correction'));
alter table public.waste_logs add column if not exists correction_of uuid
  references public.waste_logs(id);
alter table public.waste_logs add column if not exists rev integer not null default 0;

-- عدّاد تعديلات المورد: `update_supplier` و`set_supplier_active` بيحملوا base_rev.
alter table public.suppliers add column if not exists rev integer not null default 0;

-- فهرس بحث للتصحيحات (مش فريد: أكتر من تصحيح مسموح طالما المجموع في الحدود).
create index if not exists waste_logs_correction_idx
  on public.waste_logs (shop_id, correction_of)
  where correction_of is not null;

create index if not exists waste_logs_shop_date_idx
  on public.waste_logs (shop_id, business_date);

create index if not exists expenses_shop_date_idx
  on public.expenses (shop_id, business_date);

create index if not exists purchases_shop_supplier_idx
  on public.purchases (shop_id, supplier_id);

-- الفئة الموقوفة ما بتقبلش مصروف جديد، لكن المصروف القديم بيفضل شايل لقطتها.
create index if not exists expenses_category_idx
  on public.expenses (shop_id, category_id);

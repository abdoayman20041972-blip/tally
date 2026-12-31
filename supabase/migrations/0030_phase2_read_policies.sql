-- المرحلة ٢ (بند ٣ — القراءة والمزامنة): سياسات قراءة الأصناف والعملاء والدفتر،
-- وسجل المراجعات للمالك بس.
--
-- قبل الملف ده: RLS مفعّل ومفروض على الجداول الأربعة من 0001، ومفيش grant ولا
-- policy عليها، فالكلاينت بيقرا صفر صفوف (وده اللي الخطة سمّته «مفيش سياسة قراءة
-- واحدة على products وcustomers»).
--
-- القاعدة زي 0013: قراءة بس. الكتابة كلها من `apply_operation` في 0031، فمفيش
-- insert/update/delete لأي دور عميل على الجداول دي — deny by default.
--
-- `entity_revisions` (قرار الخطة ٥): بتتكتب من السيرفر بس، وبتتزامن للمالك بس.
-- جهاز الكاشير ما ينزّلهاش أبداً: السياسة هنا بتمنع القراءة عبر PostgREST،
-- واستريم PowerSync في `powersync/sync-streams.yaml` بيمنع النسخ (النسخ المباشر
-- مش بيطبق RLS).

-- 1) الصلاحية نفسها. من غيرها أي SELECT بيقع بـpermission denied حتى مع وجود policy.
grant select on public.products, public.customers, public.customer_ledger to authenticated;
grant select on public.entity_revisions to authenticated;

-- 2) الأصناف والعملاء والدفتر: عضو نشط غير مشال في المحل.
--    `is_active_member` (0015) بتشترط active وremoved_at is null، فالعضو الموقوف
--    والمشال ما بيشوفوش صفوف المحل حتى لو الصف لسه active.
drop policy if exists products_select on public.products;
create policy products_select on public.products
  for select to authenticated
  using (public.is_active_member(shop_id));

drop policy if exists customers_select on public.customers;
create policy customers_select on public.customers
  for select to authenticated
  using (public.is_active_member(shop_id));

drop policy if exists customer_ledger_select on public.customer_ledger;
create policy customer_ledger_select on public.customer_ledger
  for select to authenticated
  using (public.is_active_member(shop_id));

-- 3) سجل المراجعات: المالك بس. `is_shop_owner` (0012) بتشترط role = 'owner'
--    وactive وremoved_at is null، فمش محتاجين شرط عضوية تاني جانبها.
drop policy if exists entity_revisions_select on public.entity_revisions;
create policy entity_revisions_select on public.entity_revisions
  for select to authenticated
  using (public.is_shop_owner(shop_id));

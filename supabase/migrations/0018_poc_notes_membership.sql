-- المرحلة 1 (بند 8 — مراجعة ميوز جولة 8، 3.1): سياسات poc_notes كانت بتكتفي
-- بالـclaim `app_metadata.shop_id`. الهوك (0016) بقى بيحسب الـclaim من العضوية،
-- بس العضو الموقوف بياخد shop_id برضه، والتوكن القديم بتاع المشال بيفضل شغال
-- لحد ما ينتهي. فالموقوف/المشال كان لسه يقدر يقرا ويكتب poc_notes عبر PostgREST.
--
-- الإصلاح: العضوية النشطة بتتأكد من الجدول نفسه في كل سياسة، زي باقي جداول
-- المرحلة (0013). كده حتى توكن قديم فيه shop_id صحيح ما بيفتحش حاجة لحساب
-- وقف أو اتشال.
--
-- ملاحظة: shop_id في poc_notes نص، والعضوية uuid، فالمقارنة بـ::text بدل
-- CAST للـuuid (الـclaim ممكن يكون أي نص).

drop policy if exists poc_notes_read on public.poc_notes;
create policy poc_notes_read on public.poc_notes for select to authenticated
using (
  shop_id = (auth.jwt() -> 'app_metadata' ->> 'shop_id')
  and exists (
    select 1 from public.shop_members m
    where m.user_id = auth.uid()
      and m.active
      and m.removed_at is null
      and m.shop_id::text = (auth.jwt() -> 'app_metadata' ->> 'shop_id')
  )
);

drop policy if exists poc_notes_write on public.poc_notes;
create policy poc_notes_write on public.poc_notes for insert to authenticated
with check (
  shop_id = (auth.jwt() -> 'app_metadata' ->> 'shop_id')
  and exists (
    select 1 from public.shop_members m
    where m.user_id = auth.uid()
      and m.active
      and m.removed_at is null
      and m.shop_id::text = (auth.jwt() -> 'app_metadata' ->> 'shop_id')
  )
);

drop policy if exists poc_notes_update on public.poc_notes;
create policy poc_notes_update on public.poc_notes for update to authenticated
using (
  shop_id = (auth.jwt() -> 'app_metadata' ->> 'shop_id')
  and exists (
    select 1 from public.shop_members m
    where m.user_id = auth.uid()
      and m.active
      and m.removed_at is null
      and m.shop_id::text = (auth.jwt() -> 'app_metadata' ->> 'shop_id')
  )
)
with check (
  shop_id = (auth.jwt() -> 'app_metadata' ->> 'shop_id')
  and exists (
    select 1 from public.shop_members m
    where m.user_id = auth.uid()
      and m.active
      and m.removed_at is null
      and m.shop_id::text = (auth.jwt() -> 'app_metadata' ->> 'shop_id')
  )
);

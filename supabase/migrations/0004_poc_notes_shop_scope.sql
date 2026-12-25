-- إصلاح بند حرج (الفحص المجمع — الجولة 0): poc_notes كانت مفتوحة لأي حساب مسجّل
-- (using (true) / with check (true)) فكان أي حساب يقرأ ويكتب صفوف كل المحلات.
-- القرار (ج): نضيّق RLS على shop_id من الـJWT، وفلتر الـstream يتأجل في DEBT.md.
-- 0002 اتصلح للمشاريع الجديدة، والملف ده بيوصّل المشروع اللي اتعمل قبل كده.

drop policy if exists poc_notes_read on public.poc_notes;
create policy poc_notes_read on public.poc_notes for select to authenticated
using (shop_id = (auth.jwt() -> 'app_metadata' ->> 'shop_id'));

drop policy if exists poc_notes_write on public.poc_notes;
create policy poc_notes_write on public.poc_notes for insert to authenticated
with check (shop_id = (auth.jwt() -> 'app_metadata' ->> 'shop_id'));

drop policy if exists poc_notes_update on public.poc_notes;
create policy poc_notes_update on public.poc_notes for update to authenticated
using (shop_id = (auth.jwt() -> 'app_metadata' ->> 'shop_id'))
with check (shop_id = (auth.jwt() -> 'app_metadata' ->> 'shop_id'));

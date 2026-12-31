-- المرحلة 1 (بند 20 — قرار عبده، 23 ديسمبر): النص اللي بيتكتب والحساب موقوف أو
-- مشال ما يضيعش، ويتعلّم بعلامة إنه اتكتب والحساب مش نشط.
--
-- الوضع قبل الملف ده: سياسة `poc_notes_write` (0018) كانت بتشترط عضوية نشطة،
-- فالعضو الموقوف/المشال بياخد 42501 على الإدخال. على المسار الحقيقي
-- (`rpc apply_operation`) العملية بتروح `review_queue` بسبب `member_inactive`
-- (0023)، لكن poc_notes في المرحلة 0 مالهاش مراجعة — فالرفض كان معناه صف في
-- «فشل رفعه» محلي، والخروج من الحساب الموقوف بيمسح بيانات الجهاز. ضياع صامت.
--
-- القرار (بكلامه: «نسيبه موجودة لكن نحط نقطة حمراء جنب التوقيت من ناحية الكلام،
-- لكن يجب أن يكون الأمر دقيق تمام»):
--   1) الإدخال بيتقبل لكل عضو ليه صف في المحل — نشط، موقوف، أو مشال.
--   2) العلامة بتتحسب على السيرفر وقت الإدخال في BEFORE INSERT، بنفس شرط
--      العضوية النشطة اللي في السياسات — مش في الكلاينت.
--   3) الكلاينت ما يقدرش يكتب العمود ولا يزوّره: الصلاحية على مستوى الجدول
--      بتشمل أي عمود جديد، فبنسحبها ونمنح الأعمدة الخمسة بالاسم، والـtrigger
--      بيفرض القيمة فوق أي حاجة.
--
-- اللي مالهوش صف عضوية في المحل لسه مرفوض (نفس شرط 0018)، والقراءة ما اتغيّرتش.

alter table public.poc_notes
  add column if not exists written_while_inactive boolean not null default false;

comment on column public.poc_notes.written_while_inactive is
  'BEFORE INSERT (0026): العضو اللي كتب ما كانش عضويته نشطة وقت الكتابة. الكلاينت ما بيكتبهاش.';

create or replace function public.poc_notes_mark_inactive()
returns trigger
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
begin
  -- نفس شرط السياسة بالحرف (0018): عضوية نشطة، غير مشالة، في نفس المحل.
  -- auth.uid() فاضي (service_role أو صيانة) = مفيش عضو، فمفيش علامة.
  new.written_while_inactive :=
    auth.uid() is not null
    and not exists (
      select 1
      from public.shop_members m
      where m.user_id = auth.uid()
        and m.active
        and m.removed_at is null
        and m.shop_id::text = new.shop_id
    );
  return new;
end;
$$;

drop trigger if exists poc_notes_mark_inactive on public.poc_notes;
create trigger poc_notes_mark_inactive
  before insert on public.poc_notes
  for each row
  execute function public.poc_notes_mark_inactive();

-- العمود مش قابل للكتابة من الكلاينت: بنسحب صلاحية الجدول (اللي كانت بتغطي أي
-- عمود جديد) ونمنح الأعمدة الخمسة اللي الكلاينت بيكتبها بالاسم. Upsert في
-- PostgREST بيمر على INSERT وUPDATE، فالاتنين لازم يتحددوا بالأعمدة.
revoke insert, update on public.poc_notes from authenticated;
grant insert (id, shop_id, body, created_by, created_at) on public.poc_notes to authenticated;
grant update (id, shop_id, body, created_by, created_at) on public.poc_notes to authenticated;

-- الكتابة: صف العضوية موجود في المحل، نشط أو موقوف أو مشال. صف مش موجود = مرفوض.
drop policy if exists poc_notes_write on public.poc_notes;
create policy poc_notes_write on public.poc_notes for insert to authenticated
with check (
  shop_id = (auth.jwt() -> 'app_metadata' ->> 'shop_id')
  and exists (
    select 1 from public.shop_members m
    where m.user_id = auth.uid()
      and m.shop_id::text = (auth.jwt() -> 'app_metadata' ->> 'shop_id')
  )
);

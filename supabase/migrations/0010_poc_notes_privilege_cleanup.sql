-- ثغرة صلاحيات على المشروع الحي (اتكشفت بتشغيل pgTAP بعد النشر): جدول `poc_notes`
-- كان معاه لأدوار `anon` و`authenticated` صلاحيات زيادة من الـdefault ACL بتاعة
-- Supabase (كل جدول جديد في public بياخد arwdDxtm): TRUNCATE وREFERENCES وTRIGGER.
-- TRUNCATE **ما بيمشيش على RLS**، فأي حساب مسجّل كان يقدر يفضّي الجدول كله.
-- 0002 اتصلح للمشاريع الجديدة (revoke قبل الـgrant)، والملف ده بيوصّل المشروع
-- اللي اتعمل قبل كده لنفس الشكل.

revoke truncate, references, trigger on public.poc_notes from anon;
revoke truncate, references, trigger on public.poc_notes from authenticated;

-- نفس الانحراف: الجدول على الحي كان `enable row level security` من غير `force`،
-- فالمالك (postgres/supabase_admin) بيتخطى RLS. باقي الـ25 جدول كلهم forced،
-- والاختبار 2 في pgTAP بيفشل من غيرها.
alter table public.poc_notes force row level security;

-- محلي بس: `supabase db reset` هو اللي بيشغّل الملف ده، والـseed عمره ما بيتطبق
-- على مشروع حي (supabase db push بيبعت الـmigrations بس).
--
-- pgTAP موجود جوه صورة Postgres بتاعة Supabase، بس لازم يتفعّل قبل ما
-- `supabase test db` تشتغل. بنثبّته في extensions مش في public عن قصد: الإضافة
-- بتحط معاها view‑ين (pg_all_foreign_keys وtap_funky)، والـdefault ACL بتاعة
-- Supabase بتدي anon وauthenticated صلاحيات على أي حاجة جديدة في public،
-- والاختبارات بتقيس مصفوفة public كلها. ملفات الاختبار بتضيف extensions للـ
-- search_path عشان plan()/ok()/is() تتنادى بالاسم.
create extension if not exists pgtap with schema extensions;

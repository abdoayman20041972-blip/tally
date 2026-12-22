# اختبارات الصلاحيات

`permissions.sql` بيفحص القاعدة نفسها، مش التطبيق:

- RLS مفعّل ومفروض على كل جدول.
- `anon` مالوش أي صلاحية جدول، ومرفوض فعلاً عند الاستعلام (42501).
- `authenticated` عنده عشر صلاحيات بالظبط: `poc_notes` (select/insert/update)، `client_errors` (insert)،
  و`select` على `shop_members` و`devices` و`settings` و`cashier_permissions` و`op_log` و`review_queue`.
  الاختبار بيقيس المصفوفة جدول جدول، مش عددها.
- مفيش `DELETE` لأي دور عميل.
- `keepalive_ping()` متاحة للـanon وبتلمس صف واحد.
- عشر سياسات بالظبط، كل واحدة باسمها ونوع أمرها ودورها (يعني الباقي deny by default).
- `anon` مالوش execute على `apply_operation` ولا `decide_review` ولا دوال الهوك/التريجر.
- قراءة 0013: الكاشير بيشوف صف عضويته هو بس، وعضو محل تاني/موقوف/مشال ما بيشوفش بيانات المحل.

بيتشافوا بـ`supabase test db` (pgTAP)، ومربوطين في CI على كل push لفرع `phase1/*` وعلى كل PR. الاختبار ده بيقيس اللي في الـmigrations، و`README` بتاع `supabase/` فيه نتيجة التحقق الحيّ على المشروع.

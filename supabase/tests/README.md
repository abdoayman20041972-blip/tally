# اختبارات الصلاحيات

`permissions.sql` بيفحص القاعدة نفسها، مش التطبيق:

- RLS مفعّل ومفروض على كل جدول.
- `anon` مالوش أي صلاحية جدول، ومرفوض فعلاً عند الاستعلام (42501).
- `authenticated` عنده أربع صلاحيات بس: `poc_notes` (select/insert/update) و`client_errors` (insert).
- مفيش `DELETE` لأي دور عميل.
- `keepalive_ping()` متاحة للـanon وبتلمس صف واحد.
- عدد السياسات أربعة بالظبط (يعني الباقي deny by default).

بيتشافوا بـ`supabase test db` (pgTAP). الاختبار ده بيقيس اللي في الـmigrations، و`README` بتاع `supabase/` فيه نتيجة التحقق الحيّ على المشروع.

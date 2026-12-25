-- المرحلة 1 (بند 6 — إصلاح شاشة الكاشيرين): الصلاحيات اللي دالة manage-accounts محتاجاها.
--
-- الدالة بتقرا وتكتب `shop_members` بعميل المفتاح الإداري (service_role)، و
-- service_role بيتخطى RLS بس (rolbypassrls) — مش بيتخطى الصلاحيات. الـdefault
-- privileges في المشروع بتدي API roles (TRUNCATE, REFERENCES, TRIGGER, MAINTAIN)
-- بس، ومفيش أي migration كان بيمنح service_role حاجة، فالدالة كانت بتاخد
-- 42501 permission denied من أول استعلام (قراءة صف المتصل)، ترد 500
-- server_error، والكلاينت يحوّل الـ500 لـ«مفيش نت أو السيرفر مش رادّ».
-- من غير الـgrant ده كل إجراءات الشاشة السبعة واقعة، مش `list` بس.
--
-- الحد الأدنى اللي الدالة بتستخدمه فعلاً:
--   select — صف المتصل، صف الهدف، قايمة الكاشيرين، ومسار الاسترجاع (recover.ts)؛
--   insert — إنشاء عضوية كاشير، وتبنّي حساب Auth يتيم؛
--   update — reset_pin، disable، enable، remove، وإحياء صف مشال.
-- مفيش delete: الإزالة update (active=false + removed_at) مش حذف صف (0015).

grant select, insert, update on public.shop_members to service_role;

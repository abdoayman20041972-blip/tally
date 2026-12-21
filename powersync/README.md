# PowerSync — Sync Streams

`sync-streams.yaml` بيطابق **النسخة المنشورة فعلاً** على `6b2941174a1ea46d8adc8cb7`: نسخة 5 (a139) بفلتر `shop_id` من `shop_members` عبر `auth.user_id()`، `edition: 3`، stream واحد `poc` على `poc_notes`.

> **ملاحظة:** النسخة 4 (b8eb) كانت بدون فلتر، وهي هدف الرجوع لو الفلتر عمل مشكلة. أي تعديل هنا لازم يتنشر من اللوحة، وإلا الريبو هيبقى كذّاب.

## ليه stream واحد بس

تصميم 7.2 (streams حسب دور الحساب وصلاحيات الكاشير) مش مدعوم في لغة Sync Streams الحالية: مفيش `LIKE`، ولا `EXISTS`، ولا subqueries. الملف الكامل رجع 9 أخطاء Validate. التفاصيل في تقرير المرحلة 0 §5.2.

البديل المخطط للمرحلة 1: الصلاحيات تتحول لـclaims في المستوى الأول عن طريق Supabase Custom Access Token Hook، وبعدها الفلترة تبقى مقارنة بسيطة على claim، والجداول اللي محتاجة شرط صلاحية تتفصل في streams مستقلة.

## النشر

الصفحة: لوحة PowerSync → النسخة → Sync Streams → Edit → الصق الملف → Validate → Deploy. الـstream الحالي `auto_subscribe: true`، فأي عميل داخل بيستقبل الجدول.

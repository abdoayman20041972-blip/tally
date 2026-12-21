# PowerSync — Sync Streams

`sync-streams.yaml` هو الملف المنشور فعلياً على النسخة `6b2941174a1ea46d8adc8cb7` (v4، 439 بايت، `edition: 3`، stream واحد `poc` على `poc_notes` بدون فلتر).

## ليه stream واحد بس

تصميم 7.2 (streams حسب دور الحساب وصلاحيات الكاشير) مش مدعوم في لغة Sync Streams الحالية: مفيش `LIKE`، ولا `EXISTS`، ولا subqueries. الملف الكامل رجع 9 أخطاء Validate. التفاصيل في تقرير المرحلة 0 §5.2.

البديل المخطط للمرحلة 1: الصلاحيات تتحول لـclaims في المستوى الأول عن طريق Supabase Custom Access Token Hook، وبعدها الفلترة تبقى مقارنة بسيطة على claim، والجداول اللي محتاجة شرط صلاحية تتفصل في streams مستقلة.

## النشر

الصفحة: لوحة PowerSync → النسخة → Sync Streams → Edit → الصق الملف → Validate → Deploy. الـstream الحالي `auto_subscribe: true`، فأي عميل داخل بيستقبل الجدول.

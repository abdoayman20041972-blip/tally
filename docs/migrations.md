# حجز أرقام الترحيلات

الكتل التالية مخصصة بواسطة المنسّق (orchestrator) للفروع المتوازية:

| الفرع                     | كتلة أرقام الترحيلات |
| ------------------------- | -------------------- |
| `fix/cashier-permissions` | `0034` إلى `0039`    |
| `feat/automated-backup`   | `0040` إلى `0044`    |
| `feat/phase3-selling`     | `0045` إلى `0054`    |
| `feat/phase5-purchases`   | `0055` إلى `0064`    |
| `feat/phase4-edits`       | `0067` إلى `0069`    |
| `feat/phase6-reports`     | `0070`               |
| `feat/phase3-selling` (إضافي) | `0071` إلى `0075` |

يجب أن يظل كل فرع داخل الكتلة المخصصة له. إذا احتاج فرع إلى أرقام إضافية، يستخدم الرقم الحر التالي بعد `0064` ويذكر ذلك في طلب الدمج (PR).

## الترحيلات المضافة خارج الكتل

| الترحيل | الفرع | الغرض |
| ------- | ----- | ----- |
| `0065_phase3_device_member` | `feat/phase3-selling` | عمود ربط الجهاز بالعضو |
| `0066_phase3_device_member_trigger` | `feat/phase3-selling` | تريجر الربط |
| `0067_phase3_review_decisions_sync` | `feat/phase3-selling` | `review_decisions` في publication المزامنة |
| `0071_phase3_review_highs_precheck` | `feat/phase3-selling` | سقف التصحيح بنص الخطة، وسبب الموافقة بدل «موافق على الكل» |
| `0072_phase3_review_highs_apply` | `feat/phase3-selling` | سقف وقفل العضو الموقوف، وقفل تصحيح الرصيد |
| `0073_phase3_review_highs_execute` | `feat/phase3-selling` | تعديل السطر ما يرجّعش المشال، و`price_overridden` |

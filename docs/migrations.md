# حجز أرقام الترحيلات

الكتل التالية مخصصة بواسطة المنسّق (orchestrator) للفروع المتوازية:

| الفرع                     | كتلة أرقام الترحيلات         |
| ------------------------- | ---------------------------- |
| `fix/cashier-permissions` | `0034` إلى `0039`            |
| `feat/phase5-purchases`   | `0055` إلى `0064`            |
| `feat/phase3-selling`     | `0065`–`0067` و`0071`–`0075` |
| `feat/phase6-reports`     | `0070`                       |
| `feat/phase4-edits`       | `0076` إلى `0079`            |
| `phase7a/backup`          | `0080` إلى `0089`            |
| `phase7b/polish`          | `0090` وأعلى                 |

يجب أن يظل كل فرع داخل الكتلة المخصصة له. أي فرع محتاج أرقام إضافية بيطلبها من المنسّق ويكتب الحجز هنا قبل أول ملف ترحيل — مفيش فرع بياخد رقم من كتلة فرع تاني.

## ترحيلات الدمج (خارج كتل الفروع)

- `0083_merge_apply_operation`: إعادة بوابة `apply_operation` بعد ما المراحل ٣ و٤ و٦ كل واحدة عملت نسخة منها.
- `0084_merge_execute_operation`: إعادة بوابة `execute_operation` بنفس السبب.

الرقمين `0083` و`0084` اتاخدوا من كتلة `phase7a/backup` (`0080`–`0089`) بعد ما ٧أ اتدمجت خلاص ووقفت على `0082`، وسايبين `0085`–`0089` للاحتياط. أي فرع جاي (٧ب) بيبدأ من `0090` زي ما هو مكتوب.

`feat/automated-backup` (كان `0040`–`0044`) اتشال من الجدول: ٧أ اتعملت من جديد على `phase7a/backup` من `main`، والفرع القديم مش هيتدمج. الأرقام `0040`–`0044` سايبة مش محجوزة ومش مستخدمة في أي فرع مدموج.

## الترحيلات المضافة في `feat/phase3-selling`

- `0065_phase3_device_member`: عمود ربط الجهاز بالعضو.
- `0066_phase3_device_member_trigger`: تريجر الربط.
- `0067_phase3_review_decisions_sync`: `review_decisions` في publication المزامنة.
- `0071_phase3_review_highs_precheck`: سقف التصحيح بنص الخطة، وسبب الموافقة بدل «موافق على الكل»، و`line_not_found` لتعديل سطر مش موجود.
- `0072_phase3_review_highs_apply`: سقف وقفل العضو الموقوف، وقفل تصحيح الرصيد لكل (محل، عميل).
- `0073_phase3_review_highs_execute`: تعديل السطر ما يرجّعش المشال، و`price_overridden` بيتحدّث.
- `0074_phase3_customer_client_id`: `create_customer` بيدرج العميل بمعرّف العملية بدل `gen_random_uuid()`، فالجهاز بيكتب الصف المتفائل بنفس المعرّف ويقدر يربط عميل جديد بفاتورة آجلة أوفلاين.
- `0075_phase3_rebind_device`: نوع `rebind_device` للمالك (عضو نشط في نفس المحل، وسطر في `op_log`)، وموزّع `validate_operation`/`execute_operation` بيفوّض للأصل في كل نوع تاني.

## الترحيلات المضافة في `phase7b/polish`

- `0090_phase7b_client_errors`: `read_at`، وسياسة قراءة وحذف للمالك، وسحب الإدراج
  المباشر، و`submit_client_errors` (اشتقاق المحل والمستخدم من الجلسة، تنقية،
  حد ٢٠ للدفعة و١٠٠ للجهاز في اليوم، savepoint لكل صف)، و`mark_client_errors_read`،
  و`purge_client_errors` بدور `cleanup_role`.

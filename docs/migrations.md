# حجز أرقام الترحيلات

الكتل التالية مخصصة بواسطة المنسّق (orchestrator) للفروع المتوازية:

| الفرع                     | كتلة أرقام الترحيلات |
| ------------------------- | -------------------- |
| `fix/cashier-permissions` | `0034` إلى `0039`    |
| `feat/automated-backup`   | `0040` إلى `0044`    |
| `feat/phase3-selling`     | `0045` إلى `0054`    |
| `feat/phase5-purchases`   | `0055` إلى `0064`    |

يجب أن يظل كل فرع داخل الكتلة المخصصة له. إذا احتاج فرع إلى أرقام إضافية، يستخدم الرقم الحر التالي بعد `0064` ويذكر ذلك في طلب الدمج (PR).

## الترحيلات المضافة خارج الكتل

- `feat/phase4-edits`: `0067` إلى `0069`.
- `feat/phase6-reports`: `0070`.
- `feat/phase3-selling` (كتلة إضافية بعد 0070): `0071` إلى `0075`.

## الترحيلات المضافة في `feat/phase3-selling`

- `0065_phase3_device_member`: عمود ربط الجهاز بالعضو.
- `0066_phase3_device_member_trigger`: تريجر الربط.
- `0067_phase3_review_decisions_sync`: `review_decisions` في publication المزامنة.
- `0071_phase3_review_highs_precheck`: سقف التصحيح بنص الخطة، وسبب الموافقة بدل «موافق على الكل»، و`line_not_found` لتعديل سطر مش موجود.
- `0072_phase3_review_highs_apply`: سقف وقفل العضو الموقوف، وقفل تصحيح الرصيد لكل (محل، عميل).
- `0073_phase3_review_highs_execute`: تعديل السطر ما يرجّعش المشال، و`price_overridden` بيتحدّث.
- `0074_phase3_customer_client_id`: `create_customer` بيدرج العميل بمعرّف العملية بدل `gen_random_uuid()`، فالجهاز بيكتب الصف المتفائل بنفس المعرّف ويقدر يربط عميل جديد بفاتورة آجلة أوفلاين.
- `0075_phase3_rebind_device`: نوع `rebind_device` للمالك (عضو نشط في نفس المحل، وسطر في `op_log`)، وموزّع `validate_operation`/`execute_operation` بيفوّض للأصل في كل نوع تاني.

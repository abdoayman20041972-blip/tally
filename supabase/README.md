# قاعدة البيانات — Supabase

## الملفات

| الملف                                      | إيه اللي فيه                                                                                                                                                                                             |
| ------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `migrations/0001_schema.sql`               | الـ25 جدول بتاعة الخطة (5.2) + الفهارس (5.3) + صف ودالة `keepalive_ping()` (7.6) + تفعيل RLS وforce على كل جدول + سحب كل الصلاحيات من `anon` و`authenticated` + استثناء `client_errors`                  |
| `migrations/0002_poc_notes.sql`            | جدول التجربة `poc_notes` + سياساته الثلاثة + منح `authenticated` + إضافته لـpublication `powersync` + منح `SELECT` لدور النسخ                                                                            |
| `migrations/0003`–`0009`                   | إصلاحات الجولة 0 (receipt_no، business_date، grants/publication، client_errors، قيود النزاهة، المفاتيح الأجنبية)                                                                                         |
| `migrations/0030_phase2_read_policies.sql` | قراءة المرحلة ٢: `SELECT` + سياسة RLS لـ`products` و`customers` و`customer_ledger` (شرط `is_active_member`) و`entity_revisions` (شرط `is_shop_owner`)، ومنح `select` بس للعميل                           |
| `migrations/0031_phase2_operations.sql`    | عقد عمليات المرحلة 2: أنواع الأصناف والأسعار والعملاء، تحقق واحد في `validate_operation`، تنفيذ واحد في `execute_operation`، وتعارض السعر/حد الدين بيروح مراجعة. تفاصيلها في قسم «عمليات المرحلة 2» تحت. |
| `tests/permissions.sql`                    | اختبارات بوابة الصلاحيات على مستوى القاعدة (pgTAP)                                                                                                                                                       |
| `tests/phase2_reads.sql`                   | قراءة المرحلة ٢: كاشير بيقرا محلّه وصفر من محل تاني وصفر `entity_revisions`؛ المالك بيقرا مراجعات محلّه؛ `anon` مرفوض (pgTAP)                                                                              |
| `config.toml`                              | إعدادات Supabase المحلية اللي الاختبارات بتشغّل عليها (db + auth + seed)                                                                                                                                  |
| `seed.sql`                                 | محلي بس: بيثبّت إضافة `pgtap` عشان `supabase test db` تشتغل                                                                                                                                               |

**الـpublication:** `0006` بتعمل publication اسمها `powersync` لو مش موجودة، وبتضيف الـ25 جدول
وتمنح `SELECT` لدور النسخ بس. لو الـpublication مش موجودة وما اتعملتش، الملف بيفشل بخطأ واضح
بدل ما يعدّي بهدوء.

**الصلاحيات:** `authenticated` معاه 12 grants: `poc_notes` (select/insert/update)، `client_errors` (insert)،
و`select` على `shop_members` و`devices` و`settings` و`cashier_permissions` و`op_log` و`review_queue` (0013)،
و`select` على `products` و`customers` و`customer_ledger` و`entity_revisions` (0030 — المرحلة ٢).
الـ17 جدول التانية مفيهاش أي grant للعميل — تتفتح جدول جدول مع المرحلة اللي محتاجاها ومعاها سياسة RLS.
العدد مش مكتوب في اختبار؛ `tests/permissions.sql` بيقيس المصفوفة نفسها جدول جدول وسياسة سياسة.
دور النسخ (`powersync_*`) هو اللي بياخد `SELECT` على الجداول اللي في الـpublication.

## المصدر

الملفات دي مكتوبة من **الحالة الفعلية** للمشروع `vkyldrsnbkttzrxiruoe`، مش من الخطة لوحدها:

- `0001_schema.sql` هو نفس الـSQL اللي اتنفّذ على المشروع (25 جدول اتأكدوا بالاستعلام).
- `0002_poc_notes.sql` هو نفس الـSQL اللي أنشأ `poc_notes` وسياساته والـgrant والـpublication.
- `powersync/sync-streams.yaml` هو نفس الملف المنشور على PowerSync (v4، 439 بايت، edition 3).

التحقق الحيّ اللي اتعمل من برّه الداشبورد (بالمفتاح العام):

```
GET /rest/v1/poc_notes   → 401 permission denied (42501)
GET /rest/v1/sales       → 401 permission denied (42501)
POST /rest/v1/rpc/keepalive_ping → 200
```

يعني `anon` مسدود فعلاً على الجداول، والـRPC شغال — وده اللي الاختبارات بتقيسه.

## التشغيل

```bash
supabase link --project-ref <ref>
supabase db push        # تطبيق الـmigrations على مشروع فاضي أو موجود
supabase test db        # تشغيل supabase/tests
```

`supabase test db` محتاج اتصال بقاعدة فيها إضافة `pgtap` (موجودة على Supabase).

محليًا: `supabase start` بيقرا `config.toml`، و`supabase db reset` بينزّل الـmigrations
وبيشغّل `seed.sql` (اللي بيثبّت `pgtap`)، وبعدها `supabase test db`.

**على CI:** الـworkflow `.github/workflows/ci.yml` فيه job اسمه `Database permissions (pgTAP)`
بيشغّل نفس التلات خطوات على أي push لفرع `phase1/*` أو `main` وعلى كل PR. الاختبارات دي هي البوابة:
أي migration بتفتح صلاحية أو سياسة زيادة بتفشل قبل ما حد يعمل `supabase db push`.

## إدارة الحسابات (`functions/manage-accounts`)

Edge Function (خطة 7.8): `list` و`create` و`set_password` و`reset_pin` و`disable`/`enable` و`remove`.
المفتاح الإداري (`SUPABASE_SERVICE_ROLE_KEY`) من بيئة الدالة بس، فمفيش RLS بتحمي المسار ده — الحماية كلها
جوّا الدالة: بتتحقق من توكن صاحب الطلب، وبتجيب عضويته، وبتقرر بـ`decide()` في `logic.ts` (ملف نقي بيتغطى
بـvitest) قبل أي كتابة. صاحب الطلب لازم يكون `owner` نشط في نفس المحل، والهدف كاشير في نفس المحل.

الباسورد المبدئي بيتولّد على السيرفر (16 حرف) وبيترجع مرة واحدة في الرد، و`remove` بيظبط `active = false`
و`removed_at` مع بعض. الدالة مش بتشتغل في الاختبارات المحلية (محتاجة Deno)، واللي بيتغطى آليًا هو المنطق
النقي في `logic.ts`.

## Access Token Hook (0016)

`public.custom_access_token_hook` بيحسب `app_metadata.shop_id` و`shop_role` و`member_active` من
`shop_members` وقت إصدار التوكن: عضو واحد غير مشال → المحل والدور بتاعه، ومفيش عضوية أو أكتر من
واحدة → الـclaims بتتشال خالص (وأي قيمة قديمة متسجلة بالإيد بتتمسح). الـRLS على `poc_notes` والاستريمات
بتعتمد على القيم دي، فالـhook هو اللي بيمنع claim متزوّر يفتح محل تاني.

- محليًا: مفعّل من `config.toml` (`[auth.hook.custom_access_token]`).
- على الحي: Authentication → Hooks → Custom Access Token، ونفس الـURI.
- الاختبارات: `tests/phase1_access_token_hook.sql` (8 تأكيدات).

## أول مالك (0017)

`select public.bootstrap_owner('اسم المحل', '<auth user id>', 'اسم العرض');` — بتعمل صف `shops` وصف
`shop_members` بدور `owner` نشط، والـ19 صلاحية الافتراضية بتتكتب من التريجر. النداء idempotent: لو
الحساب عضو أصلًا بترجّع محله بدل ما تعمل محل تاني. الدالة مش متاحة لـ`anon` ولا `authenticated` —
بتتندى من SQL Editor في الداشبورد أو من سكربت الإعداد.

بعد 0016 مش محتاج تكتب `app_metadata.shop_id` بالإيد: الهوك بيحسبه من العضوية وقت إصدار التوكن.

## عمليات المرحلة 2 (0031)

الأنواع العشرة اللي المرحلة 2 بتكتب بيها، كلها من `apply_operation` (مسار واحد للكتابة)،
وبنفس التحقق عند الموافقة من المراجعة:

| النوع                    | الحمولة                                                 | الصلاحية           | نطاق السجل |
| ------------------------ | ------------------------------------------------------- | ------------------ | ---------- |
| `create_product`         | `name`، `unit`، `price`?، `sort`?                       | `manage_products`  | `owner`    |
| `update_product`         | `product_id`، وواحد على الأقل من `name`/`unit`/`sort`   | `manage_products`  | `owner`    |
| `set_product_active`     | `product_id`، `active`                                  | `manage_products`  | `owner`    |
| `reorder_products`       | `items[]` من `{product_id, sort}`                       | `manage_products`  | `owner`    |
| `set_prices`             | `items[]` من `{product_id, price, base_price}`          | `daily_prices`     | `shared`   |
| `create_customer`        | `name`، `phone`?، `note`?                               | `add_customer`     | `shared`   |
| `update_customer`        | `customer_id`، وواحد على الأقل من `name`/`phone`/`note` | `add_customer`     | `shared`   |
| `set_customer_active`    | `customer_id`، `active`                                 | `add_customer`     | `shared`   |
| `set_credit_limit`       | `customer_id`، `credit_limit`، `base_credit_limit`      | `set_credit_limit` | `owner`    |
| `record_opening_balance` | `customer_id`، `amount`، `business_date`?، `note`?      | مالك بس            | `owner`    |

- **الحدود:** الفلوس بالقروش (`integer`)، السعر 1..10,000,000، حد الدين 0..100,000,000،
  الرصيد الافتتاحي ±100,000,000 وغير صفر، الوحدة من `kg`/`piece`/`head`، والحمولة كلها
  32KB بحد أقصى و200 عنصر في الدفعة. مفاتيح الحمولة مغلقة: أي مفتاح زيادة = `bad_payload`.
- **قفل الوحدة:** تغيير وحدة صنف دخل `sale_lines` أو `waste_logs` أو `stock_count_lines`
  = `unit_locked`، حتى لو الفاتورة اتلغت.
- **`credit_limit` بالتلات حالات:** `null` صريح = بلا حد، `0` = تنبيه من أول جنيه، والغياب
  = `bad_payload`. المقارنة بـ`IS DISTINCT FROM`.
- **التعارض:** `base_price`/`base_credit_limit` مختلفين عن الحالي = `review`
  (`price_conflict`/`credit_limit_conflict`) والرد فيه `current`، ومفيش كتابة.
- **الأثر:** صف `op_log` واحد لكل عملية (ودفعة الأسعار صف واحد بتفاصيلها في `flags.items`)،
  وصف `entity_revisions` لكل كيان اتغير فعلًا مربوط بـ`op_id`.
- **أكواد الرفض:** `bad_price`، `price_conflict`، `unit_locked`، `bad_payload`،
  `credit_limit_not_allowed`، `permission_denied`، `credit_limit_conflict`،
  `opening_balance_exists`.

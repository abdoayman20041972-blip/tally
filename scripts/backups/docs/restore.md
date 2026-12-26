# إجراء الاستعادة

المرجع: خطة المرحلة ٧ (بند ٢). الترتيب محسوم: **الترحيلات الأول، وبعدها البيانات
بس**. السبب إن الـdump بيتعمل `--no-privileges` (مفيش ACLs في الأرشيف)، فالاستعادة
في مشروع نضيف لازم تكون فوق سكيما بناها كودنا، وإلا جداول `public` بتاخد default
privileges بتاعة Supabase بدل نموذج الأمان بتاعنا.

## 0) اقرا المانيفست

```bash
gh release view <tag> --repo abdoayman20041972-blip/tally-backups
gh release download <tag> --repo abdoayman20041972-blip/tally-backups
age --decrypt --identity ~/tally-age.key -o dump.pgcustom <tag>.dump.age
sha256sum dump.pgcustom   # لازم يساوي manifest.backup.sha256_dump
```

من المانيفست هتحتاج تلات حاجات: `app.commit` (السكيما بقت عليه)،
`schema.migration_head` (آخر ترحيل مطبق)، و`tables[]` (اللي هتقارن بيه).

## 1) السكيما عند كوميت النسخة — مش أعلى رأس على main

```bash
git clone https://github.com/abdoayman20041972-blip/tally.git tally-at-release
cd tally-at-release && git checkout <app.commit>
supabase link --project-ref <ref>
supabase db push
```

التحقق: عدد صفوف `supabase_migrations.schema_migrations` = عدد ملفات
`supabase/migrations` في الشجرة المستخرجة، وآخر اسم فيها = `migration_head`.
أي فرق = توقف.

## 2) بيانات auth (users + identities بس)

قبل التحميل: **فضّي auth كمان** — الترحيلات بتبني السكيما بحسابات موجودة
(المشروع النضيف بيبدأ بصفوف بذرة/حساب)، والتحميل فوقهم بيصطدم على الإيميل.

```sql
truncate table auth.identities, auth.users cascade;
```

```bash
PGOPTIONS="-c session_replication_role=replica" pg_restore -d "$TARGET" \
  --no-owner --no-privileges --role=postgres --exit-on-error \
  --data-only --table=auth.users --table=auth.identities dump.pgcustom
```

## 3) بيانات public (نطاق السكيما كامل، بالسيكونسات)

قبل التحميل: **فضّي جداول public**. الترحيلات بتزرع صفوف بنفسها (زي `keepalive`
في 0001)، وصفوفها هتصطدم بصفوف النسخة على نفس المفتاح.

```sql
truncate table <كل جداول public> restart identity cascade;
```

```bash
PGOPTIONS="-c session_replication_role=replica" pg_restore -d "$TARGET" \
  --no-owner --no-privileges --role=postgres --exit-on-error \
  --data-only --schema=public dump.pgcustom
```

`session_replication_role=replica` في **كل أمر** (كل `pg_restore` جلسة منفصلة،
فالإعداد لازم يبقى في الأمر نفسه). من غير كده ترايجر بذرة الصلاحيات على `shops`
هيزرع صفوف وهتصطدم ببيانات النسخة.

لو الدور ما قدرش يضبط `session_replication_role`: البديل المسمّى هو تعطيل
تريجرز **كل جداول `public` و`auth`** مؤقتًا (المفاتيح الخارجية بتتنفّذ كتريجرز
داخلية، فتعطيل تريجرز البذر لوحدها مش كفاية، و`auth.users` في مشروع حقيقي عليه
تريجرز شغالة أثناء تحميل `auth`). القايمة بتتقرا من الكتالوج (`pg_class`،
`relkind` في `r`/`p`) وقت الـdrill، فجدول جديد بيتغطى لوحده، وبتتسجل في
`docs/restore-log.md`.

التعطيل جوه `try` واحد: لو `alter table` فشل في نص القايمة، اللي اتعطّل قبله
بيرجع في `finally`. والإرجاع بيكمّل لباقي الجداول لو واحد فشل، وبيبلّغ عن كل
اللي فشل — ومش بيغطي على خطأ التحميل الأصلي.

## 4) المقارنة — قبل أي ترحيل لقدام

```bash
node scripts/backups/compare.mjs --manifest <tag>.manifest.json --target-url "$TARGET"
```

صفر فروق مطلوب في: عدد صفوف كل جدول، هاش كل جدول، سجل الترحيلات، جرد
السكيما (جداول/أعمدة/فهارس/قيود/دوال/سيكونسات)، وقيم السيكونسات. أي فرق = توقف.

النسخة الآلية من نفس المسار (بنفس الحارس) هي
`node scripts/backups/restore-drill.mjs --manifest <file> --dump <plain> --target-url "$TARGET"`
— وهي اللي بتقارن، وبترفض تبدأ على هدف فيه بيانات إلا بهوية الهدف بالحرف
(شوف «حارس الهدف» تحت).

## حارس الهدف

`restore-drill.mjs` بيرفض يبدأ لو:

- المانيفست مافيهوش `backup.sha256_dump`، أو بصمة الـdump مش مطابقة له؛
- الهدف فيه جداول في `public` أو حسابات في `auth.users` (الـdrill بيمسح).
  الموافقة لازم تكون على الهدف بعينه: `--allow-nonempty <ref>@<database>@<server>`
  بنفس الهوية اللي بتتطبع في اللوج قبل أي مسح — موافقة عامة أو هوية مختلفة
  مرفوضة. الـ`ref` بيتقرا من رابط الاتصال: `<role>.<ref>` في اسم المستخدم
  (pooler) أو `db.<ref>.supabase.co` في الهوست (اتصال مباشر). الهدف اللي مش
  Supabase بيتقال له `--target-project-ref`.
- الهدف هو نفس مشروع المصدر (نفس الـref): مرفوض دائمًا — الاستعادة على المصدر
  بتمسحه.
- مش قادرين نقرا الـref من الاتصال ولا من الفلاج: مرفوض (مش «نتخطى الفحص»).
  ومانيفست بلا `source.project_ref` مرفوض كمان.

مفيش فحص لـproject ref: الاستعادة بتحصل على مشروع جديد، فمقارنة ref الهدف
بالمصدر بلا معنى. الهوية اللي بتتطبع (قاعدة@سيرفر) هي اللي بيتبني عليها
التأكيد.

**بعد** صفر فروق بس: ترحيلات لقدام.

```bash
cd ../tally && supabase db push   # بيسجل في الـledger؛ لو الترقيم اتغيّر بيتوقف
```

## 5) الخدمة

1. إعادة بناء PowerSync: نسخ الاستريمات للمشروع الجديد.
2. تحديث `VITE_SUPABASE_URL` ومفتاح anon في Cloudflare Pages وإعادة النشر.
3. تحديث نسخة التطبيق على الأجهزة.
4. جهاز واحد: مسح محلي + مزامنة كاملة + دخول + فحص بياناته.

## العمليات المعلقة قبل أي مسح

`pending_ops` لكل جهاز بتتصدّر CSV من زر «تصدير العمليات المعلقة» في الإعدادات
(`op_id`, `kind`, `payload`, `performed_at`, `state`) وبتتحفظ مع سجل الـdrill.
**تصدير ثم مسح**، والمراجعة بالإيد. مفيش اعتماد على idempotency هنا: الرفع بعد
الاستعادة مش مضمون على قاعدة مستعادة.

## المفاتيح

فك التشفير بالمفتاح الأساسي **وبالاحتياطي** في كل drill. مكان المفتاحين
وإجراء التدوير والفقدان في `docs/secrets-rotation.md`.

## الوتيرة

drill كل ٣ شهور (يناير/أبريل/يوليو/أكتوبر) + بعد أي تدوير مفتاح + بعد أي ترقية
Postgres أو Supabase. كل drill بيتسجل في `docs/restore-log.md` بالتاريخ والمدة
(RTO) وصفر فروق.

# إجراء الاستعادة

المرجع: خطة المرحلة ٧ (بند ٢). الترتيب محسوم: **الترحيلات الأول، وبعدها البيانات
بس**. السبب إن الـdump بيتعمل `--no-privileges` (مفيش ACLs في الأرشيف)، فالاستعادة
في مشروع نضيف لازم تكون فوق سكيما بناها كودنا، وإلا جداول `public` بتاخد default
privileges بتاعة Supabase بدل نموذج الأمان بتاعنا.

## 0) اقرا المانيفست

```bash
gh release view <tag> --repo abdoayman20041972-blip/tally-backups
gh release download <tag> --repo abdoayman20041972-blip/tally-backups
# 1) فحص ملف البصمات قبل فك التشفير: سطر للأرشيف وسطر للمانيفست.
sha256sum -c <tag>.sha256
# 2) وبعدها بس: فك التشفير.
age --decrypt --identity ~/tally-age.key -o dump.pgcustom <tag>.dump.age
sha256sum dump.pgcustom   # لازم يساوي manifest.backup.sha256_dump
```

الفحص بالترتيب ده مقصود: `<tag>.sha256` فيه بصمة الأرشيف وبصمة المانيفست، وفك
التشفير قبل التأكد معناه إننا بنثق في أرشيف ممكن يكون ناقص أو متغير.

من المانيفست هتحتاج تلات حاجات: `app.commit` (السكيما بقت عليه)،
`schema.migration_head` (آخر ترحيل مطبق)، و`tables[]` (اللي هتقارن بيه).

## 1) السكيما عند كوميت النسخة — مش أعلى رأس على main

```bash
git clone https://github.com/abdoayman20041972-blip/tally.git tally-at-release
cd tally-at-release && git checkout <app.commit>
supabase link --project-ref <ref>
supabase db push
```

كل الأوامر بعد كده بتتنفذ من جوه `tally-at-release` (مفيش `cd ../tally`؛
النسخة اللي معانا هي شجرة كوميت النسخة، مش `main`).

التحقق: عدد صفوف `supabase_migrations.schema_migrations` = عدد ملفات
`supabase/migrations` في الشجرة المستخرجة، وآخر اسم فيها = `migration_head`.
أي فرق = توقف.

## الطريق اللي بيتنفذ فعلاً — الأمر الواحد

خطوات 2 و3 و4 تحت مكتوبة بأوامر `pg_restore` يدوية، والأوامر دي بتفترض دور
**سوبر يوزر** (بتضبط `session_replication_role`). على مشروع Supabase الدور مش
سوبر يوزر، فالأوامر دي بتفشل من أول خطوة. المسار اللي بيشتغل هناك هو:

```bash
node scripts/backups/restore-drill.mjs --manifest <tag>.manifest.json \
  --dump dump.pgcustom --target-url "$TARGET" --app-repo . --no-replica
# لو الهدف مش فاضي، الهوية بالحرف زي ما بتتطبع في اللوج:
#   --allow-nonempty <ref>@<database>@<server>
```

الأمر ده بيعمل كل اللي تحت: الترحيلات عند كوميت النسخة، تفريغ الهدف، تحميل
`auth` بأمرين بالترتيب، تحميل `public` بمفاتيح خارجية مسقوطة وتريجرز مستخدم
متعطلة، فك RLS وإرجاعه **بعد** المقارنة، والحارس اللي بيرفض هدف مش مطابق.
الأوامر اليدوية تحت للفحص المحلي أو لدور سوبر يوزر بس — مش للاستعادة على
Supabase.

## 2) بيانات auth (users + identities بس) — مسار سوبر يوزر

قبل التحميل: **فضّي auth كمان** — الترحيلات بتبني السكيما بحسابات موجودة
(المشروع النضيف بيبدأ بصفوف بذرة/حساب)، والتحميل فوقهم بيصطدم على الإيميل.

```sql
truncate table auth.identities, auth.users cascade;
```

```bash
PGOPTIONS="-c session_replication_role=replica" pg_restore -d "$TARGET" \
  --no-owner --no-privileges --role=postgres --exit-on-error \
  --data-only --schema=auth --table=users --table=identities dump.pgcustom
```

اسم الجدول **من غير اسم السكيما**: `--table=auth.users` بيطابق صفر عناصر في
`pg_restore` وبيرجع بنجاح من غير ما يحمّل صف واحد (اتأكد على 16.16). السكيما
بتتقال بـ`--schema=auth`.

## 3) بيانات public (نطاق السكيما كامل، بالسيكونسات)

قبل التحميل: **فضّي جداول public**. الترحيلات بتزرع صفوف بنفسها (زي `keepalive`
في 0001)، وصفوفها هتصطدم بصفوف النسخة على نفس المفتاح.

```sql
-- القايمة جاهزة من الكتالوج (مش مكتوبة بالإيد): كل جداول public العادية
-- والمقسّمة. شغّلها كـDO block بدل ما تنسخ أسماء.
do $$
declare
  names text;
begin
  select string_agg(format('public.%I', c.relname), ', ')
    into names
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relkind in ('r', 'p');
  if names is not null then
    execute 'truncate table ' || names || ' restart identity cascade';
  end if;
end $$;
```

```bash
PGOPTIONS="-c session_replication_role=replica" pg_restore -d "$TARGET" \
  --no-owner --no-privileges --role=postgres --exit-on-error \
  --data-only --schema=public dump.pgcustom
```

`session_replication_role=replica` في **كل أمر** (كل `pg_restore` جلسة منفصلة،
فالإعداد لازم يبقى في الأمر نفسه). من غير كده ترايجر بذرة الصلاحيات على `shops`
هيزرع صفوف وهتصطدم ببيانات النسخة.

لو الدور ما قدرش يضبط `session_replication_role` (وده حال مشروع Supabase:
البارامتر SUSET والدور مش سوبر يوزر)، البديل المسمّى في `restore-drill.mjs`
بيعمل أربع حاجات، وكلها لازم تتعمل بنفس الترتيب لو الاستعادة بالإيد:

1. **auth**: أمرين منفصلين — `users` الأول وبعدها `identities` (المفاتيح
   الخارجية شغالة، والترتيب هو اللي بيحميها).
2. **المفاتيح الخارجية في `public`**: بتتسقط قبل التحميل وترجع بعده
   (`pg_get_constraintdef` بيحفظ التعريف). تعطيل تريجرز المفاتيح نفسها محتاج
   سوبر يوزر، مش الملكية.
3. **تريجرز المستخدم**: `alter table … disable trigger user` على كل جداول
   `public` (مسموح للمالك)، وبترجع بعده.
4. **RLS**: بيتفك وقت التحميل **والمقارنة** ويرجع بعدهما. الأرشيف فيه
   `SET row_security = off`، وأي جدول عليه RLS مفروض بيرفض التحميل، والمقارنة
   نفسها بتقرا صفر صفوف لو RLS رجع قبلها.

كله جوه `try` واحد: لو خطوة فشلت، الباقي بيرجع في `finally`، والـdrill بيبلّغ
عن كل اللي فشل — ومش بيغطي على خطأ التحميل الأصلي.

**RLS ما يترجعش في آخر خطوة 3.** لو رجع هنا، خطوة 4 (المقارنة) بتقرا الجداول
المفروض عليها RLS بصفر صفوف وتطلع فروق كاذبة. الترتيب الصح: تفكيك RLS قبل
التحميل، تحميل، **مقارنة**، وبعدها بس رجّع RLS بنفس الجداول اللي اتفكّت
(`relrowsecurity` و`relforcerowsecurity` من الكتالوج قبل التفكيك). النتيجة على مشروع بشكل
Supabase (دور غير سوبر يوزر و`auth` مملوك لـ`supabase_auth_admin`) متغطية في
CI، وبتتسجل في `docs/restore-log.md`.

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

فحص الـref: الهدف اللي refـه هو ref المصدر نفسه مرفوض دايمًا (الاستعادة على
المصدر بتمسحه). والـ`--allow-nonempty` لازم يطابق هوية الهدف بالحرف
(`<ref>@<قاعدة>@<سيرفر>`)، ويتحقق منه حتى لو الهدف فاضي.

**بعد** صفر فروق بس: ترحيلات لقدام.

```bash
# الترحيلات الجديدة بتيجي من main، مش من شجرة كوميت النسخة: اعمل checkout
# تاني لـmain جنب الأول (مفيش `cd ../tally`؛ مفيش ضمان إن فيه شجرة تانية).
git clone https://github.com/abdoayman20041972-blip/tally.git tally-forward
cd tally-forward && supabase link --project-ref <ref> && supabase db push
# بيسجل في الـledger؛ لو الترقيم اتغيّر بيتوقف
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

زر «تصدير العمليات المعلقة» **مؤجل لمرحلة 7ب** — لسه مش موجود في التطبيق. لحد
ما يتعمل، التصدير بيتعمل يدويًا من `pending_ops` على كل جهاز قبل المسح.

## المفاتيح

فك التشفير بالمفتاح الأساسي **وبالاحتياطي** في كل drill. مكان المفتاحين
وإجراء التدوير والفقدان في `docs/secrets-rotation.md`.

## الوتيرة

drill كل ٣ شهور (يناير/أبريل/يوليو/أكتوبر) + بعد أي تدوير مفتاح + بعد أي ترقية
Postgres أو Supabase. كل drill بيتسجل في `docs/restore-log.md` بالتاريخ والمدة
(RTO) وصفر فروق.

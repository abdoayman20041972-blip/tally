# خطة الإطلاق — 7أ

الترتيب اللي لازم يمشي بالحرف قبل ما النسخة اليومية تشتغل على الحي. أي خطوة
ناقصة = الـworkflow بيفشل بصوت عالي، مش بينجح وهو مش بيعمل حاجة.

## 1) مرة واحدة، قبل الدمج

1. **مفتاح age** — موجود ومحفوظ (قرار صاحب المشروع، 26 ديسمبر 2026):
   - **الخاص** في ڤولت Instinct تحت اسم `Tally backup age key`، ونسخة offline
     معاه برّه (هو اللي يحتفظ بيها). **مش** في GitHub ولا في Drive ولا في أي
     رسالة، ولا بيتكتب في الريبو بأي شكل.
   - **العام** `age104qugvanl02mefmavfhvlazrc3f0dllfqaksklqut4rlfxqru3eqkfhh8u`
     — ده اللي بيتحفظ كسر `AGE_PUBLIC_KEY` وقت الإطلاق. السر بيتظبط من الڤولت
     وقت الإطلاق، والقيمة دي هي اللي تتطابق معاه.
   - لو المفتاح اتولد تاني (تدوير)، القيمة اللي فوق تتغير والقيمة الجديدة
     تتسجل هنا؛ إجراء التدوير في `docs/secrets-rotation.md`.
2. **دور `backup_role` مع `BYPASSRLS` من الداشبورد — الطريق المطلوب لنسخة
   شغالة.** `BYPASSRLS` خاصية بيتحكم فيها السوبر يوزر بس، ودور الترحيل على
   Supabase مش سوبر يوزر، فـ`alter role … bypassrls` في 0080 بيفشل. 0080 بقى
   بيحاولها ويكمّل بسياسة `select` صريحة على كل جداول `public` (و0081 بيعمل
   نفس الحاجة لجدولينه)، والـdump بقى بيمشي بـ`--enable-row-security`، فالمسار
   ده بيقرا `public` صح — لكنه **مش كفاية**: بيانات `auth.users` مش من حقنا
   نعمل عليها سياسة، فمن غير `BYPASSRLS` النسخة ما بتطلعش أصلاً: الفحص بيوقفها
   قبل الـdump. عشان كده
   `backup.mjs` بيعمل فحص قبل الـdump (`assertBackupRoleCanReadRls`): لو
   `rolbypassrls = false` وواحد من جداول `public`/`auth` اللي عليها RLS مش
   مقروء للدور، بيتوقف برسالة بتسمّي الجداول — فشل صريح بدل نسخة ناقصة بصمت.
   فالطريق المضمون:
   1. من الداشبورد (SQL editor بدور إداري سوبر): `create role backup_role login
      inherit bypassrls password '<64 حرف>'` — أو `alter role backup_role
      bypassrls` لو الدور موجود.
   2. بعد كده `db push` (0080 بيلاقي الدور موجود فيعدّي)، و`provision` بيحط
      الباسورد والمنح.
   التأكيد: `select rolname, rolbypassrls from pg_roles where rolname='backup_role';`
   لازم `rolbypassrls = true`.
3. **الترحيلات**: `supabase db push` بيطبّق 0080–0082 و0090 (التلات أدوار
   بيتعملوا في
   الترحيل نفسه). لازم ده يحصل **قبل** خطوة ٤، لأن provision بيمنح صلاحيات على
   دوال 0082 و0090.
   **`cleanup_role` (٧ب):** الترحيل بيعمله لو الدور اللي بيطبّق الترحيلات عنده
   CREATEROLE. على الحي (Supabase) ده مش مضمون، فلو `db push` طبع
   `cleanup_role: create role needs CREATEROLE`، اعمله من الداشبورد قبل خطوة ٤:
   `create role cleanup_role login inherit password '<64 حرف>';` — وبعدها
   provision بيحط الباسورد والمنح. ولحد ما سر `CLEANUP_DB_URL` يتزوّد،
   `cleanup.yml` بيفشل بصوت عالي كل يوم (وده المقصود: مسح مش شغال أحسن من مسح
   صامت).
4. **الأدوار**: `provision-backup-role.sql` بيتنفذ بدور إداري على المشروع الحي،
   بخمس قيم من `openssl rand -hex 32` (`pw`, `ping_pw`, `cleanup_pw`,
   `ping_token`, `ping_token_ps`). بيعمل باسورد التلات أدوار وبيدخل التوكنين
   هاش. الأمر كامل في أول الملف. `cleanup_role` (٧ب، 0090) دور المسح اليومي
   لـ`client_errors`: execute على `purge_client_errors(int)` بس.
5. **الأسرار على ريبو `tally` العام** (Settings → Secrets and variables → Actions):

| السر | إيه ده | مين بيستخدمه |
| --- | --- | --- |
| `SUPABASE_DB_URL` | اتصال `backup_role` (Session mode + sslmode=require) | backup |
| `SUPABASE_PROJECT_REF` | مرجع المشروع | backup (بيتسجل في المانيفست) |
| `AGE_PUBLIC_KEY` | المفتاح العام | backup (التشفير) |
| `BACKUP_TOKEN` | توكن صاحب المشروع بصلاحية واحدة على `tally-backups` بس: **Contents: Read and write** (Releases والوسوم). التنبيهات ما بقتش بتمر بيه (بقت بـ`GITHUB_TOKEN` على ريبو التطبيق)، فمش محتاج Issues. مفيش صلاحية على أي ريبو تاني | backup + prune + deadman (قراءة النسخ) |
| `ALERT_TOKEN` | تلقائي (`${{ secrets.GITHUB_TOKEN }}`) — بيتفتح بيه الـissue على ريبو التطبيق، لأن توكن النسخ مقصور على الريبو الخاص. الـworkflow بيعلن `issues: write` | alert + deadman |
| `ALERT_REPO` | **مش سر**، متغير في الـworkflow: `${{ github.repository }}` — الـissue بتتفتح وتتقفل على ريبو التطبيق العام، والنسخ بتتقرا من `tally-backups`. الـlabel `backup-alert` بيتعمل تلقائيًا لو مش موجود | alert + deadman |
| `HEALTHCHECK_URL` | رابط بينج healthchecks.io (إعداد الـcheck تحت) | ping |
| `PING_DB_URL` | اتصال `ping_role` | keepalive + deadman |
| `CLEANUP_DB_URL` | اتصال `cleanup_role` (Session mode + sslmode=require) | cleanup |
| `PING_TOKEN` | التوكن الخام لمصدر supabase (بيتقارن بالهاش) | keepalive |
| `PING_TOKEN_PS` | التوكن الخام لمصدر powersync | keepalive |
| `SUPABASE_URL` + `SUPABASE_ANON_KEY` | نداء `keepalive_ping()` | keepalive |
| `POWERSYNC_URL` | عنوان الـinstance | keepalive |

6. **ريبو `tally-backups`**: خاص، وفيه كوميت أولي على `main` (الـRelease بيتعمل
   عليه)، وفاضي من الملفات (النسخ في Releases بس). فرع `reports` بيتعمل لوحده
   أول مرة التقليم يكتب تقرير الحجر.

7. **healthchecks.io**: check واحد، **Period = 36 ساعة** و**Grace = ساعة**،
   وإشعار بالبريد على بريد صاحب المشروع. الرابط بيتحفظ في `HEALTHCHECK_URL`.
   من غيره الـjob بيفشل في التشغيل المجدول (`HEALTHCHECK_REQUIRED=1`) لأن
   نجاحه معناه «النسخة والسجل والتقليم تمام».

8. **تطابق `SUPABASE_PROJECT_REF` مع الرابط**: الـref لازم يطابق اللي في
   `SUPABASE_DB_URL` (`<role>.<ref>` أو `db.<ref>.supabase.co`). الكود بيرفض
   تشغيل النسخة لو الاتنين مختلفين، لأن المانيفست بيسجل المصدر وحارس «الهدف هو
   المصدر» بيبني عليه.

9. **تحقق يدوي من النبض بعد أول تشغيل**: `select source, at, ok from
   public.service_pings order by at desc limit 4;` — لازم صف `supabase` جديد،
   وصف `powersync` بعد أول كرون اثنين/خميس (أو من `workflow_dispatch` بـ
   `ping_powersync = true`).

## 1ب) قبل أول تنبيه

الـlabel `backup-alert` بيتعمل لوحده من `alert.mjs`/`deadman.mjs` قبل أول issue.
لو التوكن مالوش صلاحية Issues على ريبو التطبيق، التنبيه بيتفتح بلا label بدل ما
يضيع، وبيتسجل في اللوج — راجع اللوج بعد أول فشل متعمد.

## 2) الدمج

الدمج في `main` بيشغّل الجدولة على **أول ٠٢:٠٠ UTC** بعد الدمج (مش فورًا).
فإما الأسرار تكون متظبطة قبل الدمج، أو أول تشغيل بيفشل وبيفتح issue
`backup-alert` — وده مقصود. المراقب (`deadman`) ليه كرون كل ٦ ساعات، فالتنبيه
على نسخة ناقصة بيوصل في نفس اليوم مش اليوم اللي بعده.

## 3) أول تشغيل

1. `workflow_dispatch` بـ`dry_run = true`: نسخة + مانيفست + بصمة `sha256`، من
   غير رفع، ومن غير صف في `backup_runs`، ومن غير أي كتابة على مستوى الـworkflow
   (الـdeadman والـkeepalive وissue التنبيه كلهم متقفلين في الوضع ده). فك
   التشفير **مش** جزء من التشغيل التجريبي: المفتاح الخاص متعمّد إنه مش موجود على
   GitHub خالص، فالفحص بيتخطى ويقولها في اللوج — والأرشيف مضمون ببصمته.
2. `workflow_dispatch` عادي: Release في الريبو الخاص + صف `backup_runs` + تقليم
   (مش هيحذف حاجة في أول تشغيل) + بينج healthchecks.
3. فحص: `select status, ran_at, release_tag, error from public.backup_runs order by ran_at desc limit 3;`
   وشكل Release في الريبو الخاص (تلات أصول، والـRelease منشور مش مسودة).
4. النبض: `select source, at, ok, detail from public.service_pings order by at desc limit 5;`
   — صف `supabase` جديد. `powersync` بيتأكد بعد أول كرون اثنين/خميس أو يدويًا
   (`workflow_dispatch` مع `ping_powersync = true`).

## 4) drill على مشروع Supabase حقيقي

أول drill ربع سنوي بيتسجل في `docs/restore-log.md` بالقوالب اللي هناك. الـCI
بيغطي الميكانيكا على ترحيلات التطبيق الحقيقية (بما فيها مسار تعطيل التريجرز)،
بس الـRTO وPowerSync وجهاز واحد بيتقاسوا على مشروع حقيقي.

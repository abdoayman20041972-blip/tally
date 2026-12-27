# الأسرار والتدوير

## ١) مفتاح age (تشفير النسخ)

**نسختان، ومكانين مختلفين** (قرار صاحب المشروع، والملحق في الخطة ساب مكان
الاحتياطي مفتوح — لازم يتحدد ويتكتب هنا قبل أول نسخة إنتاجية):

| النسخة | المكان | مين يعرف |
| --- | --- | --- |
| الأساسي | ڤولت Instinct، إدخال `Tally backup age key` (المفتاح العام في نفس الإدخال كـusername) | صاحب المشروع + الوكيل عند الحاجة |
| الاحتياطي | نسخة offline مع صاحب المشروع، برّه الڤولت | هو |

المفتاح العام الحالي: `age104qugvanl02mefmavfhvlazrc3f0dllfqaksklqut4rlfxqru3eqkfhh8u`
(مسجل كذلك في `docs/launch.md`؛ السر `AGE_PUBLIC_KEY` بيتظبط منه وقت الإطلاق).
المفتاح الخاص ما بيدخلش الريبو ولا Drive ولا أي محادثة.

**مفيش مفتاح خاص في GitHub ولا في أي CI.** النسخ الإنتاجية بتتشفّر بالمفتاح
العام بس؛ فك التشفير بيحصل على جهاز صاحب المشروع أو في drill محلي.

### التدوير (سنوي أو عند أي شك)

1. `age-keygen -o tally-age-<YYYY>.key` → مفتاح جديد.
2. إعادة تشفير **كل** النسخ المحتفظ بها (بما فيها الشهريات) بالمفتاح الجديد:
   ```bash
   age --decrypt --identity tally-age-<old>.key -o tmp.dump <tag>.dump.age
   age --encrypt --recipient <new-pub> -o <tag>.dump.age.new tmp.dump
   ```
   **استبدال الأصل على الـrelease**: GitHub بيرفض رفع أصل بنفس اسم أصل موجود
   (مفيش overwrite)، فالترتيب القابل للتنفيذ:
   ```bash
   # 1) ارفع بالاسم المؤقت
   gh release upload <tag> <tag>.dump.age.new --repo abdoayman20041972-blip/tally-backups
   # 2) تحقق إنه اترفع كامل
   gh release download <tag> --pattern '<tag>.dump.age.new' -O /tmp/check.age \
     --repo abdoayman20041972-blip/tally-backups && cmp /tmp/check.age <tag>.dump.age.new
   # 3) امسح القديم، 4) غيّر اسم الجديد للاسم الرسمي
   gh release delete-asset <tag> <tag>.dump.age --yes --repo abdoayman20041972-blip/tally-backups
   # رقم الأصل من الـrelease نفسه
   gh api repos/abdoayman20041972-blip/tally-backups/releases/tags/<tag> \
     --jq '.assets[] | "\(.id)\t\(.name)"'
   gh api -X PATCH repos/abdoayman20041972-blip/tally-backups/releases/assets/<asset-id> \
     -f name='<tag>.dump.age'
   ```
   الاسم لازم يفضل `<tag>.dump.age` بالظبط: `deadman.mjs` و`prune` بيدوّروا
   عليه بالاسم، ونسخة باسم مختلف بتتحسب مفقودة (والـdeadman بيصرخ).
   نفس الشيء للمانيفست و`<tag>.sha256`: بيتعدلوا محليًا (خطوة 4)، فبيترفعوا
   كأصول برضه — ارفعهم بأسماء مؤقتة، امسح القديم، وغيّر الاسم، بنفس الترتيب.
3. فك تشفير **عيّنة من كل شهر** بالمفتاح الجديد للتأكد.
4. **حدّث سر `AGE_PUBLIC_KEY`** على ريبو `tally` بالمفتاح العام الجديد، وبعدين
   في **كل** مانيفست لنسخة اتعاد تشفيرها: `age_recipient` (المفتاح العام)،
   و`backup.sha256_encrypted`، و`backup.bytes_encrypted`، وأعد كتابة سطر
   `<tag>.dump.age` في `<tag>.sha256` بالبصمة الجديدة — السطر التاني في نفس
   الملف (بصمة المانيفست) بيتغير كمان لأن المانيفست نفسه اتغيّر. من غير الأربعة
   دول، المقارنة بعد الاستعادة بتفشل على بصمة مش مطابقة.
5. بعدها بس: علّم القديم `retired` واحتفظ بيه (مش بيتحذف أبدًا).

**مفيش حذف مفتاح قبل ما كل نسخة محتفظ بها تتشفّر من جديد وتتحقق.**

### فقدان مفتاح

النسخ المشفّرة القديمة تبقى غير قابلة للفك. الإجراء: مفتاح جديد فورًا، نسخة
جديدة كاملة من القاعدة الحية، وتسجيل الحادثة هنا وفي `docs/restore-log.md`.

## ٢) باسوردات الأدوار

`backup_role` و`ping_role`: باسورد ٦٤ حرف، بيتولد ويتدور كل ٩٠ يوم:

```bash
PW=$(openssl rand -hex 32); PING_PW=$(openssl rand -hex 32)
CLEANUP_PW=$(openssl rand -hex 32)
PING_TOKEN=$(openssl rand -hex 32); PING_TOKEN_PS=$(openssl rand -hex 32)
psql "$SUPABASE_DB_URL_ADMIN" -v pw="$PW" -v ping_pw="$PING_PW" -v cleanup_pw="$CLEANUP_PW" \
     -v ping_token="$PING_TOKEN" -v ping_token_ps="$PING_TOKEN_PS" \
     -f scripts/backups/provision-backup-role.sql
```

وبعدها، **في نفس الجلسة**، حدّث الأسرار الأربعة على ريبو `tally`:
`SUPABASE_DB_URL` (بالباسورد الجديد في اتصال `backup_role`)، `PING_DB_URL`
(بالباسورد الجديد في اتصال `ping_role`)، `PING_TOKEN`، و`PING_TOKEN_PS`.
لو السكربت اتنفذ والأسرار ما اتحدّثتش، النسخ والنبض بيقفوا — الترتيب: نفّذ
السكربت، وحدّث الأسرار في نفس الدقيقة. النسخ القديمة مش متأثرة: الباسورد مش
جزء من النسخة.

## ٣) توكنات النبض (اثنان)

مخزّنة هاش sha256 بس في `private_tokens` (مالهاش أي سياسة قراءة)، وصف لكل
مصدر: `supabase` و`powersync`. التدوير بيمر على الاتنين — صف واحد بس معناه نبض
المصدر التاني بيفشل بـ`invalid ping token`:

```sql
insert into public.private_tokens (name, token_hash)
values
  ('supabase', encode(sha256(convert_to('<token>', 'UTF8')), 'hex')),
  ('powersync', encode(sha256(convert_to('<token_ps>', 'UTF8')), 'hex'))
on conflict (name) do update set token_hash = excluded.token_hash, rotated_at = now();
```

وبعدها حدّث سرَّي `PING_TOKEN` و`PING_TOKEN_PS` في نفس الدقيقة. النبض هيفشل بين
الخطوتين — مقبول، وبيبان في الـdeadman.

## ٤) التوكنات التانية

- `BACKUP_TOKEN`: توكن صاحب المشروع بصلاحية **Contents: Read and write** على
  ريبو `tally-backups` بس (Releases والوسوم). بيتدور من إعدادات GitHub، وبعدها
  يتحدّث السر. التنبيهات ما بقتش بتستخدمه (بقت بـ`GITHUB_TOKEN` على ريبو
  التطبيق)، فمش محتاج Issues.
- `GITHUB_TOKEN` (الـworkflow) و`ALERT_TOKEN`: تلقائي، بيموت مع الـrun.
- `HEALTHCHECK_URL`: رابط بينج healthchecks.io. تدويره = إعادة توليد الـping URL
  من اللوحة وتحديث السر؛ البينج القديم بيفضل شغال لحد ما تتمسح الـcheck.
- `SUPABASE_URL` / `SUPABASE_ANON_KEY`: مفاتيح عامة (anon)، مش أسرار بالمعنى
  الحرفي، ومحطوطة كأسرار عشان تتغير في مكان واحد.
- بعد أي شك في تسريب: دوّر توكنات النبض (قسم ٣) وباسوردات الأدوار (قسم ٢)
  ومفتاح age (قسم ١) بالترتيب ده، وسجّل الحادثة في `docs/restore-log.md`.

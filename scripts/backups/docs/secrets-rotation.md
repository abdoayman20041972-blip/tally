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
   # ارفع الأصل الجديد بنفس الاسم، وبعد التحقق امسح القديم
   ```
3. فك تشفير **عيّنة من كل شهر** بالمفتاح الجديد للتأكد.
4. **حدّث سر `AGE_PUBLIC_KEY`** على ريبو `tally` بالمفتاح العام الجديد، وبصمة
   `age_recipient` في مانيفستات النسخ اللي اتعاد تشفيرها، وأعد رفع
   `<tag>.sha256` بعد ما تحسب البصمة الجديدة للأرشيف (`sha256sum`).
5. بعدها بس: علّم القديم `retired` واحتفظ بيه (مش بيتحذف أبدًا).

**مفيش حذف مفتاح قبل ما كل نسخة محتفظ بها تتشفّر من جديد وتتحقق.**

### فقدان مفتاح

النسخ المشفّرة القديمة تبقى غير قابلة للفك. الإجراء: مفتاح جديد فورًا، نسخة
جديدة كاملة من القاعدة الحية، وتسجيل الحادثة هنا وفي `docs/restore-log.md`.

## ٢) باسوردات الأدوار

`backup_role` و`ping_role`: باسورد ٦٤ حرف، بيتولد ويتدور كل ٩٠ يوم:

```bash
PW=$(openssl rand -hex 32); PING_PW=$(openssl rand -hex 32)
PING_TOKEN=$(openssl rand -hex 32); PING_TOKEN_PS=$(openssl rand -hex 32)
psql "$SUPABASE_DB_URL_ADMIN" -v pw="$PW" -v ping_pw="$PING_PW" \
     -v ping_token="$PING_TOKEN" -v ping_token_ps="$PING_TOKEN_PS" \
     -f scripts/backups/provision-backup-role.sql
```

وبعدها، **في نفس الجلسة**، حدّث الأسرار الأربعة على ريبو `tally`:
`SUPABASE_DB_URL` (بالباسورد الجديد في اتصال `backup_role`)، `PING_DB_URL`
(بالباسورد الجديد في اتصال `ping_role`)، `PING_TOKEN`، و`PING_TOKEN_PS`.
لو السكربت اتنفذ والأسرار ما اتحدّثتش، النسخ والنبض بيقفوا — الترتيب: نفّذ
السكربت، وحدّث الأسرار في نفس الدقيقة. النسخ القديمة مش متأثرة: الباسورد مش
جزء من النسخة.

## ٣) توكن النبض

مخزّن هاش sha256 بس في `private_tokens` (مالوش أي سياسة قراءة). التدوير:

```sql
insert into public.private_tokens (name, token_hash)
values ('supabase', encode(sha256(convert_to('<token>', 'UTF8')), 'hex'))
on conflict (name) do update set token_hash = excluded.token_hash, rotated_at = now();
```

وبعدها حدّث سر `PING_TOKEN`. النبض هيفشل بين الخطوتين — مقبول، وبيبان في
الـdeadman.

## ٤) التوكنات التانية

- `GITHUB_TOKEN`: تلقائي، بيموت مع الـrun.
- `SUPABASE_URL` / `SUPABASE_ANON_KEY`: مفاتيح عامة (anon)، مش أسرار بالمعنى
  الحرفي، ومحطوطة كأسرار عشان تتغير في مكان واحد.

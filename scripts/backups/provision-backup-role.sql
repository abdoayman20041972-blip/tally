-- تزويد/تدوير أسرار الدورين (بيتنفذ من صاحب المشروع، مش من الـworkflow).
--
-- الاستخدام:
--   PW=$(openssl rand -hex 32); PING_PW=$(openssl rand -hex 32)
--   CLEANUP_PW=$(openssl rand -hex 32)
--   PING_TOKEN=$(openssl rand -hex 32); PING_TOKEN_PS=$(openssl rand -hex 32)
--   psql "$SUPABASE_DB_URL_ADMIN" -v pw="$PW" -v ping_pw="$PING_PW" \
--        -v cleanup_pw="$CLEANUP_PW" \
--        -v ping_token="$PING_TOKEN" -v ping_token_ps="$PING_TOKEN_PS" \
--        -f scripts/backups/provision-backup-role.sql
--
-- بعدها بيتحدّثوا خمس أسرار على ريبو `tally` (القايمة الكاملة في
-- docs/launch.md): `SUPABASE_DB_URL` (اتصال backup_role بباسورده الجديد)،
-- `PING_DB_URL` (اتصال ping_role)، `PING_TOKEN`، `PING_TOKEN_PS`، و
-- `CLEANUP_DB_URL` (اتصال cleanup_role — مسح `client_errors` اليومي، ٧ب).
-- لو السكربت اتنفذ والأسرار ما اتحدّثتش، النسخ والنبض والمسح بيقفوا — والتدوير
-- كله في docs/secrets-rotation.md.
--
-- الأدوار نفسها بتتعمل في ترحيلات التطبيق (0080) قبل أي منح. السكربت ده بيعمل
-- اللي مش ممكن يتعمل في ترحيل: الباسورد.
--
-- التدوير كل 90 يوم أو عند أي شك. التدوير هنا مش بيكسر أي نسخة قديمة: النسخ
-- مشفّرة بمفتاح age، والباسورد مش جزء منها.

\set ON_ERROR_STOP on

-- الخصائص اللي مش محتاجة سوبر يوزر بس: BYPASSRLS بتتحاول في الترحيل 0080
-- (وبتترجع لسياسة select لو الدور الإداري مش سوبر يوزر).
alter role backup_role with login inherit password :'pw';
alter role ping_role with login inherit password :'ping_pw';
-- ٧ب: دور المسح اليومي لـ`client_errors` (0090) — execute على الدالة بس.
alter role cleanup_role with login inherit password :'cleanup_pw';

-- التوكنات: صف لكل مصدر، والقيمة الخام بتروح في سر (PING_TOKEN للمصدر
-- supabase و PING_TOKEN_PS للمصدر powersync)، والهاش بس بيفضل هنا.
-- التوكن الخام مش مخزّن في القاعدة أصلاً، فالنسخة بتشيل الهاش بس جوه أرشيف age.
insert into public.private_tokens (name, token_hash)
values
  ('supabase', encode(sha256(convert_to(:'ping_token', 'UTF8')), 'hex')),
  ('powersync', encode(sha256(convert_to(:'ping_token_ps', 'UTF8')), 'hex'))
on conflict (name) do update
  set token_hash = excluded.token_hash, rotated_at = now();

-- الصلاحيات: موجودة في الترحيلات (0080-0082)، والسكربت بيثبتها لو حد لعب فيها.
grant pg_read_all_data to backup_role;

-- ping_role: مفيش وصول لسكيما public غير الدوال الممنوحة له في 0081. الـrevoke
-- لوحده كان بيسحب USAGE اللي 0080 منحه (المراجعة الموحّدة، ع-3)، فأول تشديد على
-- USAGE بتاعة PUBLIC أو أول تدوير باسوردات كان بيقفل النبض بـ
-- `permission denied for schema public`. الـgrant بعد الـrevoke هو اللي بيمنع
-- ده، ونفس الاتنين لـbackup_role اتساقًا مع 0080.
revoke all on schema public from ping_role;
grant usage on schema public to ping_role;
revoke all on schema public from backup_role;
grant usage on schema public to backup_role;
revoke all on schema public from cleanup_role;
grant usage on schema public to cleanup_role;

grant execute on function public.record_backup_run(text, text, text) to backup_role;
grant execute on function public.record_service_ping(text, text, boolean, text) to ping_role;
grant execute on function public.last_service_ping(text) to ping_role;
grant execute on function public.purge_client_errors(int) to cleanup_role;

select rolname, rolcanlogin, rolbypassrls
  from pg_roles
 where rolname in ('backup_role', 'ping_role', 'cleanup_role')
 order by rolname;

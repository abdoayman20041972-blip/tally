-- تزويد/تدوير أسرار الدورين (بيتنفذ من صاحب المشروع، مش من الـworkflow).
--
-- الاستخدام:
--   PW=$(openssl rand -hex 32); PING_PW=$(openssl rand -hex 32)
--   PING_TOKEN=$(openssl rand -hex 32); PING_TOKEN_PS=$(openssl rand -hex 32)
--   psql "$SUPABASE_DB_URL_ADMIN" -v pw="$PW" -v ping_pw="$PING_PW" \
--        -v ping_token="$PING_TOKEN" -v ping_token_ps="$PING_TOKEN_PS" \
--        -f scripts/backups/provision-backup-role.sql
--   (القيمتين دول بيتحطوا بعدها في الأسرار: pw في SUPABASE_DB_URL، ping_pw في PING_DB_URL)
--   (وبعدها تحط الباسورد في secret اسمه SUPABASE_DB_URL للـbackup_role،
--    و PING_DB_URL + PING_TOKEN للـping_role، وتشيل الباسورد من أي مكان تاني)
--
-- الأدوار نفسها بتتعمل في ترحيلات التطبيق (0040) قبل أي منح. السكربت ده
-- بيعمل اللي مش ممكن يتعمل في ترحيل: باسورد.
--
-- التدوير كل ٩٠ يوم أو عند أي شك (docs/secrets-rotation.md). التدوير هنا مش
-- بيكسر أي نسخة قديمة: النسخ مشفّرة بمفتاح age، والباسورد مش جزء منها.

\set ON_ERROR_STOP on

alter role backup_role with login inherit bypassrls password :'pw';
alter role ping_role with login inherit password :'ping_pw';

-- التوكنات: صف لكل مصدر، والقيمة الخام بتروح في سر PING_TOKEN، والهاش بس
-- بيفضل هنا. الأمر ده بيتنفذ مرة واحدة لكل مصدر (وبعد أي تدوير).
insert into public.private_tokens (name, token_hash)
values
  ('supabase', encode(sha256(convert_to(:'ping_token', 'UTF8')), 'hex')),
  ('powersync', encode(sha256(convert_to(:'ping_token_ps', 'UTF8')), 'hex'))
on conflict (name) do update
  set token_hash = excluded.token_hash, rotated_at = now();

-- تذكير بالصلاحيات (موجودة في الترحيلات، والسكربت بيثبتها لو حد لعب فيها).
grant pg_read_all_data to backup_role;
revoke all on schema public from ping_role;
grant execute on function public.record_backup_run(text, text, text) to backup_role;
grant execute on function public.record_service_ping(text, text, boolean, text) to ping_role;
grant execute on function public.last_service_ping(text) to ping_role;

-- التوكن اللي الـkeepalive بيستخدمه: هاش بس، ومفيش قراءة على الجدول.
-- (بيتحط مرة واحدة لكل مصدر؛ `record_service_ping` بيقارن الهاش.)
--   insert into public.private_tokens (name, token_hash)
--   values ('supabase', encode(sha256(convert_to('<token>', 'UTF8')), 'hex'))
--   on conflict (name) do update set token_hash = excluded.token_hash, rotated_at = now();

select rolname, rolcanlogin, rolbypassrls
  from pg_roles
 where rolname in ('backup_role', 'ping_role')
 order by rolname;

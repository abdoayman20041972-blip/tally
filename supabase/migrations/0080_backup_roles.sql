-- 7أ (خطة المرحلة ٧، بند ١ خطوة ١ وبند ٣) — الأدوار اللي النسخ الاحتياطي والنبض
-- بيشتغلوا بيها.
--
-- ليه الدورين هنا مش في سكربت بس: الترحيلات هي اللي بتبني السكيما من الأول على
-- قاعدة الاستعادة (بند ٢)، وأي منح لدور مش موجود بيفشل الترحيل كله. فالإنشاء
-- idempotent هنا، والباسورد (٦٤ حرف، بيتدور كل ٩٠ يوم) بيتحط بالسكربت
-- `scripts/provision-backup-role.sql` في ريبو tally-backups — مش في الترحيل.
--
-- الدائرية اللي كانت في الخطة (بند ١ بيرتب provision قبل الترحيل، والمانيفست
-- بيفترض ترتيب تاني) اتقفلت هنا: الدور بيتعمل في الترحيل نفسه لو مش موجود،
-- والسكربت بيعمل بس: الباسورد + الصلاحيات الخارجية.

do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'backup_role') then
    -- inherit: عشان يورث pg_read_all_data. bypassrls: الدور بيقرا كل الصفوف،
    -- والقراءة دي هي وظيفته الوحيدة (قرار مكتوب في DECISIONS.md).
    execute 'create role backup_role login inherit bypassrls';
  end if;

  if not exists (select 1 from pg_roles where rolname = 'ping_role') then
    -- من غير bypassrls ومن غير أي صلاحية جدول: بينفّذ دالتين بس (0041).
    execute 'create role ping_role login inherit';
  end if;
end $$;

-- backup_role: قراءة كل البيانات في القاعدة. الكتابة الوحيدة المسموحة له هي
-- `record_backup_run` (0042) — مفيش insert مباشر على أي جدول.
grant pg_read_all_data to backup_role;

-- الجداول اللي هتتعمل بعد كده: pg_read_all_data بتغطيها، والسطر ده شبكة أمان
-- صريحة (بند ١، خطوة ٣) لو الإعداد ده اتغيّر يوم أو الجدول اتعمل بدور تاني.
alter default privileges in schema public grant select on tables to backup_role;

-- ping_role: مفيش وصول لسكيما public غير الدوال الممنوحة له في 0041.
revoke all on schema public from ping_role;

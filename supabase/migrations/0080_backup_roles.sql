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
  -- الخصائص بتتفرض في الحالتين: لو الدور موجود (مسار الإطلاق الاحتياطي هو
  -- إنشاؤه من الداشبورد قبل الترحيل)، `alter role` هو اللي بيضمن إنه login
  -- inherit فعلاً — مش بس وجوده.
  if not exists (select 1 from pg_roles where rolname = 'backup_role') then
    execute 'create role backup_role login inherit';
  else
    execute 'alter role backup_role login inherit';
  end if;

  if not exists (select 1 from pg_roles where rolname = 'ping_role') then
    -- من غير bypassrls ومن غير أي صلاحية جدول: بينفّذ دالتين بس (0081).
    execute 'create role ping_role login inherit';
  else
    execute 'alter role ping_role login inherit';
  end if;
end $$;

-- BYPASSRLS خاصية بيتحكم فيها السوبر يوزر بس، والترحيل بيتنفذ على Supabase بدور
-- إداري مش سوبر يوزر — فالأمر بيفشل بـ`permission denied to alter role`. الخطة
-- نفسها سابت البديل: «BYPASSRLS أو policy قراءة لكل جدول». فبنحاول هنا وبنكمّل
-- لو مرفوضة، والقراءة بتتغطى بالسياسة الصريحة اللي تحت.
do $$
begin
  execute 'alter role backup_role bypassrls';
exception
  when insufficient_privilege then
    raise notice 'backup_role: BYPASSRLS needs a superuser; relying on the per-table select policy';
end $$;

-- القراءة المضمونة لكل جداول public **لو** BYPASSRLS ما اتظبطتش: سياسة select
-- صريحة لـbackup_role. سياسات RLS بتتحكم في أي دور غير مالك الجدول، و
-- pg_read_all_data لوحدها مش بتتخطاها.
--
-- الشرط مقصود: الدور اللي اتعمل من الداشبورد بـBYPASSRLS (الطريق الموصى به في
-- launch.md) مش محتاج سياسات، ووجودها بيغيّر شكل سياسات الجداول اللي اختبارات
-- pgTAP بتقيسها بالعد. فبنسيب الجداول زي ما هي في الحالة الموصى بها، وبنغطيها
-- بالسياسات في الحالة التانية بس (دور مش سوبر يوزر ومش قادر يظبط BYPASSRLS).
do $$
declare
  t record;
begin
  if (select rolbypassrls from pg_roles where rolname = 'backup_role') then
    raise notice 'backup_role has BYPASSRLS: no per-table policy needed';
    return;
  end if;
  for t in
    select c.relname
      from pg_class c
      join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and c.relkind in ('r', 'p') and not c.relispartition
     order by 1
  loop
    execute format('drop policy if exists backup_role_read on public.%I', t.relname);
    execute format('create policy backup_role_read on public.%I for select to backup_role using (true)', t.relname);
  end loop;
end $$;

-- backup_role: قراءة كل البيانات في القاعدة. الكتابة الوحيدة المسموحة له هي
-- `record_backup_run` (0082) — مفيش insert مباشر على أي جدول.
grant pg_read_all_data to backup_role;

-- الجداول اللي هتتعمل بعد كده: pg_read_all_data بتغطيها، والسطر ده شبكة أمان
-- صريحة (بند ١، خطوة ٣) لو الإعداد ده اتغيّر يوم أو الجدول اتعمل بدور تاني.
-- FOR ROLE current_user: من غيرها الأمر بيتطبق على الجداول اللي الدور المنفِّذ
-- بيعملها بس، وأي دور تاني بينشئ جدول في public بيطلع برّه المنحة (ل-1).
alter default privileges for role current_user in schema public grant select on tables to backup_role;

-- ping_role: مفيش وصول لسكيما public غير الدوال الممنوحة له في 0081.
revoke all on schema public from ping_role;
-- USAGE صريح: من غيره التنفيذ شغال بـUSAGE الافتراضي بتاعة PUBLIC، وده مش
-- ضمان. المنح هنا هو اللي بيفضل لو PUBLIC اتقفلت يوم.
grant usage on schema public to ping_role;
revoke all on schema public from backup_role;
grant usage on schema public to backup_role;

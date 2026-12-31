-- 7ب: جدول المرحلة ٦ `opening_zero_acks` ناقص من publication `powersync` ومن منح
-- دور النسخ، والاستريم بتاعه معلن في `powersync/sync-streams.yaml` (قسم المرحلة ٦)
-- — يعني الاستريم إما يفشل بصلاحية أو ما ينسخش، وجهاز المالك ما يشوفش الإقرار.
--
-- نفس اللي 0067 عمله لـ`review_decisions`، وبنفس قاعدة 0006: دور النسخ بس، من
-- غير أي صلاحية لدور عميل (العميل بيقرا من الاستريم، مش من PostgREST).
--
-- idempotent: `alter publication ... add table` بيرمي duplicate_object لو الجدول
-- مضاف خلاص، وده متوقع على قاعدة حية اتظبطت يدويًا قبل الترحيل ده — بنمسكه وبنكمّل.

do $$
declare
  t constant text := 'opening_zero_acks';
  r text;
begin
  begin
    execute format('alter publication powersync add table public.%I', t);
  exception
    when duplicate_object then null;
    when undefined_object then
      raise exception 'publication powersync not found and could not be created';
  end;

  for r in select rolname from pg_roles where rolname like 'powersync\_%' loop
    execute format('grant select on public.%I to %I', t, r);
  end loop;
end $$;

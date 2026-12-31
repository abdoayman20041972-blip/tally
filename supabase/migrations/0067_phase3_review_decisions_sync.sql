-- المرحلة ٣: قرارات المراجعة توصل للأجهزة (مراجعة جيمناي هليوم، حرج-1).
--
-- `review_decisions` اتضاف في 0046 واستريمه معلن في `powersync/sync-streams.yaml`،
-- لكن الجدول ما اتضافش لـpublication `powersync` ولا اتمنح لدور النسخ — فالاستريم
-- يا إما يفشل بصلاحية يا إما ما بينسخش، والعميل بيحسم القرارات من `review_queue`
-- لوحده. الترحيل ده بيكمّل اللي 0006 بيعمله للجداول التانية.

do $$
declare
  t constant text := 'review_decisions';
  r text;
begin
  begin
    execute format('alter publication powersync add table public.%I', t);
  exception
    when duplicate_object then null;
    when undefined_object then
      raise exception 'publication powersync not found and could not be created';
  end;

  -- نفس قاعدة 0006: دور النسخ بس، من غير أي صلاحية لدور عميل.
  for r in select rolname from pg_roles where rolname like 'powersync\_%' loop
    execute format('grant select on public.%I to %I', t, r);
  end loop;
end $$;

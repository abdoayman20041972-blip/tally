-- مؤقت: تشخيص سلسلة validate_operation بعد دمج المراحل. هيتشال بعد القراءة.
begin;
set search_path = public, extensions;
select plan(5);

select is(
  (select string_agg(p.proname || '(' || pg_get_function_arguments(p.oid) || ')', ' | ' order by p.proname)
   from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname like 'validate%'),
  'LIST',
  'validate% functions in public'
);

select is(
  public.validate_phase5_operation('a9999999-9999-4999-8999-999999999999', 'owner', 'set_supplier_active',
    '{"kind":"set_supplier_active","supplier_id":"a9999999-9999-4999-8999-999999999998","base_rev":0,"active":false}'::jsonb),
  'DIRECT_PHASE5',
  'validate_phase5_operation direct'
);

select is(
  public.validate_operation('a9999999-9999-4999-8999-999999999999', 'owner', 'set_supplier_active',
    '{"kind":"set_supplier_active","supplier_id":"a9999999-9999-4999-8999-999999999998","base_rev":0,"active":false}'::jsonb),
  'WRAPPER',
  'validate_operation wrapper'
);

select is(
  (select array_to_string(public.phase5_kinds(), ',')),
  'KINDS',
  'phase5_kinds content'
);

select is(
  (select pg_get_functiondef(p.oid) like '%phase5_kinds%'
   from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = 'validate_base_operation' limit 1),
  'HASDISPATCH',
  'validate_base_operation body mentions phase5_kinds'
);

select * from finish();
rollback;

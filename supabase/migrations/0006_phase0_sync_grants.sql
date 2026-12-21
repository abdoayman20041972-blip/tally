-- إصلاح بند عالي (الفحص المجمع — الجولة 0): الـpublication `powersync` وgrants الـselect
-- للـ25 جدول اتعملوا من الداشبورد ومش موجودين في الـmigrations، فمشروع جديد ما ينفعش
-- يتعاد بناؤه من الريبو. الملف ده بيعيد نفس اللي اتعمل، بشكل idempotent.
-- الـRLS لسه مفعّلة على كل جدول: الـgrant لوحده ما بيديش أي صف من غير policy.

do $$
declare
  synced text[] := array[
    'shops', 'shop_members', 'devices', 'settings', 'products', 'customers',
    'sales', 'sale_lines', 'sale_payments', 'customer_ledger', 'op_log',
    'suppliers', 'purchases', 'supplier_ledger', 'expenses',
    'stock_counts', 'stock_count_lines', 'waste_logs',
    'entity_revisions', 'cashier_permissions', 'applied_ops',
    'review_queue', 'client_errors', 'backup_runs', 'keepalive'
  ];
  t text;
  r text;
begin
  foreach t in array synced loop
    begin
      execute format('alter publication powersync add table public.%I', t);
    exception
      when duplicate_object then null;
      when undefined_object then
        raise notice 'publication powersync not found - create it first (guided PowerSync setup)';
    end;
    execute format('grant select on public.%I to authenticated', t);
  end loop;

  -- الـreplication role بيتعمل من إعداد PowerSync، فاسمه خاص بكل مشروع.
  for r in select rolname from pg_roles where rolname like 'powersync\_%' loop
    foreach t in array synced loop
      execute format('grant select on public.%I to %I', t, r);
    end loop;
  end loop;
end $$;

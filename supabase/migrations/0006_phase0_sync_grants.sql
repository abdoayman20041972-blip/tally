-- إصلاح بند عالي (الفحص المجمع — الجولة 0): الـpublication `powersync` اتعملت من
-- الداشبورد ومش موجودة في الـmigrations، فمشروع جديد ما ينفعش يتعاد بناؤه من الريبو.
-- الملف ده بيعيدها بشكل idempotent، ومعاها grant الـselect لدور النسخ بس.
--
-- مفيش grant select لـ`authenticated` هنا (مراجعة ميوز): PowerSync محتاج دور النسخ
-- فقط، وصلاحيات القراءة للعميل تتفتح جدول جدول مع المرحلة اللي محتاجاها، وكل واحدة
-- معاها سياسة RLS. من غير كده الـgrant بيكسر حارس pgTAP رقم 5.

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
  end loop;

  -- الـreplication role بيتعمل من إعداد PowerSync، فاسمه خاص بكل مشروع.
  for r in select rolname from pg_roles where rolname like 'powersync\_%' loop
    foreach t in array synced loop
      execute format('grant select on public.%I to %I', t, r);
    end loop;
  end loop;
end $$;

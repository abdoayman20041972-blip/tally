-- المرحلة ٣ (بند ٣): قراءة الفواتير والأسطر والدفعات.
--
-- زي 0030 بالحرف: grant للقراءة بس + سياسة SELECT لعضو نشط غير مشال في المحل.
-- الكتابة كلها من `apply_operation` (0051)، فمفيش insert/update/delete لأي دور
-- عميل. العزل بين المحلات في الاستريم كمان (powersync/sync-streams.yaml) لأن
-- النسخ المباشر مش بيطبق RLS.

grant select on public.sales, public.sale_lines, public.sale_payments to authenticated;

drop policy if exists sales_select on public.sales;
create policy sales_select on public.sales
  for select to authenticated
  using (public.is_active_member(shop_id));

drop policy if exists sale_lines_select on public.sale_lines;
create policy sale_lines_select on public.sale_lines
  for select to authenticated
  using (public.is_active_member(shop_id));

drop policy if exists sale_payments_select on public.sale_payments;
create policy sale_payments_select on public.sale_payments
  for select to authenticated
  using (public.is_active_member(shop_id));

-- المرحلة 1 (إصلاح مراجعة): الكاشير بياخد الإعدادات الأساسية بس.
--
-- 0013 بتفتح كل صفوف `settings` لأي عضو نشط، والخطة (5.2 و7.2) بتلزم بالإعدادات
-- الأساسية للكاشير (مراجعة هليوم، عالي-6). المفاتيح هنا قائمة مغلقة، وأي مفتاح
-- جديد بيتضاف بالكامل للمالك لحد ما يتقرر غير كده.

create or replace function public.is_basic_setting(p_key text)
returns boolean
language sql
immutable
as $$
  select coalesce(p_key in ('shop_name', 'currency', 'receipt_footer', 'tax_rate'), false);
$$;

revoke all on function public.is_basic_setting(text) from public;
revoke all on function public.is_basic_setting(text) from anon;
grant execute on function public.is_basic_setting(text) to authenticated;

drop policy if exists settings_select on public.settings;
create policy settings_select on public.settings
  for select to authenticated
  using (
    public.is_active_member(shop_id)
    and (public.is_shop_owner(shop_id) or public.is_basic_setting(key))
  );

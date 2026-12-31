-- المرحلة 1 (بند 3): سياسات القراءة للجداول اللي المرحلة بتستخدمها.
-- قاعدة 7.3: مفيش insert/update/delete من الكلاينت — الكتابة كلها من apply_operation،
-- فالملف ده بيعرّف سياسات SELECT بس؛ أي كتابة مباشرة بتفضل مرفوضة (deny by default).

-- 0) صلاحية القراءة نفسها: 0001 سحب كل الصلاحيات من anon/authenticated، فمن غير
--    الـgrant ده أي SELECT بيقع بـpermission denied حتى لو فيه policy.
grant select on public.shop_members, public.devices, public.settings,
  public.cashier_permissions, public.op_log, public.review_queue to authenticated;

-- 1) العضوية: كل واحد بيشوف صفه، والمالك بيشوف كل صفوف محله.
drop policy if exists shop_members_select on public.shop_members;
create policy shop_members_select on public.shop_members
  for select to authenticated
  using (user_id = auth.uid() or public.is_shop_owner(shop_id));

-- 2) الأجهزة والإعدادات والصلاحيات: أعضاء المحل النشطين.
drop policy if exists devices_select on public.devices;
create policy devices_select on public.devices
  for select to authenticated
  using (public.is_active_member(shop_id));

drop policy if exists settings_select on public.settings;
create policy settings_select on public.settings
  for select to authenticated
  using (public.is_active_member(shop_id));

drop policy if exists cashier_permissions_select on public.cashier_permissions;
create policy cashier_permissions_select on public.cashier_permissions
  for select to authenticated
  using (public.is_active_member(shop_id));

-- 3) سجل العمليات: الكاشير بيشوف المشترك وعملياته، والمالك بيشوف الكل.
drop policy if exists op_log_select on public.op_log;
create policy op_log_select on public.op_log
  for select to authenticated
  using (
    public.is_active_member(shop_id)
    and (scope = 'shared' or "by" = auth.uid() or public.is_shop_owner(shop_id))
  );

-- 4) المراجعة: الكاشير عملياته بس، والمالك كل عمليات المحل.
drop policy if exists review_queue_select on public.review_queue;
create policy review_queue_select on public.review_queue
  for select to authenticated
  using (
    public.is_active_member(shop_id)
    and ("by" = auth.uid() or public.is_shop_owner(shop_id))
  );

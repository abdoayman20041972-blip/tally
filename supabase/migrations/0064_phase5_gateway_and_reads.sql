-- المرحلة 5 (بند 2 و4): ربط العقد بالبوابة، والقراءة والصلاحيات، والنسخ.
--
-- ثلاث حاجات في ملف واحد، كل واحدة بقسم:
--   1) موزّع `execute_operation`: أنواع المرحلة 5 للتنفيذ الجديد، والباقي لنسخة 0031.
--   2) موزّع `apply_operation`: أنواع المرحلة 5 بتمشي من البوابة الجديدة (نفس
--      ترتيب 0031: idempotency ← عضوية ← قفل ← تحقق ← تنفيذ)، والباقي لنسخة 0031.
--   3) سياسات قراءة الجداول السبعة + `entity_revisions` لصاحب الكيان، وإضافة
--      الجدولين الجديدين للـpublication ولدور النسخ.

-- ---------- (0) قفل المحل ----------
-- مفتاح القفل بيتشتق في مكان واحد. القفل نفسه قابل لإعادة الدخول في نفس
-- المعاملة، فالنداء المتكرر (البوابة ثم التحقق ثم التنفيذ) آمن ومقصود؛ اللي
-- اتغيّر إن اشتقاق المفتاح ما بقاش مكرر في خمس دوال (جولة الفحص الخارجي، منخفض-12).
create or replace function public.phase5_lock(p_shop uuid, p_area text)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  perform pg_advisory_xact_lock(hashtext(p_area || ':' || p_shop::text));
end;
$$;

revoke all on function public.phase5_lock(uuid, text) from public;
revoke all on function public.phase5_lock(uuid, text) from anon, authenticated;

-- ---------- (1) موزّع التنفيذ ----------
alter function public.execute_operation(uuid, uuid, text, text, jsonb, uuid)
  rename to execute_operation_core;

revoke all on function public.execute_operation_core(uuid, uuid, text, text, jsonb, uuid) from public;
revoke all on function public.execute_operation_core(uuid, uuid, text, text, jsonb, uuid) from anon, authenticated;

create or replace function public.execute_operation(
  p_shop uuid, p_user uuid, p_role text, p_kind text, p_payload jsonb, p_op_id uuid
)
returns int
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if p_kind = any (public.phase5_kinds()) then
    if p_kind in ('record_expense', 'edit_expense', 'void_expense',
                  'create_expense_category', 'set_expense_category_active',
                  'record_waste', 'correct_waste') then
      return public.execute_phase5_expenses_operation(p_shop, p_user, p_role, p_kind, p_payload, p_op_id);
    end if;
    return public.execute_phase5_money_operation(p_shop, p_user, p_role, p_kind, p_payload, p_op_id);
  end if;
  return public.execute_operation_core(p_shop, p_user, p_role, p_kind, p_payload, p_op_id);
end;
$$;

revoke all on function public.execute_operation(uuid, uuid, text, text, jsonb, uuid) from public;
revoke all on function public.execute_operation(uuid, uuid, text, text, jsonb, uuid) from anon, authenticated;

-- ---------- (2) موزّع البوابة ----------
alter function public.apply_operation(jsonb) rename to apply_operation_core;

revoke all on function public.apply_operation_core(jsonb) from public;
revoke all on function public.apply_operation_core(jsonb) from anon, authenticated;

create or replace function public.apply_operation(payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := auth.uid();
  v_shop uuid;
  v_role text;
  v_memberships int;
  v_kind text := payload->>'kind';
  v_op_id uuid;
  v_marked int := 0;
  v_rows int := 0;
  v_reason text;
  v_stored text;
begin
  -- الأنواع القديمة بتروح لنسخة 0031 زي ما هي — مفيش نسخة تانية من قواعدها.
  if not coalesce(v_kind = any (public.phase5_kinds()), false) then
    return public.apply_operation_core(payload);
  end if;

  if v_user is null then
    return jsonb_build_object('status', 'rejected', 'reason', 'no_session');
  end if;

  begin
    v_op_id := (payload->>'op_id')::uuid;
  exception when others then
    return jsonb_build_object('status', 'rejected', 'reason', 'bad_op_id');
  end;

  -- idempotency أول حاجة، زي 0031: الصف بيتكتب قبل التحقق.
  insert into public.applied_ops (id, status, at) values (v_op_id, 'applied', now())
  on conflict (id) do nothing;
  get diagnostics v_marked = row_count;
  if v_marked = 0 then
    select a.status into v_stored from public.applied_ops a where a.id = v_op_id;
    return jsonb_build_object('status', coalesce(v_stored, 'applied'),
                              'reason', 'already_' || coalesce(v_stored, 'applied'),
                              'op_id', v_op_id);
  end if;

  select count(*) into v_memberships from public.shop_members m
  where m.user_id = v_user and m.active and m.removed_at is null;
  if v_memberships = 0 then
    select m.shop_id into v_shop from public.shop_members m
    where m.user_id = v_user order by (m.removed_at is null) desc, m.active desc limit 1;
    if v_shop is null then
      update public.applied_ops set status = 'rejected' where id = v_op_id;
      return jsonb_build_object('status', 'rejected', 'reason', 'no_membership');
    end if;
    perform public.enqueue_review(v_shop, v_user, v_op_id, v_kind, payload, null, 'member_inactive');
    return jsonb_build_object('status', 'review', 'reason', 'member_inactive', 'op_id', v_op_id);
  end if;
  if v_memberships > 1 then
    update public.applied_ops set status = 'rejected' where id = v_op_id;
    return jsonb_build_object('status', 'rejected', 'reason', 'duplicate_membership');
  end if;

  select m.shop_id, m.role into v_shop, v_role from public.shop_members m
  where m.user_id = v_user and m.active and m.removed_at is null;

  -- القفل قبل التحقق مش بعده: التحقق بيقرا rev والرصيد والحالة.
  if v_kind in ('record_expense', 'edit_expense', 'void_expense',
                'create_expense_category', 'set_expense_category_active',
                'record_waste', 'correct_waste') then
    perform public.phase5_lock(v_shop, 'expenses');
  else
    perform public.phase5_lock(v_shop, 'suppliers');
  end if;

  v_reason := public.validate_operation(v_shop, v_role, v_kind, payload);
  if v_reason is not null then
    if v_reason = 'permission_denied' then
      perform public.enqueue_review(v_shop, v_user, v_op_id, v_kind, payload, null, 'permission_pending');
      return jsonb_build_object('status', 'review', 'reason', 'permission_pending', 'op_id', v_op_id);
    end if;
    perform public.mark_rejected(v_shop, v_user, v_op_id, v_kind, v_reason,
                                public.operation_reason_scope(v_reason));
    return jsonb_build_object('status', 'rejected', 'reason', v_reason);
  end if;

  begin
    v_rows := public.execute_operation(v_shop, v_user, v_role, v_kind, payload, v_op_id);
    if v_rows <> 1 then
      raise exception 'apply_operation: لم يتم كتابة أي صف للعملية %', v_op_id;
    end if;
  exception when others then
    -- `enqueue_review` (0031) بتحوّل `applied_ops` لـ`review` جوه نفس الاستدعاء،
    -- فالصف ما بيفضلش `applied` لعملية ما اتنفذتش، وإعادة الإرسال بترجع
    -- `already_review` مش `already_applied`. الحارس على السلوك ده في
    -- `phase5_external_fixes.sql` (بند عالي-1 عند المتكيف).
    perform public.enqueue_review(v_shop, v_user, v_op_id, v_kind, payload, null, sqlerrm);
    return jsonb_build_object('status', 'review', 'reason', 'server_error', 'op_id', v_op_id);
  end;

  return jsonb_build_object('status', 'applied', 'op_id', v_op_id, 'rows', v_rows);
end;
$$;

revoke all on function public.apply_operation(jsonb) from public;
revoke all on function public.apply_operation(jsonb) from anon;
grant execute on function public.apply_operation(jsonb) to authenticated;

-- ---------- (3) القراءة والصلاحيات ----------
-- صلاحية منطقة: عضو نشط، ومالك أو الصلاحية ممنوحة للمحل (الصلاحيات على مستوى
-- المحل، زي 0011 — مفيش عمود مستخدم في cashier_permissions).
create or replace function public.can_access_shop_area(p_shop uuid, p_action text)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.shop_members m
    where m.user_id = auth.uid() and m.shop_id = p_shop
      and m.active and m.removed_at is null
      and (m.role = 'owner' or exists (
        select 1 from public.cashier_permissions p
        where p.shop_id = p_shop and p.action = p_action and p.allowed
      ))
  );
$$;

revoke all on function public.can_access_shop_area(uuid, text) from public;
revoke all on function public.can_access_shop_area(uuid, text) from anon, authenticated;

-- الجدولان الجديدان بيتولدوا بعد `revoke all on all tables` في 0001، وSupabase
-- بيحط عليهم صلاحيات افتراضية كاملة لـanon وauthenticated وقت الإنشاء. من غير
-- السطرين دول الكاشير عنده INSERT/UPDATE/DELETE مباشر على النقد والفئات —
-- وده بالظبط اللي حارس `permissions.sql` بيمسكه.
revoke all on public.supplier_payments, public.expense_categories from anon, authenticated;

-- RLS مفعّل ومفروض على الجدولين زي باقي الجداول (0001 بيعملها للجداول اللي
-- كانت موجودة وقتها بس).
alter table public.supplier_payments enable row level security;
alter table public.supplier_payments force row level security;
alter table public.expense_categories enable row level security;
alter table public.expense_categories force row level security;

grant select on public.suppliers, public.purchases, public.supplier_payments,
  public.supplier_ledger, public.expenses, public.expense_categories, public.waste_logs
  to authenticated;

-- السياسات بتتنفّذ بصلاحية السائل، فلازم grant على الدالة نفسها (زي is_active_member
-- وis_shop_owner في 0001/0012). من غيره أي قراءة بتقع بـpermission denied.
grant execute on function public.can_access_shop_area(uuid, text) to authenticated;

drop policy if exists suppliers_select on public.suppliers;
create policy suppliers_select on public.suppliers for select to authenticated
  using (public.can_access_shop_area(shop_id, 'manage_suppliers_purchases'));

drop policy if exists purchases_select on public.purchases;
create policy purchases_select on public.purchases for select to authenticated
  using (public.can_access_shop_area(shop_id, 'manage_suppliers_purchases'));

drop policy if exists supplier_payments_select on public.supplier_payments;
create policy supplier_payments_select on public.supplier_payments for select to authenticated
  using (public.can_access_shop_area(shop_id, 'manage_suppliers_purchases'));

drop policy if exists supplier_ledger_select on public.supplier_ledger;
create policy supplier_ledger_select on public.supplier_ledger for select to authenticated
  using (public.can_access_shop_area(shop_id, 'manage_suppliers_purchases'));

drop policy if exists expenses_select on public.expenses;
create policy expenses_select on public.expenses for select to authenticated
  using (public.can_access_shop_area(shop_id, 'manage_expenses'));

drop policy if exists expense_categories_select on public.expense_categories;
create policy expense_categories_select on public.expense_categories for select to authenticated
  using (public.can_access_shop_area(shop_id, 'manage_expenses'));

drop policy if exists waste_logs_select on public.waste_logs;
create policy waste_logs_select on public.waste_logs for select to authenticated
  using (public.can_access_shop_area(shop_id, 'manage_products'));

-- سجل المراجعات (بند 4): المالك بيشوف الكل، والكاشير صفوفه هو — «صفوفه» على
-- **معرّف الكيان** مش على المحل: صف الكيان اللي هو عمله، أو الصف اللي هو كتبه.
drop policy if exists entity_revisions_select on public.entity_revisions;
create policy entity_revisions_select on public.entity_revisions for select to authenticated
  using (
    -- عضوية نشطة أولًا: عضو موقوف أو مُزال ما يقراش لقطات فيها أرصدة الموردين
    -- وأسباب الإلغاء والمبالغ (جولة الفحص الخارجي، عالي-2).
    public.is_active_member(shop_id)
    and (
      public.is_shop_owner(shop_id)
      or (
        -- وصلاحية المنطقة على نوع الكيان: العضو اللي اتسحبت منه صلاحية الموردين
        -- أو المصروفات ما يفضلش يقرا لقطات كياناتها. أنواع المراحل التانية
        -- (أصناف/عملاء) مالهاش منطقة هنا، فبتفضل على شرط «صفوفه هو» زي ما هي.
        case
          when entity_type in ('expense', 'expense_category')
            then public.can_access_shop_area(shop_id, 'manage_expenses')
          when entity_type = 'waste'
            then public.can_access_shop_area(shop_id, 'manage_products')
          when entity_type in ('supplier', 'purchase', 'supplier_payment', 'supplier_ledger')
            then public.can_access_shop_area(shop_id, 'manage_suppliers_purchases')
          else true
        end
        and (
          "by" = auth.uid()
          or entity_id in (select p.id from public.purchases p
                            where p.created_by = auth.uid()
                              and p.shop_id = entity_revisions.shop_id)
          or entity_id in (select e.id from public.expenses e
                            where e.created_by = auth.uid()
                              and e.shop_id = entity_revisions.shop_id)
          or entity_id in (select w.id from public.waste_logs w
                            where w.created_by = auth.uid()
                              and w.shop_id = entity_revisions.shop_id)
          or entity_id in (select s.id from public.suppliers s
                            where s.created_by = auth.uid()
                              and s.shop_id = entity_revisions.shop_id)
          or entity_id in (select sp.id from public.supplier_payments sp
                            where sp.created_by = auth.uid()
                              and sp.shop_id = entity_revisions.shop_id)
        )
      )
    )
  );

-- ---------- (4) النسخ: الجدولان الجديدان ----------
do $$
declare
  synced text[] := array['supplier_payments', 'expense_categories'];
  t text;
  r text;
begin
  foreach t in array synced loop
    begin
      execute format('alter publication powersync add table public.%I', t);
    exception
      when duplicate_object then null;
    end;
  end loop;

  for r in select rolname from pg_roles where rolname like 'powersync\_%' loop
    foreach t in array synced loop
      execute format('grant select on public.%I to %I', t, r);
    end loop;
  end loop;
end $$;

-- ---------- (5) سجل العمليات: `scope` بيحكم مين يشوف إيه ----------
-- الخطة (بند 4، صف `op_log`): «shared بس لو can_view_all_logs، وإلا صفوفه هو».
-- سياسة 0028 كانت بتدي الكاشير الممنوح كل صفوف المحل، والمرحلة 5 بتكتب عمليات
-- الفلوس بـ`scope = 'owner'` وفيها المبالغ والأرصدة — فالمنح كان بيسرّب مبالغ
-- الموردين والمصروفات لجهاز الكاشير (جولة الفحص الخارجي، عالي-3).
drop policy if exists op_log_select on public.op_log;
create policy op_log_select on public.op_log
  for select to authenticated
  using (
    public.is_active_member(shop_id)
    and (
      public.is_shop_owner(shop_id)
      or "by" = auth.uid()
      or (public.member_can_view_all_logs(shop_id) and scope = 'shared')
    )
  );

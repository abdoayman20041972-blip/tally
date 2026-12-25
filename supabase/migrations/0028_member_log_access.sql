-- المرحلة 1 (قرار عبده، 23 ديسمبر): سجل العمليات بقى لكل كاشير لوحده،
-- ورؤية سجلات الآخرين صلاحية يمنحها المالك لكاشير معيّن.
--
-- الانحراف عن الخطة مسجّل في DECISIONS.md (خطة 5.2 سطر 201 و7.2): الخطة كانت
-- بتدي الكاشير كل الصفوف `scope = 'shared'`، والقرار الجديد إنه يشوف عملياته
-- بس، إلا لو المالك منحه الصلاحية دي.
--
-- المفتاح عمود على `shop_members` مش صف في `cashier_permissions`: جدول الصلاحيات
-- فريد على (shop_id, action)، يعني صلاحية واحدة لكل الكاشيرين، والمطلوب صلاحية
-- لكاشير معيّن. العمود افتراضيًا `false` (مرفوض) لكل كاشير، والمالك دايمًا شايف الكل.
--
-- الفرض على السيرفر في مكانين، والاتنين بيقروا نفس الصف: سياسة `op_log_select`
-- واستريم PowerSync. مفيش claim في التوكن، لأن الـclaim صورة وقت إصدار التوكن:
-- المنح أو السحب كان هيستنى تجديد التوكن (لحد ساعة) — والسحب لازم يمنع الصفوف
-- من النزول فورًا.

alter table public.shop_members
  add column if not exists can_view_all_logs boolean not null default false;

-- 1) دالة الحسم: عضو نشط غير مشال، ومالك أو عنده الصلاحية.
create or replace function public.member_can_view_all_logs(target_shop uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
    from public.shop_members m
    where m.user_id = auth.uid()
      and m.shop_id = target_shop
      and m.active
      and m.removed_at is null
      and (m.role = 'owner' or m.can_view_all_logs)
  );
$$;

revoke all on function public.member_can_view_all_logs(uuid) from public;
revoke all on function public.member_can_view_all_logs(uuid) from anon;
grant execute on function public.member_can_view_all_logs(uuid) to authenticated;

-- 2) سجل العمليات: الكاشير عملياته بس، والمالك أو الكاشير الممنوح بيشوفوا الكل.
drop policy if exists op_log_select on public.op_log;
create policy op_log_select on public.op_log
  for select to authenticated
  using (
    public.is_active_member(shop_id)
    and ("by" = auth.uid() or public.member_can_view_all_logs(shop_id))
  );

-- 3) أسماء الأعضاء: اللي ليه حق يشوف سجلاتهم لازم يشوف اسمهم كمان، وإلا
--    الأقسام في الشاشة تطلع من غير أسماء. صف العضو نفسه متاح له دايمًا.
drop policy if exists shop_members_select on public.shop_members;
create policy shop_members_select on public.shop_members
  for select to authenticated
  using (user_id = auth.uid() or public.member_can_view_all_logs(shop_id));

-- 4) مسار الكتابة الوحيد: نوع جديد `set_member_log_access` جوه apply_operation.
--    (الدالة معادة بالكامل من 0024 بفرق النوع الجديد — القاعدة: مفيش تعديل على
--    migration قديم.)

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
  v_entity uuid;
  v_before jsonb;
  v_rev int := 1;
  v_rows int := 0;
  v_ref_id uuid;
  v_summary text;
  v_action text := payload->>'action';
  v_key text := payload->>'key';
  v_code text := payload->>'device_code';
  v_name text := payload->>'name';
  v_allowed boolean;
  v_member_id uuid;
  v_member public.shop_members%rowtype;
  v_stored_status text;
begin
  if v_user is null then
    return jsonb_build_object('status', 'rejected', 'reason', 'no_session');
  end if;

  begin
    v_op_id := (payload->>'op_id')::uuid;
  exception when others then
    return jsonb_build_object('status', 'rejected', 'reason', 'bad_op_id');
  end;

  -- idempotency من أول لحظة: الصف بيتكتب قبل التحقق، فأي إعادة إرسال لنفس
  -- العملية بترجع الحالة المخزنة (applied/rejected/review) بدل ما تكرر السجل
  -- (مراجعة 13، نواقص 0012).
  insert into public.applied_ops (id, status, at)
  values (v_op_id, 'applied', now())
  on conflict (id) do nothing;
  get diagnostics v_marked = row_count;
  if v_marked = 0 then
    select a.status into v_stored_status from public.applied_ops a where a.id = v_op_id;
    return jsonb_build_object(
      'status', coalesce(v_stored_status, 'applied'),
      'reason', 'already_' || coalesce(v_stored_status, 'applied'),
      'op_id', v_op_id
    );
  end if;

  select count(*) into v_memberships
  from public.shop_members m
  where m.user_id = v_user and m.active and m.removed_at is null;

  if v_memberships = 0 then
    -- عضو موقوف أو مشال: العملية بتتحفظ في review_queue بدل ما تترمي (مراجعة
    -- هليوم، عالي-2). «مفيش صف عضوية خالص» بس هو اللي بيترفض.
    select m.shop_id into v_shop
    from public.shop_members m
    where m.user_id = v_user
    order by (m.removed_at is null) desc, m.active desc
    limit 1;
    if v_shop is null then
      update public.applied_ops set status = 'rejected' where id = v_op_id;
      return jsonb_build_object('status', 'rejected', 'reason', 'no_membership');
    end if;
    -- تحقق وسقف قبل الطابور: عضو مشال بصلاحيات Auth صالحة كان يقدر يحط
    -- صفوف مراجعة بلا حد وبحمولات عشوائية (مراجعة 13، بند H3).
    if coalesce(payload->>'kind', '') not in
       ('set_cashier_permission', 'register_device', 'rename_device', 'update_setting',
        'set_member_log_access')
       or octet_length(payload::text) > 8192 then
      perform public.mark_rejected(v_shop, v_user, v_op_id, coalesce(payload->>'kind', 'unknown'),
                                  'bad_payload', 'owner');
      return jsonb_build_object('status', 'rejected', 'reason', 'bad_payload', 'op_id', v_op_id);
    end if;
    -- قفل على مستوى العضو: العدّ ثم الإدخال كان ممكن يتخطى السقف بنداءين
    -- متزامنين (مراجعة 16).
    perform pg_advisory_xact_lock(hashtext('member_inactive_queue:' || v_user::text));
    if (
      select count(*) from public.review_queue q
      where q."by" = v_user and q.reason = 'member_inactive' and q.status = 'pending'
    ) >= 20 then
      perform public.mark_rejected(v_shop, v_user, v_op_id, coalesce(payload->>'kind', 'unknown'),
                                  'queue_full', 'owner');
      return jsonb_build_object('status', 'rejected', 'reason', 'queue_full', 'op_id', v_op_id);
    end if;
    update public.applied_ops set status = 'review' where id = v_op_id;
    insert into public.review_queue
      (id, shop_id, op_id, kind, payload, before_snapshot, base_rev, "by",
       performed_at, received_at, reason, status)
    values
      (gen_random_uuid(), v_shop, v_op_id, coalesce(payload->>'kind', 'unknown'),
       payload, null, null, v_user,
       public.safe_timestamptz(payload->>'performed_at'), now(),
       'member_inactive', 'pending')
    on conflict (op_id) do nothing;
    return jsonb_build_object(
      'status', 'review', 'reason', 'member_inactive', 'op_id', v_op_id
    );
  end if;
  if v_memberships > 1 then
    update public.applied_ops set status = 'rejected' where id = v_op_id;
    return jsonb_build_object('status', 'rejected', 'reason', 'duplicate_membership');
  end if;

  select m.shop_id, m.role into v_shop, v_role
  from public.shop_members m
  where m.user_id = v_user and m.active and m.removed_at is null;

  if v_kind is null then
    perform public.mark_rejected(v_shop, v_user, v_op_id, v_kind, 'missing_kind', 'owner');
    return jsonb_build_object('status', 'rejected', 'reason', 'missing_kind');
  end if;
  if v_kind not in ('set_cashier_permission', 'register_device', 'rename_device', 'update_setting',
                    'set_member_log_access') then
    perform public.mark_rejected(v_shop, v_user, v_op_id, v_kind, 'unknown_kind', 'owner');
    return jsonb_build_object('status', 'rejected', 'reason', 'unknown_kind');
  end if;

  -- الصلاحيات والإعدادات للمالك بس.
  if v_kind in ('set_cashier_permission', 'update_setting', 'set_member_log_access')
     and v_role <> 'owner' then
    perform public.mark_rejected(v_shop, v_user, v_op_id, v_kind, 'owner_only', 'owner');
    return jsonb_build_object('status', 'rejected', 'reason', 'owner_only');
  end if;

  if v_kind = 'set_cashier_permission' then
    if v_action is null or v_action = '' then
      perform public.mark_rejected(v_shop, v_user, v_op_id, v_kind, 'missing_action', 'owner');
    return jsonb_build_object('status', 'rejected', 'reason', 'missing_action');
    end if;
    if not exists (select 1 from public.cashier_permissions p
                   where p.shop_id = v_shop and p.action = v_action) then
      perform public.mark_rejected(v_shop, v_user, v_op_id, v_kind, 'unknown_action', 'owner');
    return jsonb_build_object('status', 'rejected', 'reason', 'unknown_action');
    end if;
    if jsonb_typeof(payload->'allowed') <> 'boolean' then
      perform public.mark_rejected(v_shop, v_user, v_op_id, v_kind, 'bad_allowed', 'owner');
      return jsonb_build_object('status', 'rejected', 'reason', 'bad_allowed');
    end if;
    v_allowed := (payload->'allowed')::boolean;
  elsif v_kind = 'set_member_log_access' then
    -- صلاحية رؤية سجلات باقي الكاشيرين: للمالك بس، وعلى كاشير نشط في نفس المحل.
    if jsonb_typeof(payload->'allowed') <> 'boolean' then
      perform public.mark_rejected(v_shop, v_user, v_op_id, v_kind, 'bad_allowed', 'owner');
      return jsonb_build_object('status', 'rejected', 'reason', 'bad_allowed');
    end if;
    v_allowed := (payload->'allowed')::boolean;
    begin
      v_member_id := (payload->>'member_id')::uuid;
    exception when others then
      v_member_id := null;
    end;
    if v_member_id is null then
      perform public.mark_rejected(v_shop, v_user, v_op_id, v_kind, 'bad_member', 'owner');
      return jsonb_build_object('status', 'rejected', 'reason', 'bad_member');
    end if;
    select * into v_member
    from public.shop_members m
    where m.id = v_member_id
      and m.shop_id = v_shop
      and m.role = 'cashier'
      and m.active
      and m.removed_at is null;
    if v_member.id is null then
      perform public.mark_rejected(v_shop, v_user, v_op_id, v_kind, 'member_not_found', 'owner');
      return jsonb_build_object('status', 'rejected', 'reason', 'member_not_found');
    end if;
  elsif v_kind in ('register_device', 'rename_device') then
    if v_code is null or v_code = '' or v_name is null or btrim(v_name) = '' then
      perform public.mark_rejected(v_shop, v_user, v_op_id, v_kind, 'bad_device', 'shared');
    return jsonb_build_object('status', 'rejected', 'reason', 'bad_device');
    end if;
    -- كود الجهاز شكل واحد محدد (A1، C1، ...) — قبل كده أي كاشير كان يقدر
    -- يسجّل أجهزة بأي كود وبأي عدد (مراجعة هليوم، عالي-5).
    if v_code !~ '^[A-Z][1-9][0-9]{0,2}$' then
      perform public.mark_rejected(v_shop, v_user, v_op_id, v_kind, 'bad_device_code', 'shared');
    return jsonb_build_object('status', 'rejected', 'reason', 'bad_device_code');
    end if;
    if char_length(btrim(v_name)) > 40 then
      perform public.mark_rejected(v_shop, v_user, v_op_id, v_kind, 'device_name_too_long', 'shared');
    return jsonb_build_object('status', 'rejected', 'reason', 'device_name_too_long');
    end if;
  elsif v_kind = 'update_setting' then
    -- قائمة مفاتيح مغلقة + سقف حجم: قبل كده كان أي مفتاح وأي object بيعدي
    -- (مراجعة 13، نواقص 0012).
    if v_key is null or v_key = ''
       or v_key not in ('shop_name', 'currency', 'receipt_footer', 'tax_rate',
                        'printer_name', 'printer_width', 'low_stock_threshold') then
      perform public.mark_rejected(v_shop, v_user, v_op_id, v_kind, 'bad_setting', 'owner');
    return jsonb_build_object('status', 'rejected', 'reason', 'bad_setting');
    end if;
    -- value عمود jsonb على السيرفر وtext في SQLite؛ بنقبل object بس، وأي نص
    -- غلط بيترفض هنا بدل ما يتحوّل لـjsonb غير صالح على السيرفر.
    if payload->'value' is null or jsonb_typeof(payload->'value') <> 'object'
       or octet_length((payload->'value')::text) > 4096 then
      perform public.mark_rejected(v_shop, v_user, v_op_id, v_kind, 'bad_setting_value', 'owner');
    return jsonb_build_object('status', 'rejected', 'reason', 'bad_setting_value');
    end if;
  end if;

  begin
    if v_kind = 'set_cashier_permission' then
      update public.cashier_permissions p
      set allowed = v_allowed, updated_at = now(), updated_by = v_user
      where p.shop_id = v_shop and p.action = v_action;
      get diagnostics v_rows = row_count;
      v_summary := 'تعديل صلاحية: ' || v_action || ' = ' || v_allowed::text;
    elsif v_kind = 'set_member_log_access' then
      update public.shop_members m
      set can_view_all_logs = v_allowed
      where m.id = v_member.id
        and m.shop_id = v_shop
        and m.role = 'cashier'
        and m.active
        and m.removed_at is null;
      get diagnostics v_rows = row_count;
      v_summary := 'صلاحية سجل العمليات: ' || v_member.display_name || ' = ' || v_allowed::text;
    elsif v_kind = 'register_device' then
      -- جهاز جديد بس. `do nothing` مقصود: كود محجوز ما بيتسرقش من جهاز تاني،
      -- والتطبيق بيقترح الكود اللي بعده مرة واحدة لما يشوف device_code_taken.
      insert into public.devices (id, shop_id, code, name, created_by)
      values (gen_random_uuid(), v_shop, v_code, btrim(v_name), v_user)
      on conflict (shop_id, code) do nothing
      returning id into v_entity;
      get diagnostics v_rows = row_count;
      v_summary := 'تسجيل جهاز ' || v_code || ': ' || btrim(v_name);
    elsif v_kind = 'rename_device' then
      -- تغيير اسم جهاز موجود بس — مش بيعمل صف، وللمالك أو صاحب الجهاز
      -- نفسه؛ قبل كده أي كاشير كان يغيّر اسم جهاز المالك (عالي-5).
      select jsonb_build_object('name', d.name) into v_before
      from public.devices d
      where d.shop_id = v_shop and d.code = v_code
        and (v_role = 'owner' or d.created_by = v_user);
      update public.devices d
      set name = btrim(v_name)
      where d.shop_id = v_shop and d.code = v_code
        and (v_role = 'owner' or d.created_by = v_user)
      returning d.id into v_entity;
      get diagnostics v_rows = row_count;
      v_summary := 'اسم الجهاز ' || v_code || ': ' || btrim(v_name);
    else
      select jsonb_build_object('value', st.value) into v_before
      from public.settings st
      where st.shop_id = v_shop and st.key = v_key;
      insert into public.settings (id, shop_id, key, value, created_by)
      values (gen_random_uuid(), v_shop, v_key, payload->'value', v_user)
      on conflict (shop_id, key) do update
        set value = excluded.value
      returning id into v_entity;
      get diagnostics v_rows = row_count;
      v_summary := 'إعداد: ' || v_key;
    end if;

    -- التحقق الحقيقي: صف اتكتب/اتغيّر فعلًا في الجدول الهدف.
    if v_rows <> 1 then
      if v_kind = 'register_device' then
        -- الكود محجوز: رفض واضح للتطبيق (مش review).
        update public.applied_ops set status = 'rejected' where id = v_op_id;
        perform public.mark_rejected(v_shop, v_user, v_op_id, v_kind, 'device_code_taken', 'shared');
        return jsonb_build_object('status', 'rejected', 'reason', 'device_code_taken', 'op_id', v_op_id);
      elsif v_kind = 'rename_device' then
        update public.applied_ops set status = 'rejected' where id = v_op_id;
        perform public.mark_rejected(v_shop, v_user, v_op_id, v_kind, 'device_not_found', 'shared');
        return jsonb_build_object('status', 'rejected', 'reason', 'device_not_found', 'op_id', v_op_id);
      end if;
      raise exception 'apply_operation: لم يتم كتابة أي صف للعملية %', v_op_id;
    end if;

    -- سجل تعديل للإعدادات والأجهزة (خطة 5.1): من غير كده مفيش أثر لتغيير الإعداد.
    if v_kind in ('register_device', 'rename_device', 'update_setting') then
      -- الصف الحقيقي بقى هو entity_id، والـrev بيتزايد لكل كيان، والـbefore
      -- والـafter فيهما القيمة الفعلية (مراجعة 14).
      if v_entity is null then
        select d.id into v_entity from public.devices d
        where d.shop_id = v_shop and d.code = v_code;
      end if;
      -- قفل على الكيان: rev = max+1 كان ممكن يتكرر تحت كتابتين متزامنتين.
      perform pg_advisory_xact_lock(hashtext('entity_rev:' || coalesce(v_entity::text, 'new')));
      select coalesce(max(r.rev), 0) + 1 into v_rev
      from public.entity_revisions r
      where r.entity_type = case when v_kind = 'update_setting' then 'setting' else 'device' end
        and r.entity_id = v_entity;
      insert into public.entity_revisions
        (id, shop_id, entity_type, entity_id, rev, before_json, after_json, action, "by", at)
      values (
        gen_random_uuid(), v_shop,
        case when v_kind = 'update_setting' then 'setting' else 'device' end,
        v_entity, v_rev, v_before,
        jsonb_build_object(
          'kind', v_kind, 'code', v_code, 'key', v_key,
          'name', btrim(v_name), 'value', payload->'value'
        ),
        v_kind, v_user, now()
      );
    end if;

    insert into public.op_log (id, shop_id, at, "by", kind, ref_type, ref_id, summary, scope, flags)
    values (v_op_id, v_shop, now(), v_user, v_kind, v_kind, v_op_id, v_summary,
            case when v_kind in ('register_device', 'rename_device') then 'shared' else 'owner' end,
            '{}'::jsonb);
  exception when others then
    -- مفيش عملية تضيع: بتتحفظ كاملة في المراجعة وحالتها تتحول review.
    update public.applied_ops set status = 'review' where id = v_op_id;
    insert into public.review_queue
      (id, shop_id, op_id, kind, payload, before_snapshot, base_rev, "by", performed_at, received_at, reason, status)
    values
      (gen_random_uuid(), v_shop, v_op_id, v_kind, payload, null, null, v_user,
       public.safe_timestamptz(payload->>'performed_at'), now(),
       sqlerrm, 'pending')
    on conflict (op_id) do nothing;
    return jsonb_build_object('status', 'review', 'reason', 'server_error', 'op_id', v_op_id);
  end;

  return jsonb_build_object('status', 'applied', 'op_id', v_op_id, 'rows', v_rows);
end;
$$;

revoke all on function public.apply_operation(jsonb) from public;
revoke all on function public.apply_operation(jsonb) from anon;
grant execute on function public.apply_operation(jsonb) to authenticated;

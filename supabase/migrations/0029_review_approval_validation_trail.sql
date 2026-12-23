-- المرحلة 1 (إصلاح تحقق 20 و21): الموافقة بتعدّي على نفس التحقق، وبعدها أثر كامل،
-- والعضو المشال بيشوف صفوفه.
--
-- اللي اتظبط هنا (تلات حاجات اتلقّطت واتأكدت على الحي):
--
-- (1) الموافقة كانت بتتخطى تحقق النوع. فرع العضو المشال في 0024 بيتحقق من النوع
--     والحجم بس، و`execute_admin_operation` مكانش بيتحقق من أي شكل — فالمالك كان
--     يقدر يوافق على `register_device` بكود جهاز مش على الشكل، أو `update_setting`
--     بمفتاح عشوائي، والعملية تتنفذ. الحل: `validate_operation` بقت المصدر الوحيد
--     للتحقق، و`apply_operation` و`decide_review` الاتنين بينادوها بنفس الترتيب
--     ونفس أكواد الرفض (بما فيها `set_member_log_access` من 0028).
--     القرار لما التحقق يفشل عند الموافقة: الصف بيتقفل **مرفوض** بملاحظة فيها كود
--     السبب، و`applied_ops` بيبقى `rejected`، وبيتسجل صف `review_decision` بالسبب
--     في `op_log`. مفيش تنفيذ، ومفيش صف بيفضل `pending` للأبد، والعضو بيشوف سبب
--     الرفض في صفوفه (بند 3). الرد للمالك: `{status: rejected, reason: <كود>, decision: rejected}`.
--
-- (2) العملية الموافق عليها مكانتش بتسيب نفس أثر العملية المطبقة مباشرة: مفيش
--     `entity_revisions`، مفيش صف `op_log` للعملية نفسها، و`created_by` كان المالك.
--     الحل: `execute_admin_operation` بقت هي نفس منطق التنفيذ + الأثر، وبنتسجل فيها
--     **المنفّذ** (`review_queue.by`) مش الموافق: `created_by`، `entity_revisions.by`،
--     و`op_log.by`. قرار المالك بيتسجل لوحده في صف `review_decision` زي ما هو.
--
-- (3) سياسة قراءة `review_queue` كانت بتشترط عضوية نشطة، فالعضو المشال ما كانش
--     يشوف صفوفه ولا يعرف قرار المالك. بقت: صفوفه هو (بأي حالة) أو المالك النشط
--     للمحل. مفيش حاجة تانية.
--
-- القاعدة: مفيش تعديل على migration قديم، فالدوال معادة بالكامل هنا — و`apply_operation`
-- مبنية على نسخة 0028 (سجل العمليات) بالحرف، عشان نوع `set_member_log_access` يفضل شغال.

-- ---------- (1) تحقق النوع: مصدر واحد لـapply_operation وdecide_review ----------
-- بيرجع `null` لو الحمولة سليمة، أو كود الرفض بنفس الاسم اللي العميل بيعرفه.
create or replace function public.validate_operation(
  p_shop uuid, p_role text, p_kind text, p_payload jsonb
)
returns text
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_action text := p_payload->>'action';
  v_key text := p_payload->>'key';
  v_code text := p_payload->>'device_code';
  v_name text := p_payload->>'name';
  v_member_id uuid;
begin
  if p_kind is null then
    return 'missing_kind';
  end if;
  if p_kind not in ('set_cashier_permission', 'register_device', 'rename_device', 'update_setting',
                    'set_member_log_access') then
    return 'unknown_kind';
  end if;

  -- الصلاحيات والإعدادات وسجل العمليات للمالك بس.
  if p_kind in ('set_cashier_permission', 'update_setting', 'set_member_log_access')
     and p_role is distinct from 'owner' then
    return 'owner_only';
  end if;

  if p_kind = 'set_cashier_permission' then
    if v_action is null or v_action = '' then
      return 'missing_action';
    end if;
    if not exists (
      select 1 from public.cashier_permissions p
      where p.shop_id = p_shop and p.action = v_action
    ) then
      return 'unknown_action';
    end if;
    if jsonb_typeof(p_payload->'allowed') <> 'boolean' then
      return 'bad_allowed';
    end if;
  elsif p_kind = 'set_member_log_access' then
    -- صلاحية رؤية سجلات باقي الكاشيرين: كاشير نشط في نفس المحل.
    if jsonb_typeof(p_payload->'allowed') <> 'boolean' then
      return 'bad_allowed';
    end if;
    begin
      v_member_id := (p_payload->>'member_id')::uuid;
    exception when others then
      v_member_id := null;
    end;
    if v_member_id is null then
      return 'bad_member';
    end if;
    if not exists (
      select 1 from public.shop_members m
      where m.id = v_member_id
        and m.shop_id = p_shop
        and m.role = 'cashier'
        and m.active
        and m.removed_at is null
    ) then
      return 'member_not_found';
    end if;
  elsif p_kind in ('register_device', 'rename_device') then
    if v_code is null or v_code = '' or v_name is null or btrim(v_name) = '' then
      return 'bad_device';
    end if;
    -- كود الجهاز شكل واحد محدد (A1، C1، ...).
    if v_code !~ '^[A-Z][1-9][0-9]{0,2}$' then
      return 'bad_device_code';
    end if;
    if char_length(btrim(v_name)) > 40 then
      return 'device_name_too_long';
    end if;
  elsif p_kind = 'update_setting' then
    -- قائمة مفاتيح مغلقة + سقف حجم للقيمة.
    if v_key is null or v_key = ''
       or v_key not in ('shop_name', 'currency', 'receipt_footer', 'tax_rate',
                        'printer_name', 'printer_width', 'low_stock_threshold') then
      return 'bad_setting';
    end if;
    if p_payload->'value' is null or jsonb_typeof(p_payload->'value') <> 'object'
       or octet_length((p_payload->'value')::text) > 4096 then
      return 'bad_setting_value';
    end if;
  end if;

  return null;
end;
$$;

revoke all on function public.validate_operation(uuid, text, text, jsonb) from public;
revoke all on function public.validate_operation(uuid, text, text, jsonb) from anon, authenticated;

-- نطاق السجل لكل كود رفض: أجهزة = مشترك، والباقي للمالك (زي 0024 بالظبط).
create or replace function public.operation_reason_scope(p_reason text)
returns text
language sql
immutable
as $$
  select case
    when p_reason in ('bad_device', 'bad_device_code', 'device_name_too_long',
                      'device_code_taken', 'device_not_found') then 'shared'
    else 'owner'
  end;
$$;

revoke all on function public.operation_reason_scope(text) from public;
revoke all on function public.operation_reason_scope(text) from anon, authenticated;

-- ---------- apply_operation: نسخة 0028 بالحرف، والتحقق بقى من الدالة المشتركة ----------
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
  v_reason text;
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

  -- نفس التحقق اللي decide_review بيستخدمه عند الموافقة (0029): مصدر واحد.
  v_reason := public.validate_operation(v_shop, v_role, v_kind, payload);
  if v_reason is not null then
    perform public.mark_rejected(v_shop, v_user, v_op_id, v_kind, v_reason,
                                public.operation_reason_scope(v_reason));
    return jsonb_build_object('status', 'rejected', 'reason', v_reason);
  end if;
  if v_kind in ('set_cashier_permission', 'set_member_log_access') then
    v_allowed := (payload->'allowed')::boolean;
  end if;
  if v_kind = 'set_member_log_access' then
    -- التحقق فوق ضمن إن المعرّف uuid لبعض؛ إعادة القراءة هنا عشان التنفيذ
    -- يعرف صف العضوية بالظبط زي 0028.
    v_member_id := (payload->>'member_id')::uuid;
    select * into v_member
    from public.shop_members m
    where m.id = v_member_id
      and m.shop_id = v_shop
      and m.role = 'cashier'
      and m.active
      and m.removed_at is null;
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

-- ---------- (2) التنفيذ + الأثر: نفس منطق apply_operation، باسم المنفّذ ----------
-- 0014 كانت بتسجّل التنفيذ من غير أي أثر ومنسوب للموافق. النسخة دي بتكتب:
-- `created_by` والـ`entity_revisions.by` والـ`op_log.by` للمنفّذ (`p_user`)،
-- و`op_log.id` = `op_id` وبنفس الـscope اللي apply_operation بتستخدمه.
drop function if exists public.execute_admin_operation(uuid, uuid, text, jsonb);

create or replace function public.execute_admin_operation(
  p_shop uuid, p_user uuid, p_role text, p_kind text, p_payload jsonb, p_op_id uuid
)
returns int
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_rows int := 0;
  v_entity uuid;
  v_before jsonb;
  v_rev int := 1;
  v_summary text;
  v_allowed boolean;
  v_member_id uuid;
  v_member public.shop_members%rowtype;
  v_action text := p_payload->>'action';
  v_key text := p_payload->>'key';
  v_code text := p_payload->>'device_code';
  v_name text := p_payload->>'name';
begin
  if p_kind in ('set_cashier_permission', 'set_member_log_access') then
    v_allowed := (p_payload->'allowed')::boolean;
  end if;
  if p_kind = 'set_member_log_access' then
    v_member_id := (p_payload->>'member_id')::uuid;
    select * into v_member
    from public.shop_members m
    where m.id = v_member_id
      and m.shop_id = p_shop
      and m.role = 'cashier'
      and m.active
      and m.removed_at is null;
  end if;

  if p_kind = 'set_cashier_permission' then
    update public.cashier_permissions p
    set allowed = v_allowed, updated_at = now(), updated_by = p_user
    where p.shop_id = p_shop and p.action = v_action;
    get diagnostics v_rows = row_count;
    v_summary := 'تعديل صلاحية: ' || v_action || ' = ' || v_allowed::text;
  elsif p_kind = 'set_member_log_access' then
    update public.shop_members m
    set can_view_all_logs = v_allowed
    where m.id = v_member.id
      and m.shop_id = p_shop
      and m.role = 'cashier'
      and m.active
      and m.removed_at is null;
    get diagnostics v_rows = row_count;
    v_summary := 'صلاحية سجل العمليات: ' || v_member.display_name || ' = ' || v_allowed::text;
  elsif p_kind = 'register_device' then
    insert into public.devices (id, shop_id, code, name, created_by)
    values (gen_random_uuid(), p_shop, v_code, btrim(v_name), p_user)
    on conflict (shop_id, code) do nothing
    returning id into v_entity;
    get diagnostics v_rows = row_count;
    v_summary := 'تسجيل جهاز ' || v_code || ': ' || btrim(v_name);
  elsif p_kind = 'rename_device' then
    -- نفس شرط الملكية اللي في apply_operation: المالك أو صاحب الجهاز.
    select jsonb_build_object('name', d.name) into v_before
    from public.devices d
    where d.shop_id = p_shop and d.code = v_code
      and (p_role = 'owner' or d.created_by = p_user);
    update public.devices d
    set name = btrim(v_name)
    where d.shop_id = p_shop and d.code = v_code
      and (p_role = 'owner' or d.created_by = p_user)
    returning d.id into v_entity;
    get diagnostics v_rows = row_count;
    v_summary := 'اسم الجهاز ' || v_code || ': ' || btrim(v_name);
  elsif p_kind = 'update_setting' then
    select jsonb_build_object('value', st.value) into v_before
    from public.settings st
    where st.shop_id = p_shop and st.key = v_key;
    insert into public.settings (id, shop_id, key, value, created_by)
    values (gen_random_uuid(), p_shop, v_key, p_payload->'value', p_user)
    on conflict (shop_id, key) do update
      set value = excluded.value
    returning id into v_entity;
    get diagnostics v_rows = row_count;
    v_summary := 'إعداد: ' || v_key;
  end if;

  -- مفيش صف اتكتب: مفيش أثر يتسجل. القرار بيتصرف مع الحالة في decide_review.
  if v_rows <> 1 then
    return v_rows;
  end if;

  if p_kind in ('register_device', 'rename_device', 'update_setting') then
    if v_entity is null then
      select d.id into v_entity from public.devices d
      where d.shop_id = p_shop and d.code = v_code;
    end if;
    perform pg_advisory_xact_lock(hashtext('entity_rev:' || coalesce(v_entity::text, 'new')));
    select coalesce(max(r.rev), 0) + 1 into v_rev
    from public.entity_revisions r
    where r.entity_type = case when p_kind = 'update_setting' then 'setting' else 'device' end
      and r.entity_id = v_entity;
    insert into public.entity_revisions
      (id, shop_id, entity_type, entity_id, rev, before_json, after_json, action, "by", at)
    values (
      gen_random_uuid(), p_shop,
      case when p_kind = 'update_setting' then 'setting' else 'device' end,
      v_entity, v_rev, v_before,
      jsonb_build_object(
        'kind', p_kind, 'code', v_code, 'key', v_key,
        'name', btrim(v_name), 'value', p_payload->'value'
      ),
      p_kind, p_user, now()
    );
  end if;

  insert into public.op_log (id, shop_id, at, "by", kind, ref_type, ref_id, summary, scope, flags)
  values (p_op_id, p_shop, now(), p_user, p_kind, p_kind, p_op_id, v_summary,
          case when p_kind in ('register_device', 'rename_device') then 'shared' else 'owner' end,
          '{}'::jsonb);

  return v_rows;
end;
$$;

revoke all on function public.execute_admin_operation(uuid, uuid, text, text, jsonb, uuid) from public;
revoke all on function public.execute_admin_operation(uuid, uuid, text, text, jsonb, uuid) from anon, authenticated;

-- ---------- decide_review: تحقق قبل التنفيذ، والأثر كامل ----------
create or replace function public.decide_review(p_op_id uuid, p_decision text, p_note text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := auth.uid();
  v_shop uuid;
  v_row public.review_queue%rowtype;
  v_rows int := 0;
  v_decided int := 0;
  v_performer uuid;
  v_performer_role text;
  v_reason text;
  v_note text;
begin
  if v_user is null then
    return jsonb_build_object('status', 'rejected', 'reason', 'no_session');
  end if;
  if p_decision not in ('approve', 'reject') then
    return jsonb_build_object('status', 'rejected', 'reason', 'bad_decision');
  end if;

  -- قفل الصف: قرارين متزامنين على نفس العملية.
  select * into v_row from public.review_queue r where r.op_id = p_op_id for update;
  if not found then
    return jsonb_build_object('status', 'rejected', 'reason', 'not_found');
  end if;

  v_shop := v_row.shop_id;
  if not public.is_shop_owner(v_shop) then
    return jsonb_build_object('status', 'rejected', 'reason', 'owner_only');
  end if;
  if v_row.status <> 'pending' then
    return jsonb_build_object('status', 'rejected', 'reason', 'already_decided');
  end if;
  if p_decision = 'reject' and (p_note is null or btrim(p_note) = '') then
    return jsonb_build_object('status', 'rejected', 'reason', 'note_required');
  end if;

  -- المنفّذ هو صاحب العملية في الطابور، مش الموافق.
  v_performer := coalesce(v_row."by", v_user);
  select m.role into v_performer_role
  from public.shop_members m
  where m.shop_id = v_shop and m.user_id = v_performer
  order by (m.removed_at is null) desc, m.active desc
  limit 1;
  v_performer_role := coalesce(v_performer_role, 'cashier');

  if p_decision = 'approve' then
    -- (1) نفس تحقق النوع اللي apply_operation بيستخدمه، وبنفس أكواد الرفض.
    v_reason := public.validate_operation(v_shop, v_performer_role, v_row.kind, v_row.payload);
    if v_reason is not null then
      -- عملية مش هتتنفذ أبدًا: بتتقفل برفض صريح بالسبب بدل ما تفضل pending،
      -- والعضو بيشوف السبب في صفوفه (بند 3).
      v_note := 'رفض عند الموافقة: ' || v_reason;
      update public.applied_ops set status = 'rejected' where id = p_op_id;
      update public.review_queue r
      set status = 'rejected',
          decided_by = v_user,
          decision_note = v_note
      where r.op_id = p_op_id and r.status = 'pending';
      get diagnostics v_decided = row_count;
      if v_decided <> 1 then
        return jsonb_build_object('status', 'rejected', 'reason', 'already_decided');
      end if;
      insert into public.op_log (id, shop_id, at, "by", kind, ref_type, ref_id, summary, scope, flags)
      values (
        gen_random_uuid(), v_shop, now(), v_user, 'review_decision', 'review', p_op_id,
        v_note, 'owner',
        jsonb_build_object('decision', 'rejected', 'reason', v_reason, 'validation', 'failed')
      );
      return jsonb_build_object(
        'status', 'rejected', 'reason', v_reason, 'op_id', p_op_id, 'decision', 'rejected'
      );
    end if;

    v_rows := public.execute_admin_operation(
      v_shop, v_performer, v_performer_role, v_row.kind, v_row.payload, p_op_id
    );
    if v_rows <> 1 then
      raise exception 'decide_review: لم يتم كتابة أي صف للعملية %', p_op_id;
    end if;
    insert into public.applied_ops (id, status, at)
    values (p_op_id, 'applied', now())
    on conflict (id) do update set status = 'applied';
  else
    update public.applied_ops set status = 'rejected' where id = p_op_id;
  end if;

  update public.review_queue r
  set status = case when p_decision = 'approve' then 'approved' else 'rejected' end,
      decided_by = v_user,
      decision_note = p_note
  where r.op_id = p_op_id and r.status = 'pending';
  get diagnostics v_decided = row_count;
  if v_decided <> 1 then
    -- القرار اتحسم من طلب تاني في نفس اللحظة: مفيش تنفيذ تاني.
    return jsonb_build_object('status', 'rejected', 'reason', 'already_decided');
  end if;

  -- قرار المالك بيتسجل لوحده، بنسبته هو — مش بدل أثر العملية نفسها.
  insert into public.op_log (id, shop_id, at, "by", kind, ref_type, ref_id, summary, scope, flags)
  values (
    gen_random_uuid(), v_shop, now(), v_user, 'review_decision', 'review', p_op_id,
    p_decision || coalesce(': ' || nullif(btrim(p_note), ''), ''),
    'owner', jsonb_build_object('decision', p_decision)
  );

  return jsonb_build_object('status', 'decided', 'decision', p_decision, 'rows', v_rows);
exception when others then
  raise;
end;
$$;

revoke all on function public.decide_review(uuid, text, text) from public;
revoke all on function public.decide_review(uuid, text, text) from anon;
grant execute on function public.decide_review(uuid, text, text) to authenticated;

-- ---------- (3) العضو المشال بيشوف صفوفه هو ----------
-- قبل كده: عضوية نشطة + (صفوفه أو مالك). العضو المشال كان ما بيشوفش ولا صف،
-- فما كانش يعرف إن العملية اتحفظت ولا إيه قرار المالك. بقت: صفوفه هو بأي حالة،
-- أو المالك النشط للمحل. مفيش توسيع تاني (مش عضو نشط = ما بيشوفش صفوف زمايله).
drop policy if exists review_queue_select on public.review_queue;
create policy review_queue_select on public.review_queue
  for select to authenticated
  using (
    "by" = auth.uid()
    or public.is_shop_owner(shop_id)
  );

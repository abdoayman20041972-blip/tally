-- المرحلة 1 (بند 3): مسار الكتابة الوحيد من الكلاينت.
--
-- قواعد مقصودة:
-- - `by` = auth.uid() من التوكين، و`shop_id` من **جدول العضوية** مش من أي claim
--   (الهوك لسه في البند 10). صف واحد نشط بس؛ أكتر من صف = «عضوية مكررة» مرفوضة.
-- - idempotency: `applied_ops.id` هو `op_id`. `on conflict do nothing` + فحص إن صف
--   اتكتب فعلًا — لو مفيش صف يبقى العملية اتنفذت قبل كده.
-- - كل `id` بيتولّد هنا (`gen_random_uuid()`) لأن أعمدة `id` من غير default في 0001.
-- - التحقق **بصف فعلًا اتكتب** في الجدول الهدف، مش بحالة الرد.
-- - الأنواع الإدارية تلاتة بس، وlast-write-wins عليها (مفيش base_rev في المرحلة 1).
-- - أي خطأ غير متوقع → `review` + صف في `review_queue`، مش استثناء للكلاينت.

create or replace function public.is_shop_owner(target_shop uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.shop_members m
    where m.user_id = auth.uid()
      and m.shop_id = target_shop
      and m.role = 'owner'
      and m.active
      and m.removed_at is null
  );
$$;

revoke all on function public.is_shop_owner(uuid) from public;
grant execute on function public.is_shop_owner(uuid) to authenticated;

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
  v_ref_id uuid;
  v_summary text;
  v_action text := payload->>'action';
  v_key text := payload->>'key';
  v_code text := payload->>'device_code';
  v_name text := payload->>'name';
  v_allowed boolean;
begin
  if v_user is null then
    return jsonb_build_object('status', 'rejected', 'reason', 'no_session');
  end if;

  begin
    v_op_id := (payload->>'op_id')::uuid;
  exception when others then
    return jsonb_build_object('status', 'rejected', 'reason', 'bad_op_id');
  end;

  select count(*) into v_memberships
  from public.shop_members m
  where m.user_id = v_user and m.active and m.removed_at is null;

  if v_memberships = 0 then
    return jsonb_build_object('status', 'rejected', 'reason', 'no_membership');
  end if;
  if v_memberships > 1 then
    return jsonb_build_object('status', 'rejected', 'reason', 'duplicate_membership');
  end if;

  select m.shop_id, m.role into v_shop, v_role
  from public.shop_members m
  where m.user_id = v_user and m.active and m.removed_at is null;

  if v_kind is null then
    return jsonb_build_object('status', 'rejected', 'reason', 'missing_kind');
  end if;
  if v_kind not in ('set_cashier_permission', 'rename_device', 'update_setting') then
    return jsonb_build_object('status', 'rejected', 'reason', 'unknown_kind');
  end if;

  -- الصلاحيات والإعدادات للمالك بس.
  if v_kind in ('set_cashier_permission', 'update_setting') and v_role <> 'owner' then
    return jsonb_build_object('status', 'rejected', 'reason', 'owner_only');
  end if;

  if v_kind = 'set_cashier_permission' then
    if v_action is null or v_action = '' then
      return jsonb_build_object('status', 'rejected', 'reason', 'missing_action');
    end if;
    if not exists (select 1 from public.cashier_permissions p
                   where p.shop_id = v_shop and p.action = v_action) then
      return jsonb_build_object('status', 'rejected', 'reason', 'unknown_action');
    end if;
    v_allowed := coalesce((payload->>'allowed')::boolean, false);
  elsif v_kind = 'rename_device' then
    if v_code is null or v_code = '' or v_name is null or btrim(v_name) = '' then
      return jsonb_build_object('status', 'rejected', 'reason', 'bad_device');
    end if;
  elsif v_kind = 'update_setting' then
    if v_key is null or v_key = '' then
      return jsonb_build_object('status', 'rejected', 'reason', 'bad_setting');
    end if;
    -- value عمود jsonb على السيرفر وtext في SQLite؛ بنقبل object بس، وأي نص
    -- غلط بيترفض هنا بدل ما يتحوّل لـjsonb غير صالح على السيرفر.
    if payload->'value' is null or jsonb_typeof(payload->'value') <> 'object' then
      return jsonb_build_object('status', 'rejected', 'reason', 'bad_setting_value');
    end if;
  end if;

  -- idempotency: نفس op_id ما يتنفّذش مرتين. الفحص بيتم بصف اتكتب فعلًا.
  insert into public.applied_ops (id, status, at)
  values (v_op_id, 'applied', now())
  on conflict (id) do nothing;
  get diagnostics v_marked = row_count;
  if v_marked = 0 then
    return jsonb_build_object('status', 'applied', 'reason', 'already_applied', 'op_id', v_op_id);
  end if;

  begin
    if v_kind = 'set_cashier_permission' then
      update public.cashier_permissions p
      set allowed = v_allowed, updated_at = now(), updated_by = v_user
      where p.shop_id = v_shop and p.action = v_action;
      get diagnostics v_rows = row_count;
      v_summary := 'تعديل صلاحية: ' || v_action || ' = ' || v_allowed::text;
    elsif v_kind = 'rename_device' then
      update public.devices d
      set name = btrim(v_name)
      where d.shop_id = v_shop and d.code = v_code;
      get diagnostics v_rows = row_count;
      v_summary := 'اسم الجهاز ' || v_code || ': ' || btrim(v_name);
    else
      insert into public.settings (id, shop_id, key, value, created_by)
      values (gen_random_uuid(), v_shop, v_key, payload->'value', v_user)
      on conflict (shop_id, key) do update
        set value = excluded.value;
      get diagnostics v_rows = row_count;
      v_summary := 'إعداد: ' || v_key;
    end if;

    -- التحقق الحقيقي: صف اتكتب/اتغيّر فعلًا في الجدول الهدف.
    if v_rows <> 1 then
      raise exception 'apply_operation: لم يتم كتابة أي صف للعملية %', v_op_id;
    end if;

    insert into public.op_log (id, shop_id, at, "by", kind, ref_type, ref_id, summary, scope, flags)
    values (gen_random_uuid(), v_shop, now(), v_user, v_kind, v_kind, v_op_id, v_summary, 'owner', '{}'::jsonb);
  exception when others then
    -- مفيش عملية تضيع: بتتحفظ كاملة في المراجعة وحالتها تتحول review.
    update public.applied_ops set status = 'review' where id = v_op_id;
    insert into public.review_queue
      (id, shop_id, op_id, kind, payload, before_snapshot, base_rev, "by", performed_at, received_at, reason, status)
    values
      (gen_random_uuid(), v_shop, v_op_id, v_kind, payload, null, null, v_user, now(), now(),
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

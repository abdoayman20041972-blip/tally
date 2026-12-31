-- المرحلة ٣: إعادة ربط جهاز بعضو تاني — للمالك بس.
--
-- 0065/0066 بيربطوا الجهاز بالعضو اللي سجّله وقت أول إدخال، والفحص
-- `device_member_ok` بيمنع الجهاز المربوط إنه يشتغل باسم حد تاني. المشكلة:
-- مفيش مسار لإعادة الربط، فالجهاز اللي عضوه اتشال أو ساب المحل بيفضل مربوط بيه
-- وما بيشتغلش لأي حد تاني — جهاز ميت من غير أي إجراء للمالك.
--
-- القرار (عبده، 27 ديسمبر): نوع عملية `rebind_device` للمالك وحده، العضو الجديد
-- لازم يكون نشط في نفس المحل، وكل إعادة ربط بتتكتب في `op_log`. الوردية
-- المشتركة تفضل قاعدة مكتوبة (جهاز لكل كاشير)، ومسار «كود جهاز مدّعى» ما
-- اترجعش.
--
-- `validate_operation` في 0048 دالة واحدة كبيرة، فبنغيّر اسمها لـ
-- `validate_base_operation` وبندي فوقها موزّع صغير: النوع الجديد بيتحقق هنا،
-- وكل نوع تاني بيمشي على الأصل بالحرف.

alter function public.validate_operation(uuid, text, text, jsonb, boolean)
  rename to validate_base_operation;

revoke all on function public.validate_base_operation(uuid, text, text, jsonb, boolean)
  from public, anon, authenticated;

create or replace function public.validate_operation(
  p_shop uuid, p_role text, p_kind text, p_payload jsonb, p_approved boolean default false
)
returns text
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_allowed text[];
  v_extra text;
  v_code text;
  v_member uuid;
begin
  if p_kind is distinct from 'rebind_device' then
    return public.validate_base_operation(p_shop, p_role, p_kind, p_payload, p_approved);
  end if;

  case p_kind
    when 'rebind_device' then
      v_allowed := array['op_id', 'kind', 'performed_at', 'device_code', 'member_id'];
  end case;

  select string_agg(k, ',') into v_extra
  from jsonb_object_keys(p_payload) k
  where k <> all(v_allowed);
  if v_extra is not null then
    return 'bad_payload';
  end if;

  -- المالك بس: الجهاز بيغيّر صاحبه، وده قرار إداري مش تشغيل وردية.
  if p_role is distinct from 'owner' then
    return 'owner_only';
  end if;

  v_code := nullif(btrim(coalesce(p_payload->>'device_code', '')), '');
  if v_code is null or v_code !~ '^[A-Z][1-9][0-9]{0,2}$' then
    return 'bad_device_code';
  end if;
  if not exists (
    select 1 from public.devices d where d.shop_id = p_shop and d.code = v_code
  ) then
    return 'device_not_found';
  end if;

  begin
    v_member := (p_payload->>'member_id')::uuid;
  exception when others then
    return 'bad_payload';
  end;

  -- العضو الجديد لازم يكون نشط في نفس المحل. العضو القديم (المربوط حاليًا) مش
  -- شرط: إعادة الربط دي بالظبط بتصلح جهازًا عضوه اتشال.
  if not exists (
    select 1 from public.shop_members m
    where m.id = v_member and m.shop_id = p_shop
      and m.active and m.removed_at is null
  ) then
    return 'member_not_found';
  end if;

  return null;
end;
$$;

revoke all on function public.validate_operation(uuid, text, text, jsonb, boolean)
  from public, anon, authenticated;

-- الموزّع: نفس تفويض 0074، ومعاه فرع إعادة الربط.
create or replace function public.execute_operation(
  p_shop uuid, p_user uuid, p_role text, p_kind text, p_payload jsonb, p_op_id uuid
)
returns int
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_name text;
  v_after jsonb;
  v_device_id uuid;
  v_device_name text;
  v_member_name text;
begin
  if p_kind in ('open_sale', 'add_sale_line', 'update_sale_line', 'set_sale_customer',
                'finalize_sale', 'void_open_sale', 'take_over_open_sale', 'collect_debt',
                'adjust_customer_balance', 'set_sale_note', 'void_collection') then
    return public.execute_sale_operation(p_shop, p_user, p_role, p_kind, p_payload, p_op_id);
  end if;

  if p_kind = 'rebind_device' then
    select d.id, d.name into v_device_id, v_device_name
    from public.devices d
    where d.shop_id = p_shop and d.code = (p_payload->>'device_code');
    if v_device_id is null then
      raise exception 'execute_operation: جهاز مش موجود في المحل %', (p_payload->>'device_code');
    end if;
    update public.devices d
    set member_id = (p_payload->>'member_id')::uuid
    where d.id = v_device_id;
    select m.display_name into v_member_name
    from public.shop_members m where m.id = (p_payload->>'member_id')::uuid;
    insert into public.op_log (id, shop_id, at, "by", kind, ref_type, ref_id, summary, scope)
    values (gen_random_uuid(), p_shop, now(), p_user, p_kind, 'device', v_device_id,
            'ربط الجهاز ' || coalesce(v_device_name, '') || ' بـ' || coalesce(v_member_name, ''),
            'owner');
    return 1;
  end if;

  if p_kind = 'create_customer' then
    v_name := btrim(coalesce(p_payload->>'name', ''));
    insert into public.customers (id, shop_id, name, phone, note, credit_limit, active, created_by)
    values (
      p_op_id, p_shop, v_name,
      nullif(btrim(coalesce(p_payload->>'phone', '')), ''),
      nullif(btrim(coalesce(p_payload->>'note', '')), ''),
      null, true, p_user
    );
    v_after := public.customer_snapshot(p_op_id);
    perform public.write_entity_revision(p_shop, 'customer', p_op_id, null, v_after, p_kind,
                                         p_user, p_op_id);
    insert into public.op_log (id, shop_id, at, "by", kind, ref_type, ref_id, summary, scope)
    values (p_op_id, p_shop, now(), p_user, p_kind, 'customer', p_op_id,
            'عميل جديد: ' || (v_after->>'name'), 'shared');
    return 1;
  end if;

  return public.execute_base_operation(p_shop, p_user, p_role, p_kind, p_payload, p_op_id);
end;
$$;

revoke all on function public.execute_operation(uuid, uuid, text, text, jsonb, uuid) from public;
revoke all on function public.execute_operation(uuid, uuid, text, text, jsonb, uuid) from anon, authenticated;

-- ---------------------------------------------------------------------------
-- قرار المراجعة بيوصل الأجهزة لكل الأنواع، مش لأنواع البيع بس.
--
-- `decide_review` (0052) بيكتب `review_decisions` في مساره، لكن مسار الأنواع
-- الأساسية (create_customer وغيره) بيروح لنسخة 0031 اللي ما بتكتبش الصف — فالجهاز
-- بيفضل شايف العملية `review` للأبد، ولو كان عليها حجز، المحجوز وراها بيتحبس
-- (مراجعة ميوز جولة 12). الحل هنا تريجر على `review_queue`: أي تحوّل من
-- `pending` لقرار، من أي مسار (موافقة، رفض، cascade)، بيكتب صف القرار مرة واحدة.
--
-- `rev_after` لعمليات البيع = `sales.rev` بعد التنفيذ؛ لأنواع مالهاش فاتورة
-- بتفضل null (العمود nullable أصلًا في 0046).

create or replace function public.review_queue_decision_row()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_rev integer;
begin
  if new.status = old.status then
    return new;
  end if;
  if new.status not in ('approved', 'rejected') then
    return new;
  end if;

  if new.sale_id is not null then
    select s.rev into v_rev from public.sales s where s.id = new.sale_id;
  end if;

  insert into public.review_decisions
    (id, shop_id, op_id, decision, rev_after, decided_at, decided_by)
  values
    (gen_random_uuid(), new.shop_id, new.op_id, new.status, v_rev, now(), new.decided_by)
  on conflict (op_id) do nothing;

  return new;
end;
$$;

revoke all on function public.review_queue_decision_row() from public, anon, authenticated;

drop trigger if exists review_queue_decision_row on public.review_queue;
create trigger review_queue_decision_row
  after update on public.review_queue
  for each row execute function public.review_queue_decision_row();

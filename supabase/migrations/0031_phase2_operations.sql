-- المرحلة 2 (بند 1 و4): عقد العمليات وتنفيذه على السيرفر — الأصناف والأسعار والعملاء.
--
-- اللي في الملف ده:
--
-- (1) `entity_revisions.op_id`: صف المراجعة بقى مربوط بالعملية اللي عملته (بند 4:
--     «صف لكل صنف اتغير، مربوط بنفس op_id»). العمود مضاف هنا لأن 0001 معندهوش.
-- (2) دوال مساعدة صغيرة: `has_cashier_permission` و`product_unit_locked` و
--     `is_valid_piastres` و`product_snapshot` و`customer_snapshot` و
--     `write_entity_revision`. كلها بتحمل نفس قواعد التحقق والأثر عشان مفيش
--     نسختين من نفس الشرط.
-- (3) `validate_operation`: مصدر التحقق الوحيد لـ`apply_operation` و`decide_review`
--     (قرار 0029)، ومعاه العشرة أنواع الجديدة: الصلاحية، حدود الحمولة، ومفاتيح
--     الحمولة المغلقة (أي مفتاح زيادة = `bad_payload`).
-- (4) `execute_operation`: التنفيذ + الأثر لكل الأنواع (الإدارية والجديدة)، واللي
--     `apply_operation` و`decide_review` بينادوه الاتنين — بدل نسختين من نفس المنطق.
-- (5) `apply_operation`: نسخة 0029 + الأنواع الجديدة + تعارض السعر/حد الدين بيروح
--     `review` قبل أي كتابة (بند 2: الدفعة كلها بترجع، مفيش سعر كاذب).
-- (6) `decide_review`: نسخة 0029، بتفوّض التنفيذ لـ`execute_operation`.
--
-- القاعدة: مفيش تعديل على migration قديم، فالدوال معادة بالكامل هنا.

-- ---------- (1) ربط صف المراجعة بالعملية ----------
alter table public.entity_revisions add column if not exists op_id uuid;
create index if not exists entity_revisions_op_idx on public.entity_revisions (op_id);

-- ---------- (2) دوال مساعدة ----------

-- صلاحية كاشير: المالك عنده كل حاجة، والكاشير بياخدها من صف `cashier_permissions`
-- (الصلاحيات على مستوى المحل، زي 0011).
create or replace function public.has_cashier_permission(p_shop uuid, p_role text, p_action text)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select case
    when p_role = 'owner' then true
    when p_role is null or p_action is null then false
    else exists (
      select 1 from public.cashier_permissions p
      where p.shop_id = p_shop and p.action = p_action and p.allowed
    )
  end;
$$;

revoke all on function public.has_cashier_permission(uuid, text, text) from public;
revoke all on function public.has_cashier_permission(uuid, text, text) from anon, authenticated;

-- الوحدة بتتقفل لو الصنف دخل أي حركة (بند 1): بيع (حتى الملغي)، هدر، أو جرد.
-- `sale_lines` بيسجل الوحدة وقت البيع، فتغييرها بعد كده بيكسر المقارنة التاريخية.
create or replace function public.product_unit_locked(p_shop uuid, p_product uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.sale_lines l where l.shop_id = p_shop and l.product_id = p_product
  ) or exists (
    select 1 from public.waste_logs w where w.shop_id = p_shop and w.product_id = p_product
  ) or exists (
    select 1 from public.stock_count_lines c where c.shop_id = p_shop and c.product_id = p_product
  );
$$;

revoke all on function public.product_unit_locked(uuid, uuid) from public;
revoke all on function public.product_unit_locked(uuid, uuid) from anon, authenticated;

-- فلوس بالقروش: عدد صحيح غير سالب، بين حدين. الفحص على النص عشان `100.5` و`1e3`
-- و`"50"` ما يعدّوش، وعشان التحويل ما يرميش استثناء جوه التحقق.
create or replace function public.is_valid_piastres(p_value jsonb, p_min bigint, p_max bigint)
returns boolean
language sql
immutable
as $$
  select p_value is not null
    and jsonb_typeof(p_value) = 'number'
    and (p_value #>> '{}') ~ '^(0|[1-9][0-9]{0,14})$'
    and (p_value #>> '{}')::bigint between p_min and p_max;
$$;

revoke all on function public.is_valid_piastres(jsonb, bigint, bigint) from public;
revoke all on function public.is_valid_piastres(jsonb, bigint, bigint) from anon, authenticated;

-- نفس الفحص للقيم السالبة (الرصيد الافتتاحي ممكن يكون «ليه» مش «عليه»).
create or replace function public.is_valid_signed_piastres(p_value jsonb, p_max bigint)
returns boolean
language sql
immutable
as $$
  select p_value is not null
    and jsonb_typeof(p_value) = 'number'
    and (p_value #>> '{}') ~ '^(-?(0|[1-9][0-9]{0,14}))$'
    and (p_value #>> '{}')::bigint between -p_max and p_max;
$$;

revoke all on function public.is_valid_signed_piastres(jsonb, bigint) from public;
revoke all on function public.is_valid_signed_piastres(jsonb, bigint) from anon, authenticated;

-- لقطة الصنف زي ما بتتخزن في `entity_revisions` و`before_snapshot`.
create or replace function public.product_snapshot(p_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select jsonb_build_object(
    'name', p.name, 'unit', p.unit, 'price', p.price, 'sort', p.sort, 'active', p.active
  )
  from public.products p where p.id = p_id;
$$;

revoke all on function public.product_snapshot(uuid) from public;
revoke all on function public.product_snapshot(uuid) from anon, authenticated;

create or replace function public.customer_snapshot(p_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select jsonb_build_object(
    'name', c.name, 'phone', c.phone, 'note', c.note,
    'credit_limit', c.credit_limit, 'active', c.active
  )
  from public.customers c where c.id = p_id;
$$;

revoke all on function public.customer_snapshot(uuid) from public;
revoke all on function public.customer_snapshot(uuid) from anon, authenticated;

-- صف مراجعة واحد لكل تغيير، بـrev متسلسل لكل كيان تحت قفل استشاري (زي 0024)،
-- ومربوط بالعملية (`op_id`).
create or replace function public.write_entity_revision(
  p_shop uuid, p_type text, p_entity uuid, p_before jsonb, p_after jsonb,
  p_action text, p_user uuid, p_op uuid
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_rev int;
begin
  perform pg_advisory_xact_lock(hashtext('entity_rev:' || p_type || ':' || p_entity::text));
  select coalesce(max(r.rev), 0) + 1 into v_rev
  from public.entity_revisions r
  where r.entity_type = p_type and r.entity_id = p_entity;
  insert into public.entity_revisions
    (id, shop_id, entity_type, entity_id, rev, before_json, after_json, action, "by", at, op_id)
  values
    (gen_random_uuid(), p_shop, p_type, p_entity, v_rev, p_before, p_after, p_action, p_user, now(), p_op);
end;
$$;

revoke all on function public.write_entity_revision(uuid, text, uuid, jsonb, jsonb, text, uuid, uuid) from public;
revoke all on function public.write_entity_revision(uuid, text, uuid, jsonb, jsonb, text, uuid, uuid) from anon, authenticated;

-- ---------- (3) تحقق النوع: مصدر واحد لـapply_operation وdecide_review ----------
-- بيرجع `null` لو الحمولة سليمة، أو كود الرفض بنفس الاسم اللي العميل بيعرفه.
--
-- حدود الحمولة (بند 1):
-- - مفاتيح مغلقة لكل نوع: `op_id` و`kind` و`performed_at` + مفاتيح النوع، وأي
--   مفتاح زيادة = `bad_payload`.
-- - الفلوس بالقروش: السعر 1..10,000,000، حد الدين 0..100,000,000، الرصيد
--   الافتتاحي ±100,000,000 وغير صفر، والوحدة من kg/piece/head.
-- - السعر مش من النوع الصح أو بره المدى = `bad_price`، والشكل الغلط في أي حقل
--   تاني = `bad_payload`.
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
  v_product_id uuid;
  v_customer_id uuid;
  v_allowed_keys text[];
  v_extra text;
  v_items jsonb;
  v_item jsonb;
  v_total int;
  v_date date;
  v_phone text;
begin
  if p_kind is null then
    return 'missing_kind';
  end if;
  if p_kind not in (
    -- المرحلة 1 (إدارية)
    'set_cashier_permission', 'register_device', 'rename_device', 'update_setting',
    'set_member_log_access',
    -- المرحلة 2 (بند 1)
    'create_product', 'update_product', 'set_product_active', 'reorder_products', 'set_prices',
    'create_customer', 'update_customer', 'set_customer_active', 'set_credit_limit',
    'record_opening_balance'
  ) then
    return 'unknown_kind';
  end if;

  -- الصلاحيات والإعدادات وسجل العمليات والرصيد الافتتاحي للمالك بس.
  if p_kind in ('set_cashier_permission', 'update_setting', 'set_member_log_access',
                'record_opening_balance')
     and p_role is distinct from 'owner' then
    return 'owner_only';
  end if;

  -- الأنواع اللي بتفتح بصلاحية كاشير (بند 1): إدارة الأصناف مقفولة، الأسعار
  -- وإضافة العميل مفتوحين، وحد الدين مقفول افتراضيًا.
  if p_kind in ('create_product', 'update_product', 'set_product_active', 'reorder_products') then
    if not public.has_cashier_permission(p_shop, p_role, 'manage_products') then
      return 'permission_denied';
    end if;
  elsif p_kind = 'set_prices' then
    if not public.has_cashier_permission(p_shop, p_role, 'daily_prices') then
      return 'permission_denied';
    end if;
  elsif p_kind in ('create_customer', 'update_customer', 'set_customer_active') then
    if not public.has_cashier_permission(p_shop, p_role, 'add_customer') then
      return 'permission_denied';
    end if;
  elsif p_kind = 'set_credit_limit' then
    if not public.has_cashier_permission(p_shop, p_role, 'set_credit_limit') then
      return 'permission_denied';
    end if;
  end if;

  -- سقف الحمولة: 32KB (دفعة أسعار لـ200 صنف بتدخل فيه بمساحة).
  if octet_length(p_payload::text) > 32768 then
    return 'bad_payload';
  end if;

  -- `credit_limit` مش بييجي في إنشاء/تعديل العميل خالص (بند 1): ليه نوع لوحده.
  if p_kind in ('create_customer', 'update_customer') and p_payload ? 'credit_limit' then
    return 'credit_limit_not_allowed';
  end if;

  -- مفاتيح مغلقة: أي مفتاح مش في قايمة النوع = bad_payload.
  v_allowed_keys := array['op_id', 'kind', 'performed_at'] || case p_kind
    when 'create_product' then array['name', 'unit', 'price', 'sort']
    when 'update_product' then array['product_id', 'name', 'unit', 'sort']
    when 'set_product_active' then array['product_id', 'active']
    when 'reorder_products' then array['items']
    when 'set_prices' then array['items']
    when 'create_customer' then array['name', 'phone', 'note']
    when 'update_customer' then array['customer_id', 'name', 'phone', 'note']
    when 'set_customer_active' then array['customer_id', 'active']
    when 'set_credit_limit' then array['customer_id', 'credit_limit', 'base_credit_limit']
    when 'record_opening_balance' then array['customer_id', 'amount', 'business_date', 'note']
    when 'set_cashier_permission' then array['action', 'allowed']
    when 'set_member_log_access' then array['member_id', 'allowed']
    when 'register_device' then array['device_code', 'name']
    when 'rename_device' then array['device_code', 'name']
    when 'update_setting' then array['key', 'value']
  end;
  select string_agg(k, ',' order by k) into v_extra
  from jsonb_object_keys(p_payload) k
  where k <> all (v_allowed_keys);
  if v_extra is not null then
    return 'bad_payload';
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
    if not (p_payload ? 'allowed') or jsonb_typeof(p_payload->'allowed') <> 'boolean' then
      return 'bad_allowed';
    end if;
  elsif p_kind = 'set_member_log_access' then
    if not (p_payload ? 'allowed') or jsonb_typeof(p_payload->'allowed') <> 'boolean' then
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
    if v_code !~ '^[A-Z][1-9][0-9]{0,2}$' then
      return 'bad_device_code';
    end if;
    if char_length(btrim(v_name)) > 40 then
      return 'device_name_too_long';
    end if;
  elsif p_kind = 'update_setting' then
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

  -- ---------- المرحلة 2: الأصناف ----------
  if p_kind in ('create_product', 'update_product') then
    if p_kind = 'update_product' then
      begin
        v_product_id := (p_payload->>'product_id')::uuid;
      exception when others then
        v_product_id := null;
      end;
      if v_product_id is null or not exists (
        select 1 from public.products p where p.id = v_product_id and p.shop_id = p_shop
      ) then
        return 'bad_payload';
      end if;
      if not (p_payload ? 'name' or p_payload ? 'unit' or p_payload ? 'sort') then
        return 'bad_payload';
      end if;
    end if;
    -- المفتاح الغايب مش «قيمة غلط»: jsonb_typeof(NULL) بيرجع NULL فكل الفحوص
    -- اللي بعده بتعدي، والـINSERT بعدها بيرمي استثناء والعملية تتعلق في المراجعة
    -- بـserver_error (مراجعة ميوز 1، عالي-3).
    if p_kind = 'create_product' and not (p_payload ? 'name') then
      return 'bad_payload';
    end if;
    if p_payload ? 'name' then
      if jsonb_typeof(p_payload->'name') <> 'string'
         or char_length(btrim(p_payload->>'name')) = 0
         or char_length(btrim(p_payload->>'name')) > 80 then
        return 'bad_payload';
      end if;
    elsif p_kind = 'create_product' then
      return 'bad_payload';
    end if;
    if p_payload ? 'unit' then
      if p_payload->>'unit' is null or p_payload->>'unit' not in ('kg', 'piece', 'head') then
        return 'bad_payload';
      end if;
      -- الوحدة بتتقفل لو الصنف دخل أي حركة (بند 1)، حتى لو الفاتورة اتلغت.
      if p_kind = 'update_product'
         and exists (select 1 from public.products p
                     where p.id = v_product_id and p.unit is distinct from (p_payload->>'unit'))
         and public.product_unit_locked(p_shop, v_product_id) then
        return 'unit_locked';
      end if;
    elsif p_kind = 'create_product' then
      return 'bad_payload';
    end if;
    if p_payload ? 'price' then
      if not public.is_valid_piastres(p_payload->'price', 1, 10000000) then
        return 'bad_price';
      end if;
    end if;
    if p_payload ? 'sort' then
      if not public.is_valid_piastres(p_payload->'sort', 0, 9999) then
        return 'bad_payload';
      end if;
    end if;
  elsif p_kind = 'set_product_active' then
    begin
      v_product_id := (p_payload->>'product_id')::uuid;
    exception when others then
      v_product_id := null;
    end;
    if v_product_id is null or not exists (
      select 1 from public.products p where p.id = v_product_id and p.shop_id = p_shop
    ) then
      return 'bad_payload';
    end if;
    if not (p_payload ? 'active') or jsonb_typeof(p_payload->'active') <> 'boolean' then
      return 'bad_payload';
    end if;
  elsif p_kind = 'reorder_products' then
    v_items := p_payload->'items';
    if v_items is null or jsonb_typeof(v_items) <> 'array' then
      return 'bad_payload';
    end if;
    v_total := jsonb_array_length(v_items);
    if v_total < 1 or v_total > 200 then
      return 'bad_payload';
    end if;
    for v_item in select * from jsonb_array_elements(v_items) loop
      if jsonb_typeof(v_item) <> 'object'
         or (select count(*) from jsonb_object_keys(v_item)) <> 2
         or not (v_item ? 'product_id' and v_item ? 'sort') then
        return 'bad_payload';
      end if;
      begin
        v_product_id := (v_item->>'product_id')::uuid;
      exception when others then
        v_product_id := null;
      end;
      if v_product_id is null or not exists (
        select 1 from public.products p where p.id = v_product_id and p.shop_id = p_shop
      ) then
        return 'bad_payload';
      end if;
      if not public.is_valid_piastres(v_item->'sort', 0, 9999) then
        return 'bad_payload';
      end if;
    end loop;
  elsif p_kind = 'set_prices' then
    v_items := p_payload->'items';
    if v_items is null or jsonb_typeof(v_items) <> 'array' then
      return 'bad_payload';
    end if;
    v_total := jsonb_array_length(v_items);
    if v_total < 1 or v_total > 200 then
      return 'bad_payload';
    end if;
    for v_item in select * from jsonb_array_elements(v_items) loop
      -- مفاتيح الصنف في الدفعة: المنتج والسعر الجديد والسعر اللي الجهاز شافه بس.
      if jsonb_typeof(v_item) <> 'object'
         or (select count(*) from jsonb_object_keys(v_item)) <> 3
         or not (v_item ? 'product_id' and v_item ? 'price' and v_item ? 'base_price') then
        return 'bad_payload';
      end if;
      begin
        v_product_id := (v_item->>'product_id')::uuid;
      exception when others then
        v_product_id := null;
      end;
      if v_product_id is null or not exists (
        select 1 from public.products p where p.id = v_product_id and p.shop_id = p_shop
      ) then
        return 'bad_payload';
      end if;
      if not public.is_valid_piastres(v_item->'price', 1, 10000000) then
        return 'bad_price';
      end if;
      -- base_price = السعر اللي الجهاز شافه (0 = صنف لسه من غير سعر).
      if not public.is_valid_piastres(v_item->'base_price', 0, 10000000) then
        return 'bad_payload';
      end if;
    end loop;
  elsif p_kind = 'create_customer' then
    if not (p_payload ? 'name') or jsonb_typeof(p_payload->'name') <> 'string'
       or char_length(btrim(p_payload->>'name')) = 0
       or char_length(btrim(p_payload->>'name')) > 80 then
      return 'bad_payload';
    end if;
    if p_payload ? 'phone' and jsonb_typeof(p_payload->'phone') <> 'null' then
      v_phone := btrim(p_payload->>'phone');
      if v_phone is null or char_length(v_phone) < 3 or char_length(v_phone) > 32
         or v_phone !~ '^[0-9+][0-9 +()-]*$' then
        return 'bad_payload';
      end if;
    end if;
    if p_payload ? 'note' and jsonb_typeof(p_payload->'note') <> 'null'
       and char_length(btrim(p_payload->>'note')) > 500 then
      return 'bad_payload';
    end if;
  elsif p_kind = 'update_customer' then
    begin
      v_customer_id := (p_payload->>'customer_id')::uuid;
    exception when others then
      v_customer_id := null;
    end;
    if v_customer_id is null or not exists (
      select 1 from public.customers c where c.id = v_customer_id and c.shop_id = p_shop
    ) then
      return 'bad_payload';
    end if;
    if not (p_payload ? 'name' or p_payload ? 'phone' or p_payload ? 'note') then
      return 'bad_payload';
    end if;
    -- الاسم مش بيقبل null (عمود not null)؛ الهاتف والملاحظة null معناه «اشيلها».
    if p_payload ? 'name' then
      if jsonb_typeof(p_payload->'name') <> 'string'
         or char_length(btrim(p_payload->>'name')) = 0
         or char_length(btrim(p_payload->>'name')) > 80 then
        return 'bad_payload';
      end if;
    end if;
    if p_payload ? 'phone' and jsonb_typeof(p_payload->'phone') <> 'null' then
      v_phone := btrim(p_payload->>'phone');
      if v_phone is null or char_length(v_phone) < 3 or char_length(v_phone) > 32
         or v_phone !~ '^[0-9+][0-9 +()-]*$' then
        return 'bad_payload';
      end if;
    end if;
    if p_payload ? 'note' and jsonb_typeof(p_payload->'note') <> 'null'
       and char_length(btrim(p_payload->>'note')) > 500 then
      return 'bad_payload';
    end if;
  elsif p_kind = 'set_customer_active' then
    begin
      v_customer_id := (p_payload->>'customer_id')::uuid;
    exception when others then
      v_customer_id := null;
    end;
    if v_customer_id is null or not exists (
      select 1 from public.customers c where c.id = v_customer_id and c.shop_id = p_shop
    ) then
      return 'bad_payload';
    end if;
    if not (p_payload ? 'active') or jsonb_typeof(p_payload->'active') <> 'boolean' then
      return 'bad_payload';
    end if;
  elsif p_kind = 'set_credit_limit' then
    begin
      v_customer_id := (p_payload->>'customer_id')::uuid;
    exception when others then
      v_customer_id := null;
    end;
    if v_customer_id is null or not exists (
      select 1 from public.customers c where c.id = v_customer_id and c.shop_id = p_shop
    ) then
      return 'bad_payload';
    end if;
    -- الحد الحالي إلزامي صراحةً: غياب أي من المفتاحين = bad_payload، والقيمة
    -- null معناها «شيل الحد» و0 معناها «تنبيه من أول جنيه» (بند 1).
    if not (p_payload ? 'credit_limit' and p_payload ? 'base_credit_limit') then
      return 'bad_payload';
    end if;
    if jsonb_typeof(p_payload->'credit_limit') <> 'null'
       and not public.is_valid_piastres(p_payload->'credit_limit', 0, 100000000) then
      return 'bad_payload';
    end if;
    if jsonb_typeof(p_payload->'base_credit_limit') <> 'null'
       and not public.is_valid_piastres(p_payload->'base_credit_limit', 0, 100000000) then
      return 'bad_payload';
    end if;
  elsif p_kind = 'record_opening_balance' then
    begin
      v_customer_id := (p_payload->>'customer_id')::uuid;
    exception when others then
      v_customer_id := null;
    end;
    if v_customer_id is null or not exists (
      select 1 from public.customers c where c.id = v_customer_id and c.shop_id = p_shop
    ) then
      return 'bad_payload';
    end if;
    -- قيد افتتاحي واحد لكل عميل: التاني بيضاعف الدين بصمت.
    if exists (
      select 1 from public.customer_ledger l
      where l.customer_id = v_customer_id and l.reason = 'opening_balance'
    ) then
      return 'opening_balance_exists';
    end if;
    if not public.is_valid_signed_piastres(p_payload->'amount', 100000000) then
      return 'bad_payload';
    end if;
    -- صفر مرفوض: قيد افتتاحي بقيمة صفر مش قيد. الفحص منفصل عشان التحويل
    -- ما يتمش على قيمة مش رقم (الـOR في SQL مش مضمون الترتيب).
    if (p_payload->>'amount')::bigint = 0 then
      return 'bad_payload';
    end if;
    if p_payload ? 'business_date' then
      if jsonb_typeof(p_payload->'business_date') <> 'string'
         or (p_payload->>'business_date') !~ '^\d{4}-\d{2}-\d{2}$' then
        return 'bad_payload';
      end if;
      begin
        v_date := (p_payload->>'business_date')::date;
      exception when others then
        return 'bad_payload';
      end;
    end if;
    if p_payload ? 'note' and jsonb_typeof(p_payload->'note') <> 'null'
       and char_length(btrim(p_payload->>'note')) > 500 then
      return 'bad_payload';
    end if;
  end if;

  return null;
end;
$$;

revoke all on function public.validate_operation(uuid, text, text, jsonb) from public;
revoke all on function public.validate_operation(uuid, text, text, jsonb) from anon, authenticated;

-- نطاق السجل لكل كود رفض: الأسعار والأجهزة مشتركة (الكاشير بيعملها)، والباقي للمالك.
create or replace function public.operation_reason_scope(p_reason text)
returns text
language sql
immutable
as $$
  select case
    when p_reason in ('bad_device', 'bad_device_code', 'device_name_too_long',
                      'device_code_taken', 'device_not_found',
                      'bad_price', 'price_conflict') then 'shared'
    else 'owner'
  end;
$$;

revoke all on function public.operation_reason_scope(text) from public;
revoke all on function public.operation_reason_scope(text) from anon, authenticated;

-- ---------- (4) التنفيذ + الأثر: مصدر واحد لكل الأنواع ----------
-- بيرجع عدد الصفوف اللي اتكتبت فعلًا. للأنواع الفردية لازم يبقى 1، وللدفعات
-- (set_prices / reorder_products) ممكن يبقى 0 لو مفيش قيمة اتغيرت — والدفعة
-- بتتسجل في `op_log` في الحالتين.
create or replace function public.execute_operation(
  p_shop uuid, p_user uuid, p_role text, p_kind text, p_payload jsonb, p_op_id uuid
)
returns int
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_rows int := 0;
  v_changed int := 0;
  v_total int := 0;
  v_entity uuid;
  v_before jsonb;
  v_after jsonb;
  v_summary text;
  v_scope text;
  v_ref_type text;
  v_ref_id uuid;
  v_flags jsonb := '{}'::jsonb;
  v_items jsonb;
  v_item jsonb;
  v_out jsonb := '[]'::jsonb;
  v_allowed boolean;
  v_member_id uuid;
  v_member public.shop_members%rowtype;
  v_product public.products%rowtype;
  v_customer public.customers%rowtype;
  v_ledger_id uuid;
  v_amount int;
  v_price int;
  v_sort int;
  v_action text := p_payload->>'action';
  v_key text := p_payload->>'key';
  v_code text := p_payload->>'device_code';
  v_name text := p_payload->>'name';
begin
  -- أنواع المرحلة 2 بتلمس كتالوج المحل: قفل واحد للمحل بيمنع تعارضين متزامنين
  -- على نفس الأسعار/الترتيب. القفل قبل أقفال الكيانات عشان الترتيب ثابت.
  if p_kind in ('create_product', 'update_product', 'set_product_active', 'reorder_products',
                'set_prices', 'create_customer', 'update_customer', 'set_customer_active',
                'set_credit_limit', 'record_opening_balance') then
    perform pg_advisory_xact_lock(hashtext('catalog:' || p_shop::text));
  end if;

  -- ---------- الأنواع الإدارية (المرحلة 1) ----------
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
    v_ref_type := p_kind;
    v_ref_id := p_op_id;
    v_scope := 'owner';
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
    v_ref_type := p_kind;
    v_ref_id := p_op_id;
    v_scope := 'owner';
  elsif p_kind = 'register_device' then
    insert into public.devices (id, shop_id, code, name, created_by)
    values (gen_random_uuid(), p_shop, v_code, btrim(v_name), p_user)
    on conflict (shop_id, code) do nothing
    returning id into v_entity;
    get diagnostics v_rows = row_count;
    v_summary := 'تسجيل جهاز ' || v_code || ': ' || btrim(v_name);
    v_ref_type := p_kind;
    v_ref_id := p_op_id;
    v_scope := 'shared';
  elsif p_kind = 'rename_device' then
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
    v_ref_type := p_kind;
    v_ref_id := p_op_id;
    v_scope := 'shared';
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
    v_ref_type := p_kind;
    v_ref_id := p_op_id;
    v_scope := 'owner';
  end if;

  -- أثر الإعدادات والأجهزة (خطة 5.1) — زي 0029 بالحرف، ومعاه op_id.
  if p_kind in ('register_device', 'rename_device', 'update_setting') and v_rows = 1 then
    if v_entity is null then
      select d.id into v_entity from public.devices d
      where d.shop_id = p_shop and d.code = v_code;
    end if;
    perform public.write_entity_revision(
      p_shop,
      case when p_kind = 'update_setting' then 'setting' else 'device' end,
      v_entity, v_before,
      jsonb_build_object('kind', p_kind, 'code', v_code, 'key', v_key,
                         'name', btrim(v_name), 'value', p_payload->'value'),
      p_kind, p_user, p_op_id
    );
  end if;

  -- ---------- المرحلة 2: الأصناف ----------
  if p_kind = 'create_product' then
    insert into public.products (id, shop_id, name, unit, price, sort, active, created_by)
    values (
      gen_random_uuid(), p_shop, btrim(v_name), p_payload->>'unit',
      coalesce((p_payload->>'price')::int, 0),
      -- من غير ترتيب صريح: الصنف الجديد بيقف آخر القايمة.
      coalesce((p_payload->>'sort')::int,
               (select coalesce(max(p.sort), 0) + 1 from public.products p where p.shop_id = p_shop)),
      true, p_user
    )
    returning id into v_entity;
    get diagnostics v_rows = row_count;
    v_after := public.product_snapshot(v_entity);
    perform public.write_entity_revision(p_shop, 'product', v_entity, null, v_after, p_kind, p_user, p_op_id);
    v_summary := 'صنف جديد: ' || (v_after->>'name') || ' (' || (v_after->>'unit') || ')';
    v_ref_type := 'product';
    v_ref_id := v_entity;
    v_scope := 'owner';
  elsif p_kind = 'update_product' then
    v_entity := (p_payload->>'product_id')::uuid;
    v_before := public.product_snapshot(v_entity);
    update public.products p
    set name = coalesce(btrim(v_name), p.name),
        unit = coalesce(p_payload->>'unit', p.unit),
        sort = coalesce((p_payload->>'sort')::int, p.sort)
    where p.id = v_entity and p.shop_id = p_shop;
    get diagnostics v_rows = row_count;
    v_after := public.product_snapshot(v_entity);
    if v_before is distinct from v_after then
      perform public.write_entity_revision(p_shop, 'product', v_entity, v_before, v_after, p_kind, p_user, p_op_id);
    end if;
    v_summary := 'تعديل صنف: ' || (v_after->>'name');
    v_ref_type := 'product';
    v_ref_id := v_entity;
    v_scope := 'owner';
  elsif p_kind = 'set_product_active' then
    v_entity := (p_payload->>'product_id')::uuid;
    v_before := public.product_snapshot(v_entity);
    update public.products p
    set active = (p_payload->'active')::boolean
    where p.id = v_entity and p.shop_id = p_shop;
    get diagnostics v_rows = row_count;
    v_after := public.product_snapshot(v_entity);
    if v_before is distinct from v_after then
      perform public.write_entity_revision(p_shop, 'product', v_entity, v_before, v_after, p_kind, p_user, p_op_id);
    end if;
    v_summary := case when (v_after->>'active') = 'true' then 'تفعيل صنف: ' else 'إيقاف صنف: ' end
                 || (v_after->>'name');
    v_ref_type := 'product';
    v_ref_id := v_entity;
    v_scope := 'owner';
  elsif p_kind = 'reorder_products' then
    v_items := p_payload->'items';
    v_total := jsonb_array_length(v_items);
    for v_item in select * from jsonb_array_elements(v_items) loop
      v_entity := (v_item->>'product_id')::uuid;
      v_sort := (v_item->>'sort')::int;
      v_before := public.product_snapshot(v_entity);
      update public.products p set sort = v_sort where p.id = v_entity and p.shop_id = p_shop;
      get diagnostics v_rows = row_count;
      if v_rows <> 1 then
        raise exception 'execute_operation: صنف مش موجود في المحل %', v_entity;
      end if;
      v_after := public.product_snapshot(v_entity);
      if v_before is distinct from v_after then
        v_changed := v_changed + 1;
        perform public.write_entity_revision(p_shop, 'product', v_entity, v_before, v_after, p_kind, p_user, p_op_id);
        v_out := v_out || jsonb_build_object(
          'product_id', v_entity, 'name', v_after->>'name',
          'sort_before', (v_before->>'sort')::int, 'sort_after', v_sort
        );
      end if;
    end loop;
    v_rows := v_changed;
    v_flags := jsonb_build_object('items', v_out, 'count', v_total, 'changed', v_changed);
    v_summary := 'ترتيب الأصناف: ' || v_changed::text || ' من ' || v_total::text;
    v_ref_type := 'reorder_products';
    v_ref_id := p_op_id;
    v_scope := 'owner';
  elsif p_kind = 'set_prices' then
    v_items := p_payload->'items';
    v_total := jsonb_array_length(v_items);
    for v_item in select * from jsonb_array_elements(v_items) loop
      v_entity := (v_item->>'product_id')::uuid;
      v_price := (v_item->>'price')::int;
      select * into v_product from public.products p where p.id = v_entity and p.shop_id = p_shop;
      if v_product.id is null then
        raise exception 'execute_operation: صنف مش موجود في المحل %', v_entity;
      end if;
      if v_product.price is distinct from v_price then
        v_before := public.product_snapshot(v_entity);
        update public.products p set price = v_price where p.id = v_entity and p.shop_id = p_shop;
        v_after := public.product_snapshot(v_entity);
        v_changed := v_changed + 1;
        perform public.write_entity_revision(p_shop, 'product', v_entity, v_before, v_after, p_kind, p_user, p_op_id);
        v_out := v_out || jsonb_build_object(
          'product_id', v_entity, 'name', v_product.name, 'unit', v_product.unit,
          'old_price', v_product.price, 'new_price', v_price
        );
      end if;
    end loop;
    v_rows := v_changed;
    -- صف سجل واحد للدفعة (بند 4)، والتفاصيل في flags.items.
    v_flags := jsonb_build_object('items', v_out, 'count', v_total, 'changed', v_changed);
    v_summary := 'أسعار اليوم: ' || v_changed::text || ' من ' || v_total::text || ' صنف';
    v_ref_type := 'set_prices';
    v_ref_id := p_op_id;
    v_scope := 'shared';
  end if;

  -- ---------- المرحلة 2: العملاء ----------
  if p_kind = 'create_customer' then
    insert into public.customers (id, shop_id, name, phone, note, credit_limit, active, created_by)
    values (
      gen_random_uuid(), p_shop, btrim(v_name),
      nullif(btrim(coalesce(p_payload->>'phone', '')), ''),
      nullif(btrim(coalesce(p_payload->>'note', '')), ''),
      null, true, p_user
    )
    returning id into v_entity;
    get diagnostics v_rows = row_count;
    v_after := public.customer_snapshot(v_entity);
    perform public.write_entity_revision(p_shop, 'customer', v_entity, null, v_after, p_kind, p_user, p_op_id);
    v_summary := 'عميل جديد: ' || (v_after->>'name');
    v_ref_type := 'customer';
    v_ref_id := v_entity;
    v_scope := 'shared';
  elsif p_kind = 'update_customer' then
    v_entity := (p_payload->>'customer_id')::uuid;
    v_before := public.customer_snapshot(v_entity);
    -- المفتاح الغايب = «سيب القيمة»، والمفتاح اللي قيمته null = «اشيلها».
    update public.customers c
    set name = coalesce(btrim(v_name), c.name),
        phone = case when p_payload ? 'phone'
                     then nullif(btrim(coalesce(p_payload->>'phone', '')), '') else c.phone end,
        note = case when p_payload ? 'note'
                    then nullif(btrim(coalesce(p_payload->>'note', '')), '') else c.note end
    where c.id = v_entity and c.shop_id = p_shop;
    get diagnostics v_rows = row_count;
    v_after := public.customer_snapshot(v_entity);
    if v_before is distinct from v_after then
      perform public.write_entity_revision(p_shop, 'customer', v_entity, v_before, v_after, p_kind, p_user, p_op_id);
    end if;
    v_summary := 'تعديل عميل: ' || (v_after->>'name');
    v_ref_type := 'customer';
    v_ref_id := v_entity;
    v_scope := 'shared';
  elsif p_kind = 'set_customer_active' then
    v_entity := (p_payload->>'customer_id')::uuid;
    v_before := public.customer_snapshot(v_entity);
    update public.customers c
    set active = (p_payload->'active')::boolean
    where c.id = v_entity and c.shop_id = p_shop;
    get diagnostics v_rows = row_count;
    v_after := public.customer_snapshot(v_entity);
    if v_before is distinct from v_after then
      perform public.write_entity_revision(p_shop, 'customer', v_entity, v_before, v_after, p_kind, p_user, p_op_id);
    end if;
    v_summary := case when (v_after->>'active') = 'true' then 'تفعيل عميل: ' else 'إيقاف عميل: ' end
                 || (v_after->>'name');
    v_ref_type := 'customer';
    v_ref_id := v_entity;
    v_scope := 'shared';
  elsif p_kind = 'set_credit_limit' then
    v_entity := (p_payload->>'customer_id')::uuid;
    v_before := public.customer_snapshot(v_entity);
    update public.customers c
    set credit_limit = case when jsonb_typeof(p_payload->'credit_limit') = 'null'
                            then null else (p_payload->>'credit_limit')::int end
    where c.id = v_entity and c.shop_id = p_shop;
    get diagnostics v_rows = row_count;
    v_after := public.customer_snapshot(v_entity);
    if v_before is distinct from v_after then
      perform public.write_entity_revision(p_shop, 'customer', v_entity, v_before, v_after, p_kind, p_user, p_op_id);
    end if;
    v_summary := 'حد الدين: ' || (v_after->>'name') || ' = '
                 || coalesce(v_after->>'credit_limit', 'بلا حد');
    v_ref_type := 'customer';
    v_ref_id := v_entity;
    v_scope := 'owner';
  elsif p_kind = 'record_opening_balance' then
    v_entity := (p_payload->>'customer_id')::uuid;
    v_amount := (p_payload->>'amount')::int;
    v_ledger_id := gen_random_uuid();
    insert into public.customer_ledger
      (id, shop_id, customer_id, amount, reason, ref_id, business_date, at, note, created_by)
    values (
      v_ledger_id, p_shop, v_entity, v_amount, 'opening_balance', p_op_id,
      coalesce((p_payload->>'business_date')::date,
               (public.safe_timestamptz(p_payload->>'performed_at'))::date),
      public.safe_timestamptz(p_payload->>'performed_at'),
      nullif(btrim(coalesce(p_payload->>'note', '')), ''), p_user
    );
    get diagnostics v_rows = row_count;
    v_after := jsonb_build_object(
      'amount', v_amount, 'reason', 'opening_balance',
      'business_date', (select l.business_date from public.customer_ledger l where l.id = v_ledger_id)
    );
    perform public.write_entity_revision(
      p_shop, 'customer_ledger', v_ledger_id, null, v_after, p_kind, p_user, p_op_id
    );
    select * into v_customer from public.customers c where c.id = v_entity;
    v_flags := jsonb_build_object(
      'ledger_id', v_ledger_id, 'amount', v_amount,
      'balance_after', (
        select coalesce(sum(l.amount), 0) from public.customer_ledger l where l.customer_id = v_entity
      )
    );
    v_summary := 'رصيد افتتاحي: ' || v_customer.name || ' = ' || v_amount::text;
    v_ref_type := 'customer';
    v_ref_id := v_entity;
    v_scope := 'owner';
  end if;

  -- مفيش صف اتكتب في نوع مفرد: مفيش أثر يتسجل، والقرار بيتصرف في المستدعي (زي 0029).
  if v_rows <> 1 and p_kind not in ('set_prices', 'reorder_products') then
    return v_rows;
  end if;

  insert into public.op_log (id, shop_id, at, "by", kind, ref_type, ref_id, summary, scope, flags)
  values (p_op_id, p_shop, now(), p_user, p_kind, v_ref_type, v_ref_id, v_summary, v_scope, v_flags);

  return v_rows;
end;
$$;

revoke all on function public.execute_operation(uuid, uuid, text, text, jsonb, uuid) from public;
revoke all on function public.execute_operation(uuid, uuid, text, text, jsonb, uuid) from anon, authenticated;

-- `execute_admin_operation` فضل موجود كواجهة قديمة (0029) وبيعمل نفس الحاجة.
create or replace function public.execute_admin_operation(
  p_shop uuid, p_user uuid, p_role text, p_kind text, p_payload jsonb, p_op_id uuid
)
returns int
language sql
security definer
set search_path = public, pg_temp
as $$
  select public.execute_operation(p_shop, p_user, p_role, p_kind, p_payload, p_op_id);
$$;

revoke all on function public.execute_admin_operation(uuid, uuid, text, text, jsonb, uuid) from public;
revoke all on function public.execute_admin_operation(uuid, uuid, text, text, jsonb, uuid) from anon, authenticated;

-- ---------- (5) apply_operation: نسخة 0029 + الأنواع الجديدة + التعارض ----------

-- صف مراجعة واحد + الحالة `review` في `applied_ops`، من مكان واحد.
create or replace function public.enqueue_review(
  p_shop uuid, p_user uuid, p_op uuid, p_kind text, p_payload jsonb, p_before jsonb, p_reason text
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  update public.applied_ops set status = 'review' where id = p_op;
  insert into public.review_queue
    (id, shop_id, op_id, kind, payload, before_snapshot, base_rev, "by",
     performed_at, received_at, reason, status)
  values
    (gen_random_uuid(), p_shop, p_op, coalesce(p_kind, 'unknown'), p_payload, p_before, null, p_user,
     public.safe_timestamptz(p_payload->>'performed_at'), now(), p_reason, 'pending')
  on conflict (op_id) do nothing;
end;
$$;

revoke all on function public.enqueue_review(uuid, uuid, uuid, text, jsonb, jsonb, text) from public;
revoke all on function public.enqueue_review(uuid, uuid, uuid, text, jsonb, jsonb, text) from anon, authenticated;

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
  v_current jsonb;
  v_conflict jsonb;
  v_customer public.customers%rowtype;
  v_stored_status text;
  v_reason text;
  v_batch boolean;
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
  -- العملية بترجع الحالة المخزنة (applied/rejected/review) بدل ما تكرر السجل.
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
    -- عضو موقوف أو مشال: العملية بتتحفظ في review_queue بدل ما تترمي.
    select m.shop_id into v_shop
    from public.shop_members m
    where m.user_id = v_user
    order by (m.removed_at is null) desc, m.active desc
    limit 1;
    if v_shop is null then
      update public.applied_ops set status = 'rejected' where id = v_op_id;
      return jsonb_build_object('status', 'rejected', 'reason', 'no_membership');
    end if;
    -- تحقق وسقف قبل الطابور: النوع لازم يكون معروف، والحمولة في حدود 32KB
    -- (نفس سقف المرحلة 2 — دفعة أسعار لـ200 صنف بتدخل فيه).
    if coalesce(payload->>'kind', '') not in (
         'set_cashier_permission', 'register_device', 'rename_device', 'update_setting',
         'set_member_log_access',
         'create_product', 'update_product', 'set_product_active', 'reorder_products', 'set_prices',
         'create_customer', 'update_customer', 'set_customer_active', 'set_credit_limit',
         'record_opening_balance'
       )
       or octet_length(payload::text) > 32768 then
      perform public.mark_rejected(v_shop, v_user, v_op_id, coalesce(payload->>'kind', 'unknown'),
                                  'bad_payload', 'owner');
      return jsonb_build_object('status', 'rejected', 'reason', 'bad_payload', 'op_id', v_op_id);
    end if;
    perform pg_advisory_xact_lock(hashtext('member_inactive_queue:' || v_user::text));
    if (
      select count(*) from public.review_queue q
      where q."by" = v_user and q.reason = 'member_inactive' and q.status = 'pending'
    ) >= 20 then
      perform public.mark_rejected(v_shop, v_user, v_op_id, coalesce(payload->>'kind', 'unknown'),
                                  'queue_full', 'owner');
      return jsonb_build_object('status', 'rejected', 'reason', 'queue_full', 'op_id', v_op_id);
    end if;
    perform public.enqueue_review(v_shop, v_user, v_op_id, coalesce(payload->>'kind', 'unknown'),
                                 payload, null, 'member_inactive');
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
  if v_kind not in (
    'set_cashier_permission', 'register_device', 'rename_device', 'update_setting',
    'set_member_log_access',
    'create_product', 'update_product', 'set_product_active', 'reorder_products', 'set_prices',
    'create_customer', 'update_customer', 'set_customer_active', 'set_credit_limit',
    'record_opening_balance'
  ) then
    perform public.mark_rejected(v_shop, v_user, v_op_id, v_kind, 'unknown_kind', 'owner');
    return jsonb_build_object('status', 'rejected', 'reason', 'unknown_kind');
  end if;

  -- قفل الكتالوج قبل التحقق مش بعده (مراجعة ميوز 1، حرج-3). التحقق بيقرا
  -- الحالة: وجود قيد افتتاحي، وسعر الصنف الحالي في `set_prices`، وحد الدين في
  -- `set_credit_limit`. لو القراءة حصلت برّه القفل، عمليتين متزامنتين بيعدّوا
  -- الفحص سوا: قيدا رصيد افتتاحي (دين مضاعف) أو سعر بيدوس سعر من غير
  -- `price_conflict`. القفل متداخل آمن، فـ`execute_operation` بيكمّل بنفس القفل.
  if v_kind in ('create_product', 'update_product', 'set_product_active', 'reorder_products',
                'set_prices', 'create_customer', 'update_customer', 'set_customer_active',
                'set_credit_limit', 'record_opening_balance') then
    perform pg_advisory_xact_lock(hashtext('catalog:' || v_shop::text));
  end if;

  -- نفس التحقق اللي decide_review بيستخدمه عند الموافقة (0029): مصدر واحد.
  v_reason := public.validate_operation(v_shop, v_role, v_kind, payload);
  if v_reason is not null then
    -- صلاحية اتقفلت والكاشير أوفلاين: دي حالة محتاجة قرار المالك مش رفض نهائي
    -- (خطة 7.4 وبند 9). العملية بتروح المراجعة، والموافقة بتتنفّذ بصلاحية
    -- المالك — الموافقة نفسها هي المنح.
    if v_reason = 'permission_denied' then
      perform public.enqueue_review(v_shop, v_user, v_op_id, v_kind, payload, null,
                                   'permission_pending');
      return jsonb_build_object('status', 'review', 'reason', 'permission_pending',
                                'op_id', v_op_id);
    end if;
    perform public.mark_rejected(v_shop, v_user, v_op_id, v_kind, v_reason,
                                public.operation_reason_scope(v_reason));
    return jsonb_build_object('status', 'rejected', 'reason', v_reason);
  end if;

  v_batch := v_kind in ('set_prices', 'reorder_products');

  -- تعارض الأسعار (بند 2 و6): أي صنف سعره الحالي مش اللي الجهاز شافه = الدفعة
  -- كلها بترجع للمراجعة، ومفيش سعر بيتكتب. الرد بيرجّع `current` عشان المصالحة
  -- على الجهاز ترجّع القيمة الصح فورًا.
  if v_kind = 'set_prices' then
    select jsonb_build_object('items', coalesce(jsonb_agg(jsonb_build_object(
             'product_id', p.id, 'name', p.name, 'unit', p.unit, 'price', p.price)
             order by p.name), '[]'::jsonb))
      into v_current
    from public.products p
    where p.shop_id = v_shop
      and p.id in (select (i->>'product_id')::uuid from jsonb_array_elements(payload->'items') i);
    select jsonb_agg(jsonb_build_object(
             'product_id', i->>'product_id',
             'base_price', i->'base_price',
             'price', i->'price'
           ) order by i->>'product_id')
      into v_conflict
    from jsonb_array_elements(payload->'items') i
    join public.products p on p.id = (i->>'product_id')::uuid and p.shop_id = v_shop
    where p.price is distinct from (i->>'base_price')::int;
    if v_conflict is not null then
      perform public.enqueue_review(v_shop, v_user, v_op_id, v_kind, payload, v_current, 'price_conflict');
      return jsonb_build_object(
        'status', 'review', 'reason', 'price_conflict', 'op_id', v_op_id,
        'conflicts', v_conflict, 'current', v_current
      );
    end if;
  elsif v_kind = 'set_credit_limit' then
    -- نفس فكرة الأسعار لحد الدين، بـIS DISTINCT FROM عشان null («بلا حد») و0
    -- («تنبيه من أول جنيه») ما يتلخبطوش (بند 1).
    select * into v_customer
    from public.customers c
    where c.id = (payload->>'customer_id')::uuid and c.shop_id = v_shop;
    if v_customer.credit_limit is distinct from (
      case when jsonb_typeof(payload->'base_credit_limit') = 'null'
           then null else (payload->>'base_credit_limit')::int end
    ) then
      perform public.enqueue_review(
        v_shop, v_user, v_op_id, v_kind, payload,
        jsonb_build_object('customer_id', v_customer.id, 'name', v_customer.name,
                           'credit_limit', v_customer.credit_limit),
        'credit_limit_conflict'
      );
      return jsonb_build_object(
        'status', 'review', 'reason', 'credit_limit_conflict', 'op_id', v_op_id,
        'current', jsonb_build_object('credit_limit', v_customer.credit_limit)
      );
    end if;
  end if;

  begin
    v_rows := public.execute_operation(v_shop, v_user, v_role, v_kind, payload, v_op_id);

    -- التحقق الحقيقي: صف اتكتب فعلًا في الجدول الهدف.
    if not v_batch and v_rows <> 1 then
      if v_kind = 'register_device' then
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
  exception when others then
    -- مفيش عملية تضيع: بتتحفظ كاملة في المراجعة وحالتها تتحول review.
    perform public.enqueue_review(v_shop, v_user, v_op_id, v_kind, payload, null, sqlerrm);
    return jsonb_build_object('status', 'review', 'reason', 'server_error', 'op_id', v_op_id);
  end;

  return jsonb_build_object('status', 'applied', 'op_id', v_op_id, 'rows', v_rows);
end;
$$;

revoke all on function public.apply_operation(jsonb) from public;
revoke all on function public.apply_operation(jsonb) from anon;
grant execute on function public.apply_operation(jsonb) to authenticated;

-- ---------- (6) decide_review: نفس 0029، والتنفيذ بقى execute_operation ----------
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
    -- نفس ترتيب `apply_operation`: القفل قبل التحقق، عشان الموافقة ما تعديش
    -- فحص تعارض/قيد افتتاحي على حالة بتتغيّر في نفس اللحظة.
    if v_row.kind in ('create_product', 'update_product', 'set_product_active',
                      'reorder_products', 'set_prices', 'create_customer', 'update_customer',
                      'set_customer_active', 'set_credit_limit', 'record_opening_balance') then
      perform pg_advisory_xact_lock(hashtext('catalog:' || v_shop::text));
    end if;
    -- مراجعة سببها صلاحية مقفولة: الموافقة هي المنح، فالتحقق بيتم بصلاحية
    -- المالك بدل دور صاحب الطلب — وإلا الموافقة نفسها بترجع permission_denied
    -- والمراجعة مستحيل تنجح (مراجعة ميوز 1، عالي-2).
    v_reason := public.validate_operation(
      v_shop,
      case when v_row.reason = 'permission_pending' then 'owner' else v_performer_role end,
      v_row.kind,
      v_row.payload
    );
    if v_reason is not null then
      -- عملية مش هتتنفذ أبدًا: بتتقفل برفض صريح بالسبب بدل ما تفضل pending.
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

    v_rows := public.execute_operation(
      v_shop,
      v_performer,
      case when v_row.reason = 'permission_pending' then 'owner' else v_performer_role end,
      v_row.kind,
      v_row.payload,
      p_op_id
    );
    -- الدفعات ممكن تتطبق بـ0 صف (مفيش قيمة اتغيرت) — الفردية لازم تكتب صف.
    if v_rows <> 1 and v_row.kind not in ('set_prices', 'reorder_products') then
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
end;
$$;

revoke all on function public.decide_review(uuid, text, text) from public;
revoke all on function public.decide_review(uuid, text, text) from anon;
grant execute on function public.decide_review(uuid, text, text) to authenticated;

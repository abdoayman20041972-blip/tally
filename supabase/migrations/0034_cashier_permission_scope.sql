-- المرحلة 3 (بند 12) — فجوة صلاحيات الكاشير: السيرفر يبقى بنفس ضيق الشاشات.
--
-- المشكلة: شاشة الأصناف (`/products` عبر ScreenGate ownerOnly) وزر حد الدين في
-- شاشة العملاء (`canSetLimit={isOwner}`) مالك-بس، لكن `validate_operation` في
-- 0031 كانت بتفتح الأنواع دي بمفتاح كاشير: `manage_products` للأصناف،
-- `set_credit_limit` لحد الدين، و`add_customer` للتعديل والإيقاف كمان. يعني
-- كاشير ممنوح المفتاح كان يقدر يغيّر من الـRPC المباشر حتى لو الشاشة مقفولة.
--
-- الاتجاه: تضييق، مش توسيع. الأنواع بقت `owner_only`:
--   create_product / update_product / set_product_active / reorder_products
--   set_credit_limit
--   update_customer / set_customer_active
-- و`add_customer` فضل يفتح `create_customer` بس — ده اللي شاشة العميل محتاجاه
-- فعلًا (خريطة الصلاحيات في خطة المرحلة 3، بند 3: «إضافة عميل سريع ←
-- add_customer ← create_customer»).
--
-- مفاتيح `cashier_permissions` نفسها ما اتشالتش: الصفوف والقيم الافتراضية
-- (`manage_products=false` و`set_credit_limit=false` في 0011) زي ما هي، والشاشة
-- بتعرضهم كـ«مالك بس» بدل ما تدّي وهم إنهم بيفتحوا حاجة. شيل المفتاح كان
-- هيكسر صفوف موجودة في قاعدة الحي من غير داعي.
--
-- سبب رفض `owner_only` بيتحول في `apply_operation` لرفض فوري (مش مراجعة):
-- العملية دي مش صلاحية ناقصة تتفتح بقرار مالك، هي مش متاحة للكاشير خالص.
-- الموافقة على مراجعة قديمة سببها `permission_pending` لسه شغالة لأن
-- `decide_review` بيتحقق بصلاحية المالك وقت الموافقة.
--
-- القاعدة: مفيش تعديل على migration قديم، فالدالة معادة بالكامل هنا بنفس نص
-- 0031 ما عدا بلوك الصلاحيات.
--
-- تحذير صيانة: إعادة تعريف دالة كاملة معناها إن أي ترحيل لاحق بيعدّل
-- `validate_operation` لازم يتبني على النسخة اللي هنا، مش على 0031 — وإلا
-- بيرجّع بلوك الصلاحيات ده بصمت. وقت كتابة 0034، الدالة معرّفة في 0029 و0031
-- بس (0032 و0033 ما بيلمسوهاش)، والفحص ده جزء من مراجعة الفرع.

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

  -- المالك بس: الصلاحيات والإعدادات وسجل العمليات والرصيد الافتتاحي، وكمان
  -- الأصناف وحد الدين وتعديل العميل وإيقافه (0034).
  if p_kind in ('set_cashier_permission', 'update_setting', 'set_member_log_access',
                'record_opening_balance',
                'create_product', 'update_product', 'set_product_active', 'reorder_products',
                'set_credit_limit', 'update_customer', 'set_customer_active')
     and p_role is distinct from 'owner' then
    return 'owner_only';
  end if;

  -- الأنواع اللي بتفتح بصلاحية كاشير: `set_prices` (شاشة الأسعار) و
  -- `create_customer` (الإضافة السريعة من شاشة العملاء) بس. إدارة الأصناف
  -- وحد الدين وتعديل العميل وإيقافه بقوا مالك-بس فوق، فمفيش مفتاح كاشير
  -- بيفتحهم — الشاشات كانت مالك-بس أصلًا والسيرفر كان أوسع منها.
  if p_kind = 'set_prices' then
    if not public.has_cashier_permission(p_shop, p_role, 'daily_prices') then
      return 'permission_denied';
    end if;
  elsif p_kind = 'create_customer' then
    if not public.has_cashier_permission(p_shop, p_role, 'add_customer') then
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

-- الصنف الحرّ في الفاتورة (0094).
--
-- الحاجة: المحل بيبيع حاجات مش مسجّلة في الأصناف (طلب خاص، حاجة نادرة، سعر
-- اتفق عليه). قبل كده الكاشير كان لازم يسجّل صنف دائم عشان يبيعه، فكتالوج
-- الأصناف بيتلوّث بأصناف لمرة واحدة، والتقارير بتتقسّم على أصناف وهمية.
--
-- القرار: السطر الحرّ = سطر عادي في `sale_lines` بـ`product_id = null`، والاسم
-- في `name_snapshot` (اللي التقارير والإيصال بيقروا منه أصلًا). مفيش صف في
-- `products`، ومفيش عمود جديد، ومفيش تغيير في الـstream (`SELECT *`).
--
-- العقد (التحقق): `add_sale_line` بيقبل مفتاح `name` كبديل لـ`product_id`،
-- وواحد بس من الاتنين. الاسم 1..80 بعد trim. مفيش سعر مرجعي على السيرفر،
-- فالسعر الأصلي = السعر، ومفيش `price_drift` ولا `unit_mismatch`.
--
-- التنفيذ: نسخة 0073 من `execute_sale_operation` بفرع حرّ في `add_sale_line`،
-- والتحقق: نسخة 0048 من `validate_operation_core` (النسخة السارية) بعد إضافة
-- `name` للقايمة المغلقة. الباقي زي ما هو حرفيًا — النسختين منسوختين من آخر
-- تعريف ساري، مش معاد كتابتهما.
--
-- ملاحظة أمنية مقصودة: السطر الحرّ مالوش سعر مرجعي، فمفيش `edit_line_price`
-- على سعره — نفس وضع أي حاجة غير مسجّلة. اللي بيحمي المحل إن الإيصال والتقارير
-- بيظهروا الاسم الحرّ صريح، والمراجعة بتشوفه.

create or replace function public.validate_operation_core(
  p_shop uuid, p_role text, p_kind text, p_payload jsonb, p_approved boolean default false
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
  v_server_price int;
  v_date date;
  v_phone text;
  v_sale uuid;
  v_line uuid;
  v_price int;
  v_orig int;
  v_qty int;
  v_paid int;
  v_credit int;
  v_digest text;
  v_note text;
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
    'record_opening_balance',
    -- المرحلة ٣ (بند ٢)
    'open_sale', 'add_sale_line', 'update_sale_line', 'set_sale_customer', 'finalize_sale',
    'void_open_sale', 'take_over_open_sale', 'collect_debt', 'adjust_customer_balance',
    'set_sale_note', 'void_collection'
  ) then
    return 'unknown_kind';
  end if;

  -- المالك بس: الصلاحيات والإعدادات وسجل العمليات والرصيد الافتتاحي (0031)،
  -- والأصناف وحد الدين وتعديل العميل وإيقافه (0034)، والاستلام وتصحيح الرصيد
  -- الافتتاحي (المرحلة ٣). الاتجاه تضييق مش توسيع.
  --
  -- 0034 هو المرجع لبلوك الصلاحيات ده: إعادة تعريف الدالة هنا مبنية عليه، مش
  -- على 0031، وأي ترحيل جاي بيعدّل `validate_operation` لازم يتبني على النسخة
  -- اللي هنا. اختبار `supabase/tests/phase3_permission_scope.sql` (اللي جاي من
  -- 0034) هو اللي بيمسك أي ارتداد للقواعد دي.
  -- الاستلام استثناء مقصود: طلب الكاشير بيتبعت لمراجعة المالك بسبب خاص
  -- (`take_over_request`) بدل رفض نهائي، والموافقة بتنفّذه. البند نفسه في
  -- قايمة owner_only تحت كان بيرفض الطلب قبل ما المالك يشوفه.
  if p_kind = 'take_over_open_sale' and p_role is distinct from 'owner' and not p_approved then
    return 'take_over_request';
  end if;

  if p_kind in ('set_cashier_permission', 'update_setting', 'set_member_log_access',
                'record_opening_balance',
                'create_product', 'update_product', 'set_product_active', 'reorder_products',
                'set_credit_limit', 'update_customer', 'set_customer_active',
                'adjust_customer_balance')
     and p_role is distinct from 'owner'
     -- الموافقة هي المنح: لما المالك يوافق، فحص الصلاحية بيتخطى — لكن فحوص
     -- الشكل والحدود اللي بعده بتفضل شغالة (مراجعة ميوز جولة 4، ع-2).
     and not p_approved then
    return 'owner_only';
  end if;

  -- الأنواع اللي بتفتح بصلاحية كاشير: الأسعار وإضافة العميل (0034)، والبيع
  -- والتحصيل (المرحلة ٣).
  if p_kind = 'set_prices' then
    if not p_approved and not public.has_cashier_permission(p_shop, p_role, 'daily_prices') then
      return 'permission_denied';
    end if;
  elsif p_kind = 'create_customer' then
    if not p_approved and not public.has_cashier_permission(p_shop, p_role, 'add_customer') then
      return 'permission_denied';
    end if;
  elsif p_kind in ('open_sale', 'add_sale_line', 'update_sale_line', 'set_sale_customer',
                   'finalize_sale', 'void_open_sale', 'set_sale_note') then
    if not p_approved and not public.has_cashier_permission(p_shop, p_role, 'sale_open') then
      return 'permission_denied';
    end if;
    -- تعديل سعر السطر صلاحية فوق sale_open (خريطة الصلاحيات، القسم ٣).
    -- `update_sale_line` مفاتيحه مافيهاش `original_price`، فأي `price` فيه =
    -- تعديل سعر ومحتاج `edit_line_price`؛ و`add_sale_line` بيقارن بالسعر الأصلي.
    if p_kind = 'update_sale_line' and p_payload ? 'price'
       and not p_approved and not public.has_cashier_permission(p_shop, p_role, 'edit_line_price') then
      return 'permission_denied';
    end if;
    -- الإضافة بتتقاس على سعر السيرفر، مش على `original_price` اللي الجهاز
    -- بيدّعيه: قبل كده كاشير يقدر ينزّل السعر ٥٠٠ قرش/سطر (جوّه عتبة الانحراف)
    -- بادعاء إن ده السعر الأصلي، من غير صلاحية ولا مراجعة.
    -- الأرقام تتحول لـint بس لو شكلها أرقام: التحويل الأعمى بيرمي استثناء
    -- بيلغي المعاملة (حلقة إعادة إرسال) بدل رفض نظيف.
    if p_kind = 'add_sale_line' and p_payload ? 'price' and not p_approved
       and (p_payload->>'price') ~ '^[0-9]{1,9}$'
       and (p_payload->>'original_price') ~ '^[0-9]{1,9}$' then
      v_server_price := case
        when (p_payload->>'product_id') ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
        then (select pr.price from public.products pr
               where pr.id = (p_payload->>'product_id')::uuid and pr.shop_id = p_shop)
        else null
      end;
      if coalesce(v_server_price, (p_payload->>'original_price')::int)
         is distinct from (p_payload->>'price')::int
         and not public.has_cashier_permission(p_shop, p_role, 'edit_line_price') then
        return 'permission_denied';
      end if;
    end if;
  elsif p_kind = 'collect_debt' then
    if not p_approved and not public.has_cashier_permission(p_shop, p_role, 'collect_debt') then
      return 'permission_denied';
    end if;
  elsif p_kind = 'void_collection' then
    if not p_approved and not public.has_cashier_permission(p_shop, p_role, 'void_collection') then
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
    -- المرحلة ٣
    when 'open_sale' then array['sale_id', 'receipt_no', 'day_seq', 'opened_date', 'opened_at',
                              'device_code', 'customer_id', 'note']
    when 'add_sale_line' then array['sale_id', 'line_id', 'device_code', 'base_rev', 'product_id',
                                  'name', 'qty', 'unit', 'price', 'original_price']
    when 'update_sale_line' then array['sale_id', 'line_id', 'device_code', 'base_rev', 'qty',
                                     'price', 'removed']
    when 'set_sale_customer' then array['sale_id', 'device_code', 'base_rev', 'customer_id']
    when 'finalize_sale' then array['sale_id', 'device_code', 'base_rev', 'total', 'lines_count',
                                   'lines_digest', 'paid_cash', 'on_credit', 'payment_id',
                                   'ledger_entry_id', 'customer_id', 'business_date', 'finalized_at']
    when 'void_open_sale' then array['sale_id', 'device_code', 'base_rev', 'reason']
    when 'take_over_open_sale' then array['sale_id', 'device_code', 'base_rev']
    when 'collect_debt' then array['collection_id', 'customer_id', 'amount', 'business_date', 'note']
    when 'adjust_customer_balance' then array['adjustment_id', 'customer_id', 'amount', 'reason',
                                             'business_date']
    when 'set_sale_note' then array['sale_id', 'device_code', 'base_rev', 'note']
    when 'void_collection' then array['collection_entry_id', 'reason', 'business_date', 'device_code']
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

  -- ---------- المرحلة ٣: البيع والتحصيل (بند ٢) ----------
  if p_kind in ('open_sale', 'add_sale_line', 'update_sale_line', 'set_sale_customer',
                'finalize_sale', 'void_open_sale', 'take_over_open_sale', 'set_sale_note') then
    begin
      v_sale := (p_payload->>'sale_id')::uuid;
    exception when others then
      v_sale := null;
    end;
    if v_sale is null then
      return 'bad_payload';
    end if;
  end if;

  if p_kind = 'open_sale' then
    if not (p_payload ? 'receipt_no' and p_payload ? 'day_seq' and p_payload ? 'opened_date'
            and p_payload ? 'opened_at' and p_payload ? 'device_code') then
      return 'bad_payload';
    end if;
    if jsonb_typeof(p_payload->'receipt_no') <> 'string'
       or (p_payload->>'receipt_no') !~ '^[A-Z][1-9][0-9]{0,2}-[0-9]{6}-[0-9]{4}$' then
      return 'bad_payload';
    end if;
    if not public.is_valid_piastres(p_payload->'day_seq', 1, 9999) then
      return 'bad_payload';
    end if;
    if jsonb_typeof(p_payload->'opened_date') <> 'string'
       or (p_payload->>'opened_date') !~ '^\d{4}-\d{2}-\d{2}$' then
      return 'bad_payload';
    end if;
    begin
      perform (p_payload->>'opened_date')::date;
      perform (p_payload->>'opened_at')::timestamptz;
    exception when others then
      return 'bad_payload';
    end;
    if jsonb_typeof(p_payload->'device_code') <> 'string'
       or (p_payload->>'device_code') !~ '^[A-Za-z0-9-]{1,20}$' then
      return 'bad_payload';
    end if;
    if p_payload ? 'customer_id' and jsonb_typeof(p_payload->'customer_id') <> 'null' then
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
    end if;
    if p_payload ? 'note' and jsonb_typeof(p_payload->'note') <> 'null'
       and (jsonb_typeof(p_payload->'note') <> 'string'
            or char_length(p_payload->>'note') > 500) then
      return 'bad_payload';
    end if;
  elsif p_kind = 'add_sale_line' then
    begin
      v_line := (p_payload->>'line_id')::uuid;
      v_product_id := (p_payload->>'product_id')::uuid;
    exception when others then
      v_line := null;
      v_product_id := null;
    end;
    -- صنف حرّ (0094): سطر من غير صنف مسجّل. لازم واحد بس من `product_id`
    -- و`name`؛ الاسم المخزَّن في `name_snapshot` هو اللي التقارير بتجمّع عليه.
    if p_payload ? 'name' then
      if v_product_id is not null then
        return 'bad_payload';
      end if;
      if jsonb_typeof(p_payload->'name') <> 'string'
         or char_length(btrim(p_payload->>'name')) = 0
         or char_length(btrim(p_payload->>'name')) > 80 then
        return 'bad_payload';
      end if;
    elsif v_product_id is null then
      return 'bad_payload';
    end if;
    if v_line is null then
      return 'bad_payload';
    end if;
    if not (p_payload ? 'base_rev') or not public.is_valid_piastres(p_payload->'base_rev', 0, 1000000) then
      return 'bad_payload';
    end if;
    if not public.is_valid_piastres(p_payload->'price', 1, 10000000)
       or not public.is_valid_piastres(p_payload->'original_price', 1, 10000000) then
      return 'bad_price';
    end if;
    if jsonb_typeof(p_payload->'unit') <> 'string'
       or (p_payload->>'unit') not in ('kg', 'piece', 'head') then
      return 'bad_payload';
    end if;
    if jsonb_typeof(p_payload->'qty') <> 'number' then
      return 'bad_payload';
    end if;
    begin
      v_qty := (p_payload->>'qty')::int;
    exception when others then
      return 'bad_payload';
    end;
    if p_payload->>'unit' = 'kg' then
      if v_qty < 1 or v_qty > 100000 then
        return 'line_qty_out_of_range';
      end if;
    else
      if v_qty < 1 or v_qty > 10000 then
        return 'line_qty_out_of_range';
      end if;
    end if;
    -- الصنف الحرّ مالوش صف في `products`، فالتحقق من وجوده ومن وحدته بيتخطّى.
    if v_product_id is not null then
      if not exists (
        select 1 from public.products p where p.id = v_product_id and p.shop_id = p_shop
      ) then
        return 'bad_payload';
      end if;
      -- الوحدة لازم تطابق وحدة الصنف على السيرفر (بند ٢: unit_mismatch).
      if not exists (
        select 1 from public.products p
        where p.id = v_product_id and p.shop_id = p_shop and p.unit = (p_payload->>'unit')
      ) then
        return 'unit_mismatch';
      end if;
    end if;
  elsif p_kind = 'update_sale_line' then
    begin
      v_line := (p_payload->>'line_id')::uuid;
    exception when others then
      v_line := null;
    end;
    if v_line is null then
      return 'bad_payload';
    end if;
    if not public.is_valid_piastres(p_payload->'base_rev', 0, 1000000) then
      return 'bad_payload';
    end if;
    if not (p_payload ? 'qty' or p_payload ? 'price' or p_payload ? 'removed') then
      return 'bad_payload';
    end if;
    if p_payload ? 'removed' and jsonb_typeof(p_payload->'removed') <> 'boolean' then
      return 'bad_payload';
    end if;
    if p_payload ? 'price' and not public.is_valid_piastres(p_payload->'price', 1, 10000000) then
      return 'bad_price';
    end if;
    if p_payload ? 'qty' then
      if jsonb_typeof(p_payload->'qty') <> 'number' then
        return 'bad_payload';
      end if;
      begin
        v_qty := (p_payload->>'qty')::int;
      exception when others then
        return 'bad_payload';
      end;
      if not exists (
        select 1 from public.sale_lines l
        where l.id = v_line and l.sale_id = v_sale and l.shop_id = p_shop
      ) then
        return 'line_not_found';
      end if;
      if (select l.unit from public.sale_lines l where l.id = v_line) = 'kg' then
        if v_qty < 1 or v_qty > 100000 then
          return 'line_qty_out_of_range';
        end if;
      else
        if v_qty < 1 or v_qty > 10000 then
          return 'line_qty_out_of_range';
        end if;
      end if;
    end if;
  elsif p_kind = 'set_sale_customer' then
    if not public.is_valid_piastres(p_payload->'base_rev', 0, 1000000) then
      return 'bad_payload';
    end if;
    if p_payload ? 'customer_id' and jsonb_typeof(p_payload->'customer_id') <> 'null' then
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
    end if;
  elsif p_kind = 'finalize_sale' then
    if not public.is_valid_piastres(p_payload->'base_rev', 0, 1000000) then
      return 'bad_payload';
    end if;
    if not public.is_valid_piastres(p_payload->'total', 0, 100000000)
       or not public.is_valid_piastres(p_payload->'paid_cash', 0, 100000000)
       or not public.is_valid_piastres(p_payload->'on_credit', 0, 100000000) then
      return 'bad_payload';
    end if;
    v_paid := (p_payload->>'paid_cash')::int;
    v_credit := (p_payload->>'on_credit')::int;
    -- مقارنة الدفع والآجل بالإجمالي، وتباعد الأسطر، وترتيبها (بند ٢: أسبقية
    -- الفحص) في `sale_precheck` — عشان تيجي بعد فحص الأسطر المخزنة بالظبط.
    -- المعرّفين دول بيتكتبوا كمفاتيح صفوف، فشكلهم لازم يبقى UUID: نص مش UUID
    -- كان بيوصل للتنفيذ ويرمي استثناء تحويل، والفحص هنا بيرجّعه bad_payload
    -- (مراجعة خارجية، Gemini).
    if v_paid > 0 and (not (p_payload ? 'payment_id')
                       or (p_payload->>'payment_id') !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$') then
      return 'bad_payload';
    end if;
    if v_credit > 0 and (not (p_payload ? 'ledger_entry_id')
                         or (p_payload->>'ledger_entry_id') !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$') then
      return 'bad_payload';
    end if;
    if not (p_payload ? 'lines_count') or jsonb_typeof(p_payload->'lines_count') <> 'number' then
      return 'bad_payload';
    end if;
    begin
      v_total := (p_payload->>'lines_count')::int;
    exception when others then
      return 'bad_payload';
    end;
    if v_total = 0 then
      return 'lines_empty';
    end if;
    if v_total > 50 then
      return 'too_many_lines';
    end if;
    if not (p_payload ? 'lines_digest') or jsonb_typeof(p_payload->'lines_digest') <> 'string'
       or (p_payload->>'lines_digest') !~ '^[0-9a-f]{64}$' then
      return 'bad_payload';
    end if;
    if not (p_payload ? 'business_date')
       or jsonb_typeof(p_payload->'business_date') <> 'string'
       or (p_payload->>'business_date') !~ '^\d{4}-\d{2}-\d{2}$' then
      return 'bad_payload';
    end if;
    if not (p_payload ? 'finalized_at') then
      return 'bad_payload';
    end if;
    begin
      perform (p_payload->>'finalized_at')::timestamptz;
    exception when others then
      return 'bad_payload';
    end;
  elsif p_kind = 'void_open_sale' then
    if not public.is_valid_piastres(p_payload->'base_rev', 0, 1000000) then
      return 'bad_payload';
    end if;
    if jsonb_typeof(p_payload->'reason') <> 'string'
       or (p_payload->>'reason') not in ('mistake', 'abandoned') then
      return 'bad_payload';
    end if;
  elsif p_kind = 'take_over_open_sale' then
    if not public.is_valid_piastres(p_payload->'base_rev', 0, 1000000) then
      return 'bad_payload';
    end if;
    if jsonb_typeof(p_payload->'device_code') <> 'string'
       or (p_payload->>'device_code') !~ '^[A-Za-z0-9-]{1,20}$' then
      return 'bad_payload';
    end if;
  elsif p_kind = 'set_sale_note' then
    if not public.is_valid_piastres(p_payload->'base_rev', 0, 1000000) then
      return 'bad_payload';
    end if;
    if not (p_payload ? 'note') then
      return 'bad_payload';
    end if;
    if jsonb_typeof(p_payload->'note') <> 'null'
       and (jsonb_typeof(p_payload->'note') <> 'string'
            or char_length(p_payload->>'note') > 500) then
      return 'bad_payload';
    end if;
  elsif p_kind = 'collect_debt' then
    begin
      v_line := (p_payload->>'collection_id')::uuid;
      v_customer_id := (p_payload->>'customer_id')::uuid;
    exception when others then
      v_line := null;
      v_customer_id := null;
    end;
    if v_line is null or v_customer_id is null then
      return 'bad_payload';
    end if;
    if not exists (
      select 1 from public.customers c where c.id = v_customer_id and c.shop_id = p_shop
    ) then
      return 'bad_payload';
    end if;
    if not public.is_valid_piastres(p_payload->'amount', 1, 100000000) then
      return 'bad_payload';
    end if;
    if jsonb_typeof(p_payload->'business_date') <> 'string'
       or (p_payload->>'business_date') !~ '^\d{4}-\d{2}-\d{2}$' then
      return 'bad_payload';
    end if;
    if p_payload ? 'note' and jsonb_typeof(p_payload->'note') <> 'null'
       and (jsonb_typeof(p_payload->'note') <> 'string'
            or char_length(p_payload->>'note') > 500) then
      return 'bad_payload';
    end if;
  elsif p_kind = 'adjust_customer_balance' then
    begin
      v_line := (p_payload->>'adjustment_id')::uuid;
      v_customer_id := (p_payload->>'customer_id')::uuid;
    exception when others then
      v_line := null;
      v_customer_id := null;
    end;
    if v_line is null or v_customer_id is null then
      return 'bad_payload';
    end if;
    if not exists (
      select 1 from public.customers c where c.id = v_customer_id and c.shop_id = p_shop
    ) then
      return 'bad_payload';
    end if;
    -- فحص الشكل الأول، والتحويل بعده في فرع مستقل: الاعتماد على ترتيب تقييم
    -- OR في تحويل مباشر بيسيب احتمال استثناء لو الشرط الأول ما اتنفذش
    -- (مراجعة خارجية، Gemini).
    if not public.is_valid_signed_piastres(p_payload->'amount', 100000000) then
      return 'bad_payload';
    end if;
    if (p_payload->>'amount')::bigint = 0 then
      return 'bad_payload';
    end if;
    if jsonb_typeof(p_payload->'reason') <> 'string'
       or char_length(btrim(p_payload->>'reason')) < 3
       or char_length(btrim(p_payload->>'reason')) > 200 then
      return 'adjust_requires_reason';
    end if;
    if jsonb_typeof(p_payload->'business_date') <> 'string'
       or (p_payload->>'business_date') !~ '^\d{4}-\d{2}-\d{2}$' then
      return 'bad_payload';
    end if;
  elsif p_kind = 'void_collection' then
    begin
      v_line := (p_payload->>'collection_entry_id')::uuid;
    exception when others then
      v_line := null;
    end;
    if v_line is null then
      return 'bad_payload';
    end if;
    if jsonb_typeof(p_payload->'reason') <> 'string'
       or char_length(btrim(p_payload->>'reason')) < 3
       or char_length(btrim(p_payload->>'reason')) > 200 then
      return 'bad_payload';
    end if;
    if jsonb_typeof(p_payload->'business_date') <> 'string'
       or (p_payload->>'business_date') !~ '^\d{4}-\d{2}-\d{2}$' then
      return 'bad_payload';
    end if;
    if jsonb_typeof(p_payload->'device_code') <> 'string'
       or (p_payload->>'device_code') !~ '^[A-Za-z0-9-]{1,20}$' then
      return 'bad_payload';
    end if;
  end if;

  return null;
end;
$$;

revoke all on function public.validate_operation_core(uuid, text, text, jsonb, boolean) from public;
revoke all on function public.validate_operation_core(uuid, text, text, jsonb, boolean) from anon, authenticated;

create or replace function public.execute_sale_operation(
  p_shop uuid, p_user uuid, p_role text, p_kind text, p_payload jsonb, p_op_id uuid
)
returns int
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_rows int := 0;
  v_sale_id uuid;
  v_line_id uuid;
  v_customer_id uuid;
  v_product public.products%rowtype;
  v_customer public.customers%rowtype;
  v_sale public.sales%rowtype;
  v_entry public.customer_ledger%rowtype;
  v_qty int;
  v_price int;
  v_orig int;
  v_unit text;
  v_removed boolean := false;
  v_total int;
  v_paid int;
  v_credit int;
  v_balance int;
  v_over boolean := false;
  v_before jsonb;
  v_after jsonb;
  v_summary text;
  v_ref_type text := 'sale';
  v_ref_id uuid;
  v_note text;
  v_device text := p_payload->>'device_code';
begin
  if p_kind in ('add_sale_line', 'update_sale_line', 'set_sale_customer', 'finalize_sale',
                'void_open_sale', 'take_over_open_sale', 'set_sale_note') then
    v_sale_id := (p_payload->>'sale_id')::uuid;
    -- قفل الصف: إتمامان متزامنان — التاني بيلاقي الحالة اتغيرت ويرجع sale_not_open
    -- من precheck قبل ما يوصل هنا، والقفل بيمنع السباق نفسه.
    select * into v_sale from public.sales s
    where s.id = v_sale_id and s.shop_id = p_shop
    for update;
  end if;

  -- ---------- فتح فاتورة ----------
  if p_kind = 'open_sale' then
    v_sale_id := (p_payload->>'sale_id')::uuid;
    insert into public.sales
      (id, shop_id, receipt_no, day_seq, opened_date, status, customer_id, owner_device_code,
       opened_at, total, paid_cash, on_credit, rev, note, created_at, created_by)
    values (
      v_sale_id, p_shop, p_payload->>'receipt_no', (p_payload->>'day_seq')::int,
      (p_payload->>'opened_date')::date, 'open',
      case when jsonb_typeof(p_payload->'customer_id') = 'null' then null
           else (p_payload->>'customer_id')::uuid end,
      v_device, (p_payload->>'opened_at')::timestamptz, 0, 0, 0, 0,
      case when jsonb_typeof(p_payload->'note') = 'null' then null else p_payload->>'note' end,
      now(), p_user
    );
    v_rows := 1;
    v_summary := 'فتح فاتورة: ' || (p_payload->>'receipt_no');
    v_ref_id := v_sale_id;

  -- ---------- إضافة سطر ----------
  elsif p_kind = 'add_sale_line' then
    v_line_id := (p_payload->>'line_id')::uuid;
    v_qty := (p_payload->>'qty')::int;
    v_price := (p_payload->>'price')::int;
    v_orig := (p_payload->>'original_price')::int;
    if p_payload ? 'name' then
      -- صنف حرّ (0094): مفيش صف في `products`، فالاسم والوحدة من الحمولة.
      -- مفيش سعر مرجعي على السيرفر، فالسعر الأصلي = السعر، ومفيش انحراف ولا
      -- تعديل سعر بيتعلم — السطر بيدخل بسعره زي أي سطر تاني في التقارير.
      v_unit := p_payload->>'unit';
      insert into public.sale_lines
        (id, shop_id, sale_id, product_id, name_snapshot, unit, qty, original_price_snapshot,
         price_snapshot, price_overridden, price_drift_minor, line_total, created_at, created_by)
      values (
        v_line_id, p_shop, v_sale_id, null, btrim(p_payload->>'name'), v_unit, v_qty,
        v_orig, v_price, false, false,
        public.sale_line_total(v_unit, v_qty, v_price), now(), p_user
      );
      v_summary := 'إضافة سطر حرّ: ' || btrim(p_payload->>'name') || ' × ' || v_qty::text;
    else
      select * into v_product from public.products p
      where p.id = (p_payload->>'product_id')::uuid and p.shop_id = p_shop;
      insert into public.sale_lines
        (id, shop_id, sale_id, product_id, name_snapshot, unit, qty, original_price_snapshot,
         price_snapshot, price_overridden, price_drift_minor, line_total, created_at, created_by)
      values (
        v_line_id, p_shop, v_sale_id, v_product.id, v_product.name, v_product.unit, v_qty,
        v_product.price, v_price,
        v_price <> v_product.price,
        -- انحراف صغير (تحت العتبة) بيتعلم ويتكتب بلا مراجعة (بند ٢).
        v_price <> v_product.price and v_orig <> v_product.price,
        public.sale_line_total(v_product.unit, v_qty, v_price), now(), p_user
      );
      v_summary := 'إضافة سطر: ' || v_product.name || ' × ' || v_qty::text;
    end if;
    update public.sales s set rev = s.rev + 1 where s.id = v_sale_id;
    v_rows := 1;
    v_ref_id := v_sale_id;

  -- ---------- تعديل سطر (كمية/سعر/شيل) ----------
  elsif p_kind = 'update_sale_line' then
    v_line_id := (p_payload->>'line_id')::uuid;
    select l.unit, l.qty, l.price_snapshot into v_unit, v_qty, v_price
    from public.sale_lines l
    where l.id = v_line_id and l.sale_id = v_sale_id and l.shop_id = p_shop;
    if p_payload ? 'qty' then
      v_qty := (p_payload->>'qty')::int;
    end if;
    if p_payload ? 'price' then
      v_price := (p_payload->>'price')::int;
    end if;
    if p_payload ? 'removed' then
      v_removed := (p_payload->'removed')::boolean;
    end if;
    -- `removed` الغايب = «متلمسش الشيل»: تعديل كمية أو سعر على سطر مشال ما
    -- يرجّعوش للحياة بصمت، والشيل ما يتلغي إلا بحمولة بتقول `removed: false`.
    -- و`price_overridden` بيتحسب من السعر الجديد مقابل سعر السطر الأصلي، وإلا
    -- السطر بيفضل معلَّم بسعر قديم (مراجعة جيمناي هليوم، عالي-4).
    update public.sale_lines l
    set qty = v_qty,
        price_snapshot = v_price,
        line_total = public.sale_line_total(l.unit, v_qty, v_price),
        price_overridden = (v_price <> l.original_price_snapshot),
        removed_at = case when not (p_payload ? 'removed') then l.removed_at
                          when v_removed then coalesce(l.removed_at, now())
                          else null end,
        removed_by = case when not (p_payload ? 'removed') then l.removed_by
                          when v_removed then p_user
                          else null end
    where l.id = v_line_id and l.sale_id = v_sale_id and l.shop_id = p_shop;
    get diagnostics v_rows = row_count;
    update public.sales s set rev = s.rev + 1 where s.id = v_sale_id;
    v_summary := case when v_removed then 'شيل سطر' else 'تعديل سطر' end;
    v_ref_id := v_sale_id;

  -- ---------- عميل الفاتورة والملاحظة ----------
  elsif p_kind = 'set_sale_customer' then
    update public.sales s
    set customer_id = case when jsonb_typeof(p_payload->'customer_id') = 'null' then null
                           else (p_payload->>'customer_id')::uuid end,
        rev = s.rev + 1
    where s.id = v_sale_id;
    get diagnostics v_rows = row_count;
    v_summary := 'عميل الفاتورة';
    v_ref_id := v_sale_id;

  elsif p_kind = 'set_sale_note' then
    update public.sales s
    set note = case when jsonb_typeof(p_payload->'note') = 'null' then null
                    else p_payload->>'note' end,
        rev = s.rev + 1
    where s.id = v_sale_id;
    get diagnostics v_rows = row_count;
    v_summary := 'ملاحظة الفاتورة';
    v_ref_id := v_sale_id;

  -- ---------- استلام فاتورة (المالك) ----------
  elsif p_kind = 'take_over_open_sale' then
    update public.sales s
    set owner_device_code = v_device, taken_over_by = p_user, taken_over_at = now(),
        rev = s.rev + 1
    where s.id = v_sale_id;
    get diagnostics v_rows = row_count;
    v_summary := 'استلام فاتورة: ' || v_sale.receipt_no;
    v_ref_id := v_sale_id;

  -- ---------- إلغاء فاتورة مفتوحة ----------
  elsif p_kind = 'void_open_sale' then
    update public.sales s
    set status = 'void', voided_at = now(), voided_by = p_user,
        void_reason = p_payload->>'reason', rev = s.rev + 1
    where s.id = v_sale_id;
    get diagnostics v_rows = row_count;
    v_summary := 'إلغاء فاتورة مفتوحة: ' || v_sale.receipt_no;
    v_ref_id := v_sale_id;

  -- ---------- الإتمام ----------
  elsif p_kind = 'finalize_sale' then
    v_total := (p_payload->>'total')::int;
    v_paid := (p_payload->>'paid_cash')::int;
    v_credit := (p_payload->>'on_credit')::int;
    v_customer_id := case when jsonb_typeof(p_payload->'customer_id') = 'null' then null
                          else (p_payload->>'customer_id')::uuid end;

    -- حد الدين بصيغة الملزمة حرفيًا (6.2): الرصيد الصافي قبل الفاتورة + الآجل.
    if v_customer_id is not null then
      select * into v_customer from public.customers c
      where c.id = v_customer_id and c.shop_id = p_shop;
      select coalesce(sum(l.amount), 0) into v_balance
      from public.customer_ledger l
      where l.shop_id = p_shop and l.customer_id = v_customer_id;
      v_over := v_customer.credit_limit is not null
                and (v_balance + v_credit) > v_customer.credit_limit;
    end if;

    v_before := public.sale_snapshot(v_sale_id);
    update public.sales s
    set total = v_total, paid_cash = v_paid, on_credit = v_credit, over_limit = v_over,
        business_date = (p_payload->>'business_date')::date,
        finalized_at = (p_payload->>'finalized_at')::timestamptz,
        status = 'final', customer_id = v_customer_id, rev = s.rev + 1
    -- الشرط جزء من التحديث نفسه: فاتورة اتقفلت في اللحظة دي ما بتتحدّثش.
    where s.id = v_sale_id and s.status = 'open';
    get diagnostics v_rows = row_count;
    if v_rows <> 1 then
      raise exception 'rows_mismatch';
    end if;

    if v_paid > 0 then
      insert into public.sale_payments
        (id, shop_id, sale_id, amount, kind, business_date, at, "by", created_at, created_by)
      values (
        (p_payload->>'payment_id')::uuid, p_shop, v_sale_id, v_paid, 'sale_cash',
        (p_payload->>'business_date')::date, now(), p_user, now(), p_user
      );
      v_rows := v_rows + 1;
    end if;
    if v_credit > 0 then
      insert into public.customer_ledger
        (id, shop_id, customer_id, amount, reason, ref_id, business_date, at, note,
         created_at, created_by)
      values (
        (p_payload->>'ledger_entry_id')::uuid, p_shop, v_customer_id, v_credit, 'sale_credit',
        v_sale_id, (p_payload->>'business_date')::date, now(), null, now(), p_user
      );
      v_rows := v_rows + 1;
    end if;

    v_after := public.sale_snapshot(v_sale_id);
    perform public.write_entity_revision(
      p_shop, 'sale', v_sale_id, v_before, v_after, 'create', p_user, p_op_id
    );
    v_summary := 'إتمام فاتورة: ' || v_sale.receipt_no || ' = ' || v_total::text;
    v_ref_id := v_sale_id;

  -- ---------- تحصيل دين ----------
  elsif p_kind = 'collect_debt' then
    v_customer_id := (p_payload->>'customer_id')::uuid;
    v_line_id := (p_payload->>'collection_id')::uuid;
    insert into public.customer_ledger
      (id, shop_id, customer_id, amount, reason, ref_id, business_date, at, note,
       created_at, created_by)
    values (
      v_line_id, p_shop, v_customer_id, -(p_payload->>'amount')::int, 'collection', v_line_id,
      (p_payload->>'business_date')::date, now(),
      case when jsonb_typeof(p_payload->'note') = 'null' then null else p_payload->>'note' end,
      now(), p_user
    );
    v_rows := 1;
    v_ref_type := 'customer';
    v_ref_id := v_customer_id;
    v_summary := 'تحصيل: ' || (p_payload->>'amount');

  -- ---------- تصحيح الرصيد الافتتاحي ----------
  elsif p_kind = 'adjust_customer_balance' then
    v_customer_id := (p_payload->>'customer_id')::uuid;
    v_line_id := (p_payload->>'adjustment_id')::uuid;
    insert into public.customer_ledger
      (id, shop_id, customer_id, amount, reason, ref_id, business_date, at, note,
       created_at, created_by)
    values (
      v_line_id, p_shop, v_customer_id, (p_payload->>'amount')::int, 'adjust', v_line_id,
      (p_payload->>'business_date')::date, now(), p_payload->>'reason', now(), p_user
    );
    v_rows := 1;
    v_ref_type := 'customer';
    v_ref_id := v_customer_id;
    v_summary := 'تصحيح رصيد افتتاحي: ' || (p_payload->>'amount');

  -- ---------- إلغاء تحصيل ----------
  elsif p_kind = 'void_collection' then
    select * into v_entry from public.customer_ledger l
    where l.id = (p_payload->>'collection_entry_id')::uuid and l.shop_id = p_shop;
    insert into public.customer_ledger
      (id, shop_id, customer_id, amount, reason, ref_id, reversed_ref_id, business_date, at,
       note, created_at, created_by)
    values (
      gen_random_uuid(), p_shop, v_entry.customer_id, -v_entry.amount, 'collection_void',
      v_entry.id, v_entry.id, (p_payload->>'business_date')::date, now(),
      p_payload->>'reason', now(), p_user
    );
    v_rows := 1;
    v_ref_type := 'customer';
    v_ref_id := v_entry.customer_id;
    v_summary := 'إلغاء تحصيل: ' || v_entry.amount::text;
  end if;

  insert into public.op_log (id, shop_id, at, "by", kind, ref_type, ref_id, summary, scope, flags)
  values (
    p_op_id, p_shop, now(), p_user, p_kind, v_ref_type, v_ref_id, v_summary, 'shared',
    jsonb_build_object('rows', v_rows, 'over_limit', v_over)
  );

  return v_rows;
end;
$$;

revoke all on function public.execute_sale_operation(uuid, uuid, text, text, jsonb, uuid) from public;
revoke all on function public.execute_sale_operation(uuid, uuid, text, text, jsonb, uuid) from anon, authenticated;

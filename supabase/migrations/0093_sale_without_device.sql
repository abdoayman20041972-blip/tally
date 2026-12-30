-- 0093: الهوية بالإيميل وكلمة السر — كود الجهاز ما بيمنعش أي عملية.
--
-- قرار المستخدم (30 ديسمبر 2026): «الهوية بالإيميل وكلمة السر بس. مفيش تسجيل
-- أجهزة خالص — لا كود جهاز، لا شاشة تجهيز، لا موافقة مالك، ولا صف مراجعة
-- لتسجيل جهاز. الكاشير بيدخل بإيميله وكلمة السر وخلاص، وبيبيع من أي جهاز دخل
-- عليه».
--
-- قبل الترحيل ده `sale_precheck` (0071) كان بيرفض أي عملية بيع/تحصيل بكود
-- `POC-` أو بكود جهاز مش مسجّل أو جهاز مربوط بعضو تاني (`device_not_sale`)،
-- فجهاز جديد كان بيقف على «الجهاز ليس جهاز بيع» قبل أي فاتورة.
--
-- اللي بيتغيّر هنا: نفس دالة `sale_precheck` بكل فحوصها زي ما هي، من غير
-- فحص هوية الجهاز. باقي الفحوص (الفاتورة، الملكية، rev، الأسطر، الإجمالي،
-- الدفع، التاريخ) ما اتلمستش. تتبّع الجهاز (`devices`, `owner_device_code`)
-- بيفضل للتشخيص بس، وما بيمنعش أي شغل.

create or replace function public.sale_precheck(
  p_shop uuid, p_user uuid, p_role text, p_kind text, p_payload jsonb,
  p_approved_reason text default null, p_base_rev int default null
)
returns text
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_sale public.sales%rowtype;
  v_product public.products%rowtype;
  v_line public.sale_lines%rowtype;
  v_entry public.customer_ledger%rowtype;
  v_code text := p_payload->>'device_code';
  v_sale_id uuid;
  v_count int;
  v_total int;
  v_paid int;
  v_credit int;
  v_price int;
  v_orig int;
  v_skew int;
  v_opening int;
  v_adjusted int;
  v_amount int;
  v_date date;
begin
  -- (١) هوية الجهاز اتشالت من الفحص (قرار المستخدم، 30 ديسمبر 2026): الهوية
  --     بالإيميل وكلمة السر بس، ومفيش تسجيل أجهزة ولا كود بيمنع أي عملية.
  --     `device_code` لو وصل بيفضل في السجل للتشخيص، وما بيمنعش حاجة.

  if p_kind = 'open_sale' then
    begin
      v_sale_id := (p_payload->>'sale_id')::uuid;
    exception when others then
      return 'bad_payload';
    end;
    -- نفس المعرّف موجود: العملية نفسها اتطبقت (applied_ops بتوقف التكرار قبل
    -- هنا)، فالباقي رقمان بيتصادموا على نفس الفاتورة أو نفس الرقم.
    if exists (select 1 from public.sales s where s.id = v_sale_id) then
      return 'receipt_conflict';
    end if;
    if exists (
      select 1 from public.sales s
      where s.shop_id = p_shop and s.receipt_no = (p_payload->>'receipt_no')
    ) then
      return 'receipt_conflict';
    end if;
    if exists (
      select 1 from public.sales s
      where s.shop_id = p_shop
        and s.owner_device_code = v_code
        and s.opened_date = (p_payload->>'opened_date')::date
        and s.day_seq = (p_payload->>'day_seq')::int
    ) then
      return 'day_seq_conflict';
    end if;
  end if;

  -- (٢) الفواتير القائمة: وجود ← حالة ← ملكية ← استلام ← rev.
  if p_kind in ('add_sale_line', 'update_sale_line', 'set_sale_customer', 'finalize_sale',
                'void_open_sale', 'take_over_open_sale', 'set_sale_note') then
    begin
      v_sale_id := (p_payload->>'sale_id')::uuid;
    exception when others then
      return 'bad_payload';
    end;
    -- القفل هنا، مش في التنفيذ بس: الفحص والتنفيذ في نفس المعاملة، فالقفل بيفضل
    -- ماسك لحد ما العملية تخلص. من غيره عمليتان متزامنتان بيعدّوا الفحص سوا
    -- (الاتنين شايفين الفاتورة open وبنفس rev) وبعدين ينفّذوا الاتنين.
    select * into v_sale from public.sales s
    where s.id = v_sale_id and s.shop_id = p_shop
    for update;
    if not found then
      return 'sale_not_found';
    end if;
    if v_sale.status <> 'open' then
      return 'sale_not_open';
    end if;
    -- الملكية = created_by (قرار ٤)، والمالك بيعدّل أي فاتورة.
    --
    -- الاستلام بينقل الجهاز مش الملكية (خطة المرحلة ٣، سطر 19 وجدول القرارات
    -- سطر 348): `created_by` بيفضل هو المالك، و`taken_over_by` بيسجّل مين استلم
    -- الجهاز. المستلِم بيعدّي فحص الملكية عشان يقدر يشتغل على الفاتورة، وبيتقابل
    -- بـ`owner_changed` تحت (مراجعة المالك) لأنه مستخدم مختلف. الموافقة على
    -- الاستلام نفسه بتتخطى الفحص لأن ده القرار اللي بيتاخد.
    if not (p_approved_reason = 'take_over_request' and p_kind = 'take_over_open_sale') then
      if v_sale.created_by is distinct from p_user
         and v_sale.taken_over_by is distinct from p_user
         and p_role is distinct from 'owner' then
        return 'not_sale_owner';
      end if;
    end if;
    -- owner_changed: مستخدم تاني على فاتورة اتستلمت (مش اللي فتحها ولا اللي
    -- استلمها). نفس المستخدم على جهاز مختلف مش owner_changed — ده كاشير على
    -- جهاز تاني بيكمّل شغله هو.
    -- الموافقة بتنفّذ: المالك هو السلطة اللي الفحص ده بيحميها، فموافقته بتحل
    -- السبب نفسه. (صف المراجعة بيسجّل اللي طالب واللي اتغيّر.)
    -- owner_changed بيتخطى مع أي موافقة: المالك بيقرر على حالة السيرفر
    -- الحالية، والفاتورة ممكن تكون اتستلمت في نفس اللحظة (اختبار الاستلام:
    -- عملية منشئ معلّقة بتوافق بعد الاستلام). اللي بقى سببًا بحاله هو انحراف
    -- السعر والنافذة وانحراف التاريخ.
    -- المقارنة بالمستخدم مش بكود الجهاز (قرار المستخدم 30 ديسمبر 2026):
    -- نفس المستخدم على أي جهاز بيكمّل من غير مراجعة، وأي مستخدم تاني (مش
    -- اللي فتح ولا اللي استلم) بيروح لمراجعة المالك زي ما كان.
    if p_approved_reason is null
       and v_sale.taken_over_by is not null
       and p_user is distinct from v_sale.created_by
       and p_user is distinct from v_sale.taken_over_by then
      return 'owner_changed';
    end if;
    -- مقارنة `rev` شغالة حتى مع الموافقة (قرار المالك، 26 ديسمبر): رقم اتغيّر
    -- بعد ما الصف اتعرض عليه معناه إن اللي هيتنفّذ مش اللي هو شافه. الكود هنا
    -- مش `sale_rev_conflict` (اللي بيبعت الجهاز للمراجعة) — ده كود قرار:
    -- `decide_review` بيمسكه ويعيد عرض الصف بالقيم الجديدة بدل ما ينفّذ.
    -- الموافقة بتقارن بالـrev اللي المالك شافه (base_rev بتاع صف المراجعة)،
    -- والجهاز بيقارن باللي في الحمولة.
    if coalesce(p_base_rev, (p_payload->>'base_rev')::int) <> v_sale.rev then
      if p_approved_reason is null then
        return 'sale_rev_conflict';
      end if;
      return 'row_changed_review_again';
    end if;
    -- السطر لازم يكون موجود للحمولات اللي بتعدّل سطر. فحص الوجود في 0048 جوه
    -- `qty` بس، فـ`{removed: true}` لسطر مش موجود كان بيتخطى الشكل ويقع في
    -- `rows_mismatch` بدل `line_not_found` (مراجعة جيمناي هليوم، عالي-4).
    if p_kind = 'update_sale_line' and not exists (
      select 1 from public.sale_lines l
      where l.id = (p_payload->>'line_id')::uuid and l.sale_id = v_sale_id
    ) then
      return 'line_not_found';
    end if;
  end if;

  -- (٢ب) السطر المكرر: نفس line_id في نفس الفاتورة (أو في فاتورة تانية) =
  --      duplicate_line — العملية بتتعاد بعد إعادة مزامنة الأسطر.
  if p_kind = 'add_sale_line' then
    if exists (
      select 1 from public.sale_lines l
      where l.id = (p_payload->>'line_id')::uuid and l.sale_id = v_sale_id
    ) then
      return 'duplicate_line';
    end if;
  end if;

  -- (٣) انحراف السعر عند إضافة/تعديل سطر: العتبة ١٠٪ من سعر السيرفر أو ٥٠٠
  --     قرش في السطر. أقل من كده السطر بيتكتب ويتعلم price_drift_minor.
  if p_kind in ('add_sale_line', 'update_sale_line')
     and p_approved_reason is distinct from 'price_drift' then
    if p_kind = 'add_sale_line' then
      select * into v_product
      from public.products p
      where p.id = (p_payload->>'product_id')::uuid and p.shop_id = p_shop;
      if found then
        v_price := (p_payload->>'price')::int;
        v_orig := (p_payload->>'original_price')::int;
        -- المراجعة لما السعر المستخدم مختلف عن السيرفر والسعر الأصلي كمان
        -- مختلف عنه (الجهاز بيبيع بسعر مش موجود على السيرفر).
        if v_price <> v_product.price and v_orig <> v_product.price then
          if abs(v_price - v_product.price) * 10 > v_product.price
             or abs(v_price - v_product.price) > 500 then
            return 'price_drift';
          end if;
        end if;
      end if;
    elsif p_payload ? 'price' then
      select * into v_line
      from public.sale_lines l
      where l.id = (p_payload->>'line_id')::uuid and l.sale_id = v_sale_id;
      if not found then
        return 'line_not_found';
      end if;
      select * into v_product from public.products p where p.id = v_line.product_id;
      if found then
        v_price := (p_payload->>'price')::int;
        if v_price <> v_product.price and v_line.original_price_snapshot <> v_product.price then
          if abs(v_price - v_product.price) * 10 > v_product.price
             or abs(v_price - v_product.price) > 500 then
            return 'price_drift';
          end if;
        end if;
      end if;
    end if;
  end if;

  -- (٤) الإتمام: الأسطر المخزنة هي المصدر — العدد والبصمة والإجمالي.
  if p_kind = 'finalize_sale' then
    v_count := public.sale_lines_live_count(v_sale_id);
    if v_count <> (p_payload->>'lines_count')::int then
      return 'lines_diverged';
    end if;
    if public.sale_lines_digest(v_sale_id) <> (p_payload->>'lines_digest') then
      return 'lines_diverged';
    end if;
    v_total := public.sale_stored_total(v_sale_id);
    if v_total <> (p_payload->>'total')::int then
      return 'total_mismatch';
    end if;
    v_paid := (p_payload->>'paid_cash')::int;
    v_credit := (p_payload->>'on_credit')::int;
    if v_paid + v_credit <> v_total then
      return 'total_mismatch';
    end if;
    if v_paid > v_total then
      return 'payment_exceeds_total';
    end if;
    if v_credit > 0
       and (not (p_payload ? 'customer_id') or jsonb_typeof(p_payload->'customer_id') = 'null') then
      return 'credit_without_customer';
    end if;
    -- العميل لازم يكون بتاع نفس المحل: من غير الفحص ده آجل لعميل من محل تاني
    -- بيمشي، والتنفيذ بيكتب قيد في دفتر عميل مش بتاع المحل (مراجعة ميوز، ع-3).
    if p_payload ? 'customer_id' and jsonb_typeof(p_payload->'customer_id') <> 'null' then
      -- شكل المعرّف الأول: `::uuid` على معرّف مشوّه بيرمي استثناء، والعملية
      -- تفضل معلّقة في إعادة محاولة بدل رفض نظيف (مراجعة ميوز جولة 4).
      if (p_payload->>'customer_id') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
        return 'bad_payload';
      end if;
      if not exists (
        select 1 from public.customers c
        where c.id = (p_payload->>'customer_id')::uuid and c.shop_id = p_shop
      ) then
        return 'customer_not_found';
      end if;
    end if;
  end if;

  -- (٥) التحصيل: معرّف واحد = قيد واحد. التكرار رفض شكله «نجاح فعلي» على الجهاز.
  if p_kind = 'collect_debt' then
    if exists (
      select 1 from public.customer_ledger l
      where l.shop_id = p_shop and l.reason = 'collection'
        and l.ref_id = (p_payload->>'collection_id')::uuid
    ) then
      return 'collection_duplicate';
    end if;
  end if;

  -- (٦) إلغاء التحصيل: القيد موجود ← نوعه collection ← مش ملغي ← النافذة.
  if p_kind = 'void_collection' then
    select * into v_entry
    from public.customer_ledger l
    where l.id = (p_payload->>'collection_entry_id')::uuid and l.shop_id = p_shop;
    if not found then
      return 'entry_not_found';
    end if;
    if v_entry.reason <> 'collection' then
      return 'entry_not_voidable';
    end if;
    if exists (
      select 1 from public.customer_ledger l
      where l.shop_id = p_shop and l.reversed_ref_id = v_entry.id
    ) then
      return 'already_reversed';
    end if;
    v_date := public.safe_date(p_payload->>'business_date');
    if v_date is null then
      return 'bad_payload';
    end if;
    if p_approved_reason is distinct from 'void_window_expired'
       and (v_date - v_entry.business_date) > 30 then
      return 'void_window_expired';
    end if;
  end if;

  -- (٧) تصحيح الرصيد الافتتاحي: لازم قيد افتتاحي، والتصحيح في حدوده.
  if p_kind = 'adjust_customer_balance' then
    select l.amount into v_opening
    from public.customer_ledger l
    where l.shop_id = p_shop and l.customer_id = (p_payload->>'customer_id')::uuid
      and l.reason = 'opening_balance'
    order by l.at
    limit 1;
    if v_opening is null then
      return 'adjust_without_opening_balance';
    end if;
    v_amount := (p_payload->>'amount')::int;
    if abs(v_amount) > abs(v_opening) then
      return 'adjust_exceeds_opening';
    end if;
    select coalesce(sum(l.amount), 0) into v_adjusted
    from public.customer_ledger l
    where l.shop_id = p_shop and l.customer_id = (p_payload->>'customer_id')::uuid
      and l.reason = 'adjust';
    -- السقف = مجموع التصحيحات على نفس الافتتاحي، مش الرصيد الناتج (خطة المرحلة 3،
    -- قرار 9 وبنود 24 و298: «مجموع التصحيحات على نفس الافتتاحي ما يتجاوزش قيمته»).
    -- الصيغة القديمة كانت بتدخّل الافتتاحي في الحساب، فالعميل بيرفض تصحيحًا
    -- والسيرفر يقبله (وبالعكس) على نفس العملية (مراجعة جيمناي هليوم، عالي-3).
    if abs(v_adjusted + v_amount) > abs(v_opening) then
      return 'adjust_exceeds_opening';
    end if;
  end if;

  -- (٨) انحراف التاريخ: قاعدة واحدة لكل العمليات المالية (قرار ٢).
  if p_kind in ('finalize_sale', 'collect_debt', 'adjust_customer_balance', 'void_collection') then
    -- تاريخ مستحيل (2026-02-30) كان بيوصل هنا ويرمي استثناء بيلغي المعاملة.
    v_date := public.safe_date(p_payload->>'business_date');
    if v_date is null then
      return 'bad_payload';
    end if;
    v_skew := public.business_date_skew(
      v_date,
      public.safe_timestamptz(p_payload->>'performed_at')
    );
    -- الانحراف مراجعة مش رفض: الساعة بايظة على جهاز كان أوفلاين والفلوس صح،
    -- فالمالك بيشوف التاريخ الحقيقي ويقرر — وموافقته بتنفّذ.
    if p_approved_reason is distinct from 'business_date_skew' and v_skew > 1 then
      return 'business_date_skew';
    end if;
  end if;

  return null;
end;
$$;

revoke all on function public.sale_precheck(uuid, uuid, text, text, jsonb, text, int) from public;
revoke all on function public.sale_precheck(uuid, uuid, text, text, jsonb, text, int) from anon, authenticated;


-- موزّع `apply_operation` منسوخ من آخر نسخة (0092، اللي فيها `delete_customer`)
-- بالحرف: الغرض الوحيد إنه يمسح أي نسخة قديمة كانت بتحوّل `register_device`
-- لمراجعة. مفيش أي تغيير في مسار أي نوع.
create or replace function public.apply_operation(payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_kind text := payload->>'kind';
  v_user uuid := auth.uid();
  v_shop uuid;
  v_role text;
  v_memberships int;
  v_op_id uuid;
  v_marked int := 0;
  v_stored text;
  v_reply jsonb;
  v_customer_id uuid;
  v_customer public.customers%rowtype;
  v_before jsonb;
  v_sales int := 0;
  v_ledger int := 0;
  v_rows int := 0;
  v_allowed_keys text[];
  v_extra text;
begin
  -- كل الأنواع التانية زي ما هي: نفس مسار 0091 بالحرف.
  if coalesce(v_kind, '') <> 'delete_customer' then
    return public.apply_operation_0091(payload);
  end if;

  if v_user is null then
    return jsonb_build_object('status', 'rejected', 'reason', 'no_session');
  end if;

  begin
    v_op_id := (payload->>'op_id')::uuid;
  exception when others then
    v_op_id := null;
  end;
  if v_op_id is null then
    return jsonb_build_object('status', 'rejected', 'reason', 'bad_op_id');
  end if;

  -- إعادة الإرسال بترجع الرد الحقيقي (بما فيه الرفض) زي باقي الأنواع.
  v_reply := public.replay_reply(v_op_id);
  if v_reply is not null then
    return v_reply;
  end if;

  insert into public.applied_ops (id, status, at)
  values (v_op_id, 'applied', now())
  on conflict (id) do nothing;
  get diagnostics v_marked = row_count;
  if v_marked = 0 then
    select a.status into v_stored from public.applied_ops a where a.id = v_op_id;
    return jsonb_build_object(
      'status', coalesce(v_stored, 'applied'),
      'reason', 'already_' || coalesce(v_stored, 'applied'),
      'op_id', v_op_id
    );
  end if;

  select count(*) into v_memberships
  from public.shop_members m
  where m.user_id = v_user and m.active and m.removed_at is null;

  if v_memberships = 0 then
    -- عضو موقوف أو مشال: الحذف مش كتابة بتضيع لو اترفض، فبنرفض بكود مفهوم بدل
    -- ما نحجز صف في طابور المراجعة لنوع ما بيدخلش مراجعة أصلًا.
    select m.shop_id into v_shop
    from public.shop_members m
    where m.user_id = v_user
    order by (m.removed_at is null) desc, m.active desc
    limit 1;
    if v_shop is null then
      update public.applied_ops set status = 'rejected' where id = v_op_id;
    else
      perform public.mark_rejected(v_shop, v_user, v_op_id, v_kind, 'member_inactive', 'owner');
    end if;
    return jsonb_build_object('status', 'rejected', 'reason', 'member_inactive', 'op_id', v_op_id);
  end if;
  if v_memberships > 1 then
    update public.applied_ops set status = 'rejected' where id = v_op_id;
    return jsonb_build_object('status', 'rejected', 'reason', 'duplicate_membership');
  end if;

  select m.shop_id, m.role into v_shop, v_role
  from public.shop_members m
  where m.user_id = v_user and m.active and m.removed_at is null;

  -- مالك بس: مسح صف عميل قرار إداري مش تشغيل وردية (زي إعادة ربط الجهاز).
  if v_role is distinct from 'owner' then
    perform public.mark_rejected(v_shop, v_user, v_op_id, v_kind, 'owner_only', 'owner');
    return jsonb_build_object('status', 'rejected', 'reason', 'owner_only', 'op_id', v_op_id);
  end if;

  if octet_length(payload::text) > 32768 then
    perform public.mark_rejected(v_shop, v_user, v_op_id, v_kind, 'bad_payload', 'owner');
    return jsonb_build_object('status', 'rejected', 'reason', 'bad_payload', 'op_id', v_op_id);
  end if;

  -- مفاتيح مغلقة: `customer_id` وبس.
  v_allowed_keys := array['op_id', 'kind', 'performed_at'] || case v_kind
    when 'delete_customer' then array['customer_id']
  end;
  select string_agg(k, ',' order by k) into v_extra
  from jsonb_object_keys(payload) k
  where k <> all (v_allowed_keys);
  if v_extra is not null then
    perform public.mark_rejected(v_shop, v_user, v_op_id, v_kind, 'bad_payload', 'owner');
    return jsonb_build_object('status', 'rejected', 'reason', 'bad_payload', 'op_id', v_op_id);
  end if;

  begin
    v_customer_id := (payload->>'customer_id')::uuid;
  exception when others then
    v_customer_id := null;
  end;

  -- قفل الكتالوج قبل القراءة (نفس ترتيب 0031 و0033): فاتورة آجلة بتتكتب على جهاز
  -- تاني في نفس اللحظة ما تعدّيش فحص «مفيش فواتير».
  perform pg_advisory_xact_lock(hashtext('catalog:' || v_shop::text));

  select * into v_customer
  from public.customers c
  where c.id = v_customer_id and c.shop_id = v_shop;
  if v_customer.id is null then
    perform public.mark_rejected(v_shop, v_user, v_op_id, v_kind, 'customer_not_found', 'owner');
    return jsonb_build_object('status', 'rejected', 'reason', 'customer_not_found', 'op_id', v_op_id);
  end if;

  -- أي فاتورة على العميل — بأي حالة — بتقفل الحذف. الملغاة كمان: رقمها وسطرها
  -- وتاريخها جزء من سجل المحل.
  select count(*) into v_sales
  from public.sales s
  where s.shop_id = v_shop and s.customer_id = v_customer_id;

  select count(*) into v_ledger
  from public.customer_ledger l
  where l.shop_id = v_shop and l.customer_id = v_customer_id;

  if v_sales > 0 or v_ledger > 0 then
    perform public.mark_rejected(v_shop, v_user, v_op_id, v_kind, 'customer_has_activity', 'owner');
    return jsonb_build_object(
      'status', 'rejected', 'reason', 'customer_has_activity', 'op_id', v_op_id
    );
  end if;

  v_before := public.customer_snapshot(v_customer_id);

  delete from public.customers c
  where c.id = v_customer_id and c.shop_id = v_shop;
  get diagnostics v_rows = row_count;
  if v_rows <> 1 then
    -- الصف اختفى بين القراءة والحذف: نفس رد «العميل مش موجود».
    perform public.mark_rejected(v_shop, v_user, v_op_id, v_kind, 'customer_not_found', 'owner');
    return jsonb_build_object('status', 'rejected', 'reason', 'customer_not_found', 'op_id', v_op_id);
  end if;

  -- أثر الحذف في المراجعة: `before` الصف زي ما كان، و`after` فاضي (اتشال).
  perform public.write_entity_revision(
    v_shop, 'customer', v_customer_id, v_before, null, v_kind, v_user, v_op_id
  );

  insert into public.op_log (id, shop_id, at, "by", kind, ref_type, ref_id, summary, scope, flags)
  values (
    v_op_id, v_shop, now(), v_user, v_kind, 'customer', v_customer_id,
    'حذف عميل: ' || v_customer.name,
    'owner',
    jsonb_build_object('deleted', true, 'customer_name', v_customer.name)
  );

  return jsonb_build_object('status', 'applied', 'op_id', v_op_id, 'rows', 1);
end;
$$;

revoke all on function public.apply_operation(jsonb) from public;
revoke all on function public.apply_operation(jsonb) from anon;
grant execute on function public.apply_operation(jsonb) to authenticated;

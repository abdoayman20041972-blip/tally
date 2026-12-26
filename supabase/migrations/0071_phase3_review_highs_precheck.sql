-- المرحلة ٣ (مراجعة جيمناي هليوم، عالي-2 وعالي-3 وعالي-9): فحوص الحالة وقرار
-- المالك على عمليات البيع.
--
-- (١) عالي-9 — الموافقة بتتخطى السبب اللي المالك حسمه بس.
--     `p_approved boolean` كان معناه «الموافق وافق على كل حاجة»، فقرار على
--     انحراف تاريخ أو تصادم rev كان بيمرّر كمان نافذة إلغاء تحصيل خلصت أو
--     انحراف سعر المالك ما شافهوش. بقى `p_approved_reason text`: كل فحص بيتخطى
--     لما السبب الممرَّر هو سببه هو.
--
-- (٢) عالي-3 — سقف `adjust_customer_balance` بقى نص الخطة.
--     السقف على مجموع التصحيحات (`abs(adjusted + amount) <= abs(opening)`)،
--     مش على الرصيد الناتج. العميل في `src/app/collect-ops.ts` كان بيحسب
--     الصح، والسيرفر بيحسب غلط، فعمليات كانت بتترفض على السيرفر بعد ما
--     الجهاز كتبها، وعمليات تانية كانت بتعدّي على السيرفر والجهاز رافضها.
--     والرفض بقى كودًا خاصًا (`adjust_exceeds_opening`) بدل `bad_payload`
--     العام، عشان الشاشة تقول السبب.
--
-- القفل على (محل، عميل) لتصحيحات نفس الافتتاحي مكانه في `apply_operation`
-- (0072): الفحص هنا بيقرا مجموع التصحيحات، والقفل لازم يمسك من قبل القراءة.

drop function if exists public.sale_precheck(uuid, uuid, text, text, jsonb, boolean);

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
  v_device public.devices%rowtype;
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
  -- (١) هوية الجهاز: device_code ادعاء بيتحول لصف devices في نفس المحل.
  --     أجهزة POC- أجهزة مرحلة ٠/١ — شاشة البيع بترفضها.
  if p_kind in ('open_sale', 'add_sale_line', 'update_sale_line', 'set_sale_customer',
                'finalize_sale', 'void_open_sale', 'take_over_open_sale', 'set_sale_note',
                'void_collection') then
    if v_code is null then
      return 'bad_payload';
    end if;
    if v_code like 'POC-%' then
      return 'device_not_sale';
    end if;
    select * into v_device
    from public.devices d where d.shop_id = p_shop and d.code = v_code;
    if not found then
      return 'device_not_sale';
    end if;
    -- كود الجهاز ادعاء من العميل: الجهاز المربوط بعضو ما يشتغلش باسم عضو تاني
    -- (ع-١٠). الأجهزة غير المربوطة بتفضل شغالة زي قبل كده.
    if not public.device_member_ok(p_shop, v_code, p_user) then
      return 'device_not_sale';
    end if;
  end if;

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
    -- بـ`owner_changed` تحت (مراجعة المالك) لأن جهازه مختلف. الموافقة على
    -- الاستلام نفسه بتتخطى الفحص لأن ده القرار اللي بيتاخد.
    if not (p_approved_reason = 'take_over_request' and p_kind = 'take_over_open_sale') then
      if v_sale.created_by is distinct from p_user
         and v_sale.taken_over_by is distinct from p_user
         and p_role is distinct from 'owner' then
        return 'not_sale_owner';
      end if;
    end if;
    -- owner_changed: جهاز مختلف + استلام حصل فعلًا. جهاز مختلف بلا استلام مش
    -- owner_changed — ده كاشير على جهاز تاني بيفتح فاتورته هو.
    -- الموافقة بتنفّذ: المالك هو السلطة اللي الفحص ده بيحميها، فموافقته بتحل
    -- السبب نفسه. (صف المراجعة بيسجّل اللي طالب واللي اتغيّر.)
    -- owner_changed بيتخطى مع أي موافقة: المالك بيقرر على حالة السيرفر
    -- الحالية، والفاتورة ممكن تكون اتستلمت في نفس اللحظة (اختبار الاستلام:
    -- عملية منشئ معلّقة بتوافق بعد الاستلام). اللي بقى سببًا بحاله هو انحراف
    -- السعر والنافذة وانحراف التاريخ.
    if p_approved_reason is null
       and v_code is distinct from v_sale.owner_device_code
       and v_sale.taken_over_by is not null then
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


-- `decide_review` (0052) بقت تمرّر سبب الصف نفسه بدل `true` الثابتة.
create or replace function public.decide_review(p_op_id uuid, p_decision text, p_note text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := auth.uid();
  v_row public.review_queue%rowtype;
  v_performer uuid;
  v_performer_role text;
  v_reason text;
  v_rows int := 0;
  v_decided int := 0;
  v_note text;
  v_rev_after int;
  v_expected int := 1;
  v_decision_word text;
begin
  if v_user is null then
    return jsonb_build_object('status', 'rejected', 'reason', 'no_session');
  end if;

  -- القفل زي 0031: من غيره موافقتان متزامنتان بيقروا الصف pending سوا وينفّذوا
  -- العملية مرتين. القفل بيمسك لحد آخر المعاملة، فالتانية بتلاقي الحالة اتقررت.
  select * into v_row from public.review_queue r where r.op_id = p_op_id for update;
  if not found then
    return jsonb_build_object('status', 'rejected', 'reason', 'not_found');
  end if;

  if v_row.kind not in (
    'open_sale', 'add_sale_line', 'update_sale_line', 'set_sale_customer', 'finalize_sale',
    'void_open_sale', 'take_over_open_sale', 'collect_debt', 'adjust_customer_balance',
    'set_sale_note', 'void_collection'
  ) then
    return public.decide_review_0031(p_op_id, p_decision, p_note);
  end if;

  if p_decision not in ('approve', 'reject') then
    return jsonb_build_object('status', 'rejected', 'reason', 'bad_decision');
  end if;
  if not public.is_shop_owner(v_row.shop_id) then
    return jsonb_build_object('status', 'rejected', 'reason', 'owner_only');
  end if;
  if v_row.status <> 'pending' then
    return jsonb_build_object('status', 'rejected', 'reason', 'already_decided');
  end if;
  if p_decision = 'reject' and (p_note is null or btrim(p_note) = '') then
    return jsonb_build_object('status', 'rejected', 'reason', 'note_required');
  end if;

  v_performer := coalesce(v_row."by", v_user);
  select m.role into v_performer_role
  from public.shop_members m
  where m.shop_id = v_row.shop_id and m.user_id = v_performer
  order by (m.removed_at is null) desc, m.active desc
  limit 1;
  v_performer_role := coalesce(v_performer_role, 'cashier');

  if p_decision = 'approve' then
    -- المنفّذ الأصلي لازم يكون عضو نشط وقت القرار: موافقة على عملية كاشير
    -- اتشال أو اتوقف ما بتتنفّذش بسلطته، وإلا القرار بيمنح صلاحية لعضو مش موجود
    -- (مراجعة ميوز، ع-٩).
    if not exists (
      select 1 from public.shop_members m
      where m.shop_id = v_row.shop_id and m.user_id = v_performer
        and m.active and m.removed_at is null
    ) then
      v_reason := 'member_inactive';
    else
      -- نفس حارس 0051: استثناء في الفحص يبقى رفضًا نظيفًا، مش معاملة تاكل القرار.
      begin
        v_reason := public.validate_operation(v_row.shop_id, v_performer_role, v_row.kind,
                                              v_row.payload, true);
      exception when others then
        v_reason := 'bad_payload';
      end;
    end if;
    if v_reason is null then
      begin
        -- السبب اللي المالك حسمه هو الوحيد اللي بيتخطى: موافقته على انحراف
        -- تاريخ ما بتلغيش نافذة الإلغاء ولا انحراف السعر اللي ما شافهوش
        -- (مراجعة جيمناي هليوم، عالي-9).
        v_reason := public.sale_precheck(v_row.shop_id, v_performer, v_performer_role,
                                         v_row.kind, v_row.payload, v_row.reason,
                                         v_row.base_rev);
      exception when others then
        v_reason := 'bad_payload';
      end;
    end if;
    if v_reason = 'row_changed_review_again' then
      -- الفاتورة اتغيّرت بعد ما المالك شاف الصف: مش رفض ومش تنفيذ. الصف بيفضل
      -- معلّق و`base_rev` بيتظبط على rev السيرفر الحالي، فالكارت بيرجع للمالك
      -- بالقيم الجديدة بدل ما ينفّذ أرقام ما شفهاش (قرار 26 ديسمبر).
      update public.review_queue r
      set base_rev = coalesce(
        (select s.rev from public.sales s where s.id = v_row.sale_id), r.base_rev
      )
      where r.op_id = p_op_id and r.status = 'pending';
      return jsonb_build_object(
        'status', 'review', 'reason', 'row_changed_review_again', 'op_id', p_op_id
      );
    end if;
    if v_reason is not null then
      -- عملية مش هتتنفّذ أبدًا: بتتقفل برفض صريح بالسبب بدل ما تفضل pending.
      v_note := 'رفض عند الموافقة: ' || v_reason;
      update public.applied_ops set status = 'rejected' where id = p_op_id;
      update public.review_queue r
      set status = 'rejected', decided_by = v_user, decision_note = v_note
      where r.op_id = p_op_id and r.status = 'pending';
      get diagnostics v_decided = row_count;
      if v_decided <> 1 then
        return jsonb_build_object('status', 'rejected', 'reason', 'already_decided');
      end if;
      insert into public.review_decisions (id, shop_id, op_id, decision, rev_after, decided_at, decided_by)
      values (gen_random_uuid(), v_row.shop_id, p_op_id, 'rejected',
              (select s.rev from public.sales s where s.id = v_row.sale_id), now(), v_user)
      on conflict (op_id) do nothing;
      perform public.cascade_reject_sale(v_row.shop_id, v_row.sale_id, p_op_id, v_user,
                                        (select s.rev from public.sales s where s.id = v_row.sale_id),
                                        null, v_row.created_at);
      insert into public.op_log (id, shop_id, at, "by", kind, ref_type, ref_id, summary, scope, flags)
      values (
        gen_random_uuid(), v_row.shop_id, now(), v_user, 'review_decision', 'review', p_op_id,
        v_note, 'owner',
        jsonb_build_object('decision', 'rejected', 'reason', v_reason, 'validation', 'failed')
      );
      return jsonb_build_object('status', 'rejected', 'reason', v_reason, 'op_id', p_op_id,
                                'decision', 'rejected');
    end if;

    if v_row.kind = 'finalize_sale' then
      v_expected := 1 + (case when (v_row.payload->>'paid_cash')::int > 0 then 1 else 0 end)
                        + (case when (v_row.payload->>'on_credit')::int > 0 then 1 else 0 end);
    end if;

    begin
      v_rows := public.execute_operation(v_row.shop_id, v_performer, v_performer_role,
                                         v_row.kind, v_row.payload, p_op_id);
      if v_rows <> v_expected then
        raise exception 'rows_mismatch';
      end if;
    exception when others then
      v_note := 'فشل التنفيذ عند الموافقة: ' || sqlerrm;
      update public.applied_ops set status = 'rejected' where id = p_op_id;
      update public.review_queue r
      set status = 'rejected', decided_by = v_user, decision_note = v_note
      where r.op_id = p_op_id and r.status = 'pending';
      insert into public.review_decisions (id, shop_id, op_id, decision, rev_after, decided_at, decided_by)
      values (gen_random_uuid(), v_row.shop_id, p_op_id, 'rejected',
              (select s.rev from public.sales s where s.id = v_row.sale_id), now(), v_user)
      on conflict (op_id) do nothing;
      perform public.cascade_reject_sale(v_row.shop_id, v_row.sale_id, p_op_id, v_user,
                                        (select s.rev from public.sales s where s.id = v_row.sale_id),
                                        null, v_row.created_at);
      insert into public.op_log (id, shop_id, at, "by", kind, ref_type, ref_id, summary, scope, flags)
      values (
        gen_random_uuid(), v_row.shop_id, now(), v_user, 'review_decision', 'review', p_op_id,
        v_note, 'owner', jsonb_build_object('decision', 'rejected', 'reason', sqlerrm)
      );
      return jsonb_build_object('status', 'rejected', 'reason', 'execution_failed', 'op_id', p_op_id);
    end;

    insert into public.applied_ops (id, status, at)
    values (p_op_id, 'applied', now())
    on conflict (id) do update set status = 'applied';
  else
    update public.applied_ops set status = 'rejected' where id = p_op_id;
  end if;

  v_decision_word := case when p_decision = 'approve' then 'approved' else 'rejected' end;

  update public.review_queue r
  set status = v_decision_word, decided_by = v_user, decision_note = p_note
  where r.op_id = p_op_id and r.status = 'pending';
  get diagnostics v_decided = row_count;
  if v_decided <> 1 then
    return jsonb_build_object('status', 'rejected', 'reason', 'already_decided');
  end if;

  select s.rev into v_rev_after from public.sales s where s.id = v_row.sale_id;

  insert into public.review_decisions (id, shop_id, op_id, decision, rev_after, decided_at, decided_by)
  values (gen_random_uuid(), v_row.shop_id, p_op_id, v_decision_word, v_rev_after, now(), v_user)
  on conflict (op_id) do nothing;

  -- سلسلة الفاتورة على السيرفر (نفس دالة الرفض التلقائي).
  if p_decision = 'reject' then
    perform public.cascade_reject_sale(v_row.shop_id, v_row.sale_id, p_op_id, v_user, v_rev_after,
                                      'cascade_of:' || p_op_id, v_row.created_at);
  end if;

  insert into public.op_log (id, shop_id, at, "by", kind, ref_type, ref_id, summary, scope, flags)
  values (
    gen_random_uuid(), v_row.shop_id, now(), v_user, 'review_decision', 'review', p_op_id,
    p_decision || coalesce(': ' || nullif(btrim(p_note), ''), ''),
    'owner', jsonb_build_object('decision', p_decision, 'rev_after', v_rev_after)
  );

  return jsonb_build_object('status', 'decided', 'decision', p_decision, 'rows', v_rows,
                            'rev_after', v_rev_after);
end;
$$;

revoke all on function public.decide_review(uuid, text, text) from public;
revoke all on function public.decide_review(uuid, text, text) from anon;
grant execute on function public.decide_review(uuid, text, text) to authenticated;

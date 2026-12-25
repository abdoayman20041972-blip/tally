-- المرحلة ٣ (بند ٢): فحوص الحالة قبل أي كتابة بيع — مصدر واحد لـ`apply_operation`
-- و`decide_review`.
--
-- الترتيب إلزامي وهو نص الخطة: الشكل والصلاحيات في `validate_operation` (0048)،
-- وبعدها: هوية الجهاز ← وجود الفاتورة وحالتها ← الملكية ← owner_changed ←
-- sale_rev_conflict ← تباعد الأسطر ← الإجمالي ← الدفع والآجل ← انحراف التاريخ.
-- أي اختلاف في الأسطر بيرجّع مراجعة ومش بيوصل للفلوس.
--
-- `p_approved` = true لما المالك يوافق على عملية في المراجعة: فحصا انحراف السعر
-- ونافذة إلغاء التحصيل بيتخطوا (الموافقة نفسها هي القرار)، والباقي بيتحقق عادي.
--
-- الأكواد اللي بترجع مراجعة: owner_changed, sale_rev_conflict, business_date_skew,
-- price_drift, void_window_expired. الباقي رفض.
--
-- قاعدة المراجعة: المراجعة للحاجات اللي المالك له حق القرار فيها — بما فيها
-- قرارات عن حقائق بايتة (ساعة جهاز، استلام حصل). الرفض الصريح للحاجات اللي
-- مفيش قرار يخليها آمنة، لأن اللي هيتنفّذ مش اللي المالك بيبص له: `lines_diverged`
-- الحمولة اتبنت على أسطر مبقاش لها وجود.

create or replace function public.sale_precheck(
  p_shop uuid, p_user uuid, p_role text, p_kind text, p_payload jsonb,
  p_approved boolean default false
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
    -- الاستلام بيغيّر المالك فعلاً: بعد ما حد يستلم الفاتورة، المستلِم هو المالك
    -- والمنشئ الأصلي بيخرج — وإلا يقدر يلغي أو يقفل فاتورة مستلَمة. الشرط القديم
    -- كان AND بين «مش المنشئ» و«مش المستلِم»، فالمنشئ كان بيعدّي دايمًا
    -- (مراجعة ميوز جولة ٨). الموافقة على الاستلام نفسه بتتخطى الفحص لأن
    -- الملكية هي الحاجة اللي المالك بيقررها.
    if not (p_approved and p_kind = 'take_over_open_sale') then
      if v_sale.taken_over_by is not null then
        if v_sale.taken_over_by is distinct from p_user and p_role is distinct from 'owner' then
          return 'not_sale_owner';
        end if;
      elsif v_sale.created_by is distinct from p_user and p_role is distinct from 'owner' then
        return 'not_sale_owner';
      end if;
    end if;
    -- owner_changed: جهاز مختلف + استلام حصل فعلًا. جهاز مختلف بلا استلام مش
    -- owner_changed — ده كاشير على جهاز تاني بيفتح فاتورته هو.
    -- الموافقة بتنفّذ: المالك هو السلطة اللي الفحص ده بيحميها، فموافقته بتحل
    -- السبب نفسه. (صف المراجعة بيسجّل اللي طالب واللي اتغيّر.)
    if not p_approved
       and v_code is distinct from v_sale.owner_device_code
       and v_sale.taken_over_by is not null then
      return 'owner_changed';
    end if;
    -- الموافقة بتتنفّذ على حالة السيرفر الحالية، فمفيش مقارنة rev (الخطة:
    -- إعادة تأسيس base_rev من rev_after بعد القرار).
    if not p_approved and v_sale.rev <> (p_payload->>'base_rev')::int then
      return 'sale_rev_conflict';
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
  if p_kind in ('add_sale_line', 'update_sale_line') and not p_approved then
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
    if not p_approved and (v_date - v_entry.business_date) > 30 then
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
      return 'bad_payload';
    end if;
    select coalesce(sum(l.amount), 0) into v_adjusted
    from public.customer_ledger l
    where l.shop_id = p_shop and l.customer_id = (p_payload->>'customer_id')::uuid
      and l.reason = 'adjust';
    -- السقف على الرصيد الناتج كامل: الافتتاحي + التصحيحات المسجلة + الجديد.
    -- قبل كده الافتتاحي كان برّه الحساب، فتصحيح بقيمة الافتتاحي بيمرّ والرصيد
    -- بيتضاعف (مراجعة ميوز، ع-١٦).
    if abs(v_opening + v_adjusted + v_amount) > abs(v_opening) then
      return 'bad_payload';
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
    if not p_approved and v_skew > 1 then
      return 'business_date_skew';
    end if;
  end if;

  return null;
end;
$$;

revoke all on function public.sale_precheck(uuid, uuid, text, text, jsonb, boolean) from public;
revoke all on function public.sale_precheck(uuid, uuid, text, text, jsonb, boolean) from anon, authenticated;

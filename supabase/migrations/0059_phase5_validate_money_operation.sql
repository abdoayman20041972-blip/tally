-- المرحلة 5 (بند 2): تحقق الموردين والمشتريات والدفعات والدين.
--
-- كل فحص هنا بيرجع كود واحد من أكواد الكلاينت: `bad_payload` للشكل، و
-- `not_found` / `not_owner_row` / `rev_conflict` / `already_voided` / `bad_settle` /
-- `opening_exists` / `duplicate_payment` للحالة. التحقق بيقرا الصف الحالي،
-- فالقفل لازم يبقى قبل النداء ده — وده اللي بيعمله `apply_operation`.

-- شكل الـuuid: الفحص قبل التحويل عشان uuid غلط يبقى `bad_payload` مش استثناء.
create or replace function public.is_valid_uuid_text(p_value jsonb)
returns boolean
language sql
immutable
as $$
  select p_value is not null
    and jsonb_typeof(p_value) = 'string'
    and (p_value #>> '{}') ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$';
$$;

revoke all on function public.is_valid_uuid_text(jsonb) from public;
revoke all on function public.is_valid_uuid_text(jsonb) from anon, authenticated;

-- تليفون المورد بثلاث حالات: `null` = سيب القيمة زي ما هي (تعديل)، `''` = امسحها،
-- وغير كده 3..32 حرف بالشكل المسموح. الفحص القديم كان بيعتبر `''` خطأ، فمسح
-- التليفون من الفورم كان بيترفض؛ وكان بيطبق الـregex على النص قبل `btrim`
-- (جولة الفحص الخارجي، متوسط-5 ومنخفض-9).
create or replace function public.is_valid_phone_text(p_value jsonb)
returns boolean
language sql
immutable
as $$
  select p_value is null
    or jsonb_typeof(p_value) = 'null'
    or (
      jsonb_typeof(p_value) = 'string'
      and (
        char_length(btrim(p_value #>> '{}')) = 0
        or (
          char_length(btrim(p_value #>> '{}')) between 3 and 32
          and btrim(p_value #>> '{}') ~ '^[0-9+][0-9 +()-]*$'
        )
      )
    );
$$;

revoke all on function public.is_valid_phone_text(jsonb) from public;
revoke all on function public.is_valid_phone_text(jsonb) from anon, authenticated;

create or replace function public.validate_phase5_money_operation(
  p_shop uuid, p_role text, p_kind text, p_payload jsonb
)
returns text
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_supplier uuid;
  v_purchase public.purchases%rowtype;
  v_payment public.supplier_payments%rowtype;
  v_base_rev int;
  v_settle text;
  v_cap int;
begin
  -- جولة موس 2 (عالي-2): مسار موافقة المالك (`decide_review`) بينادي التحقق
  -- والتنفيذ من غير قفل المرحلة 5، فقرارين متزامنين كانوا يقدروا يكتبوا رجوع
  -- نقدي مرتين. القفل هنا بيغطي المسارين: `apply_operation` قافل أصلًا والقفل
  -- قابل لإعادة الدخول في نفس المعاملة، فالسلوك المباشر ما بيتغيرش.
  perform public.phase5_lock(p_shop, 'suppliers');
  -- `base_rev` إلزامي في أنواع التعديل، ورقم صحيح غير سالب.
  if p_kind in ('update_supplier', 'set_supplier_active', 'edit_purchase', 'void_purchase',
                'edit_supplier_payment', 'void_supplier_payment') then
    if not public.is_valid_piastres(p_payload->'base_rev', 0, 100000000) then
      return 'bad_payload';
    end if;
    v_base_rev := (p_payload->>'base_rev')::int;
  end if;

  -- ---------- الموردين ----------
  if p_kind = 'create_supplier' then
    if not public.is_valid_uuid_text(p_payload->'supplier_id') then
      return 'bad_payload';
    end if;
    if not public.is_valid_text(p_payload->'name', 80) then
      return 'bad_payload';
    end if;
    if public.p5_has(p_payload, 'phone') and not public.is_valid_phone_text(p_payload->'phone') then
      return 'bad_payload';
    end if;
    if public.p5_has(p_payload, 'note') and not public.is_valid_optional_text(p_payload->'note', 500) then
      return 'bad_payload';
    end if;
    return null;
  end if;

  if p_kind in ('update_supplier', 'set_supplier_active',
                'record_supplier_opening_balance', 'adjust_supplier_debt') then
    if not public.is_valid_uuid_text(p_payload->'supplier_id') then
      return 'bad_payload';
    end if;
    v_supplier := (p_payload->>'supplier_id')::uuid;
    if not exists (
      select 1 from public.suppliers s where s.id = v_supplier and s.shop_id = p_shop
    ) then
      return 'not_found';
    end if;
  end if;

  if p_kind = 'update_supplier' then
    if not exists (
      select 1 from public.suppliers s
      where s.id = v_supplier and s.shop_id = p_shop and s.rev = v_base_rev
    ) then
      return 'rev_conflict';
    end if;
    if not (public.p5_has(p_payload, 'name') or public.p5_has(p_payload, 'phone') or public.p5_has(p_payload, 'note')) then
      return 'bad_payload';
    end if;
    if public.p5_has(p_payload, 'name') and not public.is_valid_text(p_payload->'name', 80) then
      return 'bad_payload';
    end if;
    if public.p5_has(p_payload, 'phone') and not public.is_valid_phone_text(p_payload->'phone') then
      return 'bad_payload';
    end if;
    if public.p5_has(p_payload, 'note') and not public.is_valid_optional_text(p_payload->'note', 500) then
      return 'bad_payload';
    end if;
    return null;
  end if;

  if p_kind = 'set_supplier_active' then
    if jsonb_typeof(p_payload->'active') <> 'boolean' then
      return 'bad_payload';
    end if;
    if not exists (
      select 1 from public.suppliers s
      where s.id = v_supplier and s.shop_id = p_shop and s.rev = v_base_rev
    ) then
      return 'rev_conflict';
    end if;
    return null;
  end if;

  -- ---------- الرصيد الافتتاحي وتعديل الدين ----------
  if p_kind = 'record_supplier_opening_balance' then
    if not public.is_valid_uuid_text(p_payload->'entry_id') then
      return 'bad_payload';
    end if;
    if not public.is_valid_signed_piastres(p_payload->'amount', 100000000) then
      return 'bad_payload';
    end if;
    if (p_payload->>'amount')::bigint = 0 then
      return 'bad_payload';
    end if;
    if not public.is_valid_date_text(p_payload->'business_date') then
      return 'bad_payload';
    end if;
    if public.p5_has(p_payload, 'note') and not public.is_valid_optional_text(p_payload->'note', 500) then
      return 'bad_payload';
    end if;
    if exists (
      select 1 from public.supplier_ledger l
      where l.shop_id = p_shop and l.supplier_id = v_supplier and l.reason = 'opening_balance'
    ) then
      return 'opening_exists';
    end if;
    return null;
  end if;

  if p_kind = 'adjust_supplier_debt' then
    if not public.is_valid_signed_piastres(p_payload->'amount', 100000000) then
      return 'bad_payload';
    end if;
    if (p_payload->>'amount')::bigint = 0 then
      return 'bad_payload';
    end if;
    if not public.is_valid_text(p_payload->'reason', 500) then
      return 'bad_payload';
    end if;
    if not public.is_valid_date_text(p_payload->'business_date') then
      return 'bad_payload';
    end if;
    return null;
  end if;

  -- ---------- المشتريات ----------
  if p_kind in ('record_purchase', 'edit_purchase', 'void_purchase') then
    if not public.is_valid_uuid_text(p_payload->'purchase_id') then
      return 'bad_payload';
    end if;

    if p_kind <> 'record_purchase' then
      select * into v_purchase from public.purchases p
      where p.id = (p_payload->>'purchase_id')::uuid and p.shop_id = p_shop;
      if v_purchase.id is null then
        return 'not_found';
      end if;
      if v_purchase.status = 'void' then
        return 'already_voided';
      end if;
      if v_purchase.rev <> v_base_rev then
        return 'rev_conflict';
      end if;
      -- الملكية: الكاشير بيعدّل/يلغي اللي هو عمله بس، والمالك أي حاجة (قرار بند 6).
      if p_role is distinct from 'owner' and v_purchase.created_by is distinct from auth.uid() then
        return 'not_owner_row';
      end if;
    end if;

    if p_kind in ('record_purchase', 'edit_purchase') and public.p5_has(p_payload, 'supplier_id') then
      if not public.is_valid_uuid_text(p_payload->'supplier_id') then
        return 'bad_payload';
      end if;
      if not exists (
        select 1 from public.suppliers s
        where s.id = (p_payload->>'supplier_id')::uuid and s.shop_id = p_shop
      ) then
        return 'not_found';
      end if;
      -- مورد موقوف ما يقبلش شراء جديد، ولا استقبال شراء قائم منقول ليه
      -- (جولة موس 2، متوسط): المورد الموقوف كان بيستقبل شراء منقول في التعديل.
      if (p_kind = 'record_purchase'
          or (p_payload->>'supplier_id')::uuid is distinct from v_purchase.supplier_id)
         and not exists (
        select 1 from public.suppliers s
        where s.id = (p_payload->>'supplier_id')::uuid and s.shop_id = p_shop and s.active
      ) then
        return 'supplier_inactive';
      end if;
    elsif p_kind = 'record_purchase' then
      return 'bad_payload';
    end if;

    if p_kind = 'record_purchase' then
      if not public.is_valid_date_text(p_payload->'business_date') then
        return 'bad_payload';
      end if;
    end if;

    if public.p5_has(p_payload, 'total') then
      if not public.is_valid_piastres(p_payload->'total', 1, 100000000) then
        return 'bad_amount';
      end if;
    elsif p_kind = 'record_purchase' then
      return 'bad_payload';
    end if;

    if public.p5_has(p_payload, 'heads') and not public.is_valid_piastres(p_payload->'heads', 0, 100000) then
      return 'bad_qty';
    end if;
    if public.p5_has(p_payload, 'net_grams')
       and not public.is_valid_piastres(p_payload->'net_grams', 0, 10000000) then
      return 'bad_qty';
    end if;
    if public.p5_has(p_payload, 'price_per_kg')
       and not public.is_valid_piastres(p_payload->'price_per_kg', 0, 10000000) then
      return 'bad_price';
    end if;
    if public.p5_has(p_payload, 'paid') and not public.is_valid_piastres(p_payload->'paid', 0, 100000000) then
      return 'bad_amount';
    end if;

    if p_kind = 'record_purchase' then
      -- الدفع الأكبر من الإجمالي مرفوض في **إنشاء الشراء**، ومسموح في
      -- `record_supplier_payment` (قرار المرحلة): `purchases.paid` عليه قيد
      -- `paid <= total` من 0008 على main، والقيد ده هو اللي بيحمي حساب الرجوع.
      -- الفرق إن الدفعة الزيادة بتتسجل كدفعة غير مربوطة أو كدفعة على الشراء
      -- بعد إنشائه، والواجهة بتحذر قبل الإرسال (`purchasePaidTooBig`).
      if coalesce((p_payload->>'paid')::int, 0) > coalesce((p_payload->>'total')::int, 0) then
        return 'bad_amount';
      end if;
      if coalesce((p_payload->>'paid')::int, 0) > 0 then
        if not public.is_valid_uuid_text(p_payload->'payment_id') then
          return 'bad_payload';
        end if;
        if exists (
          select 1 from public.supplier_payments sp
          where sp.id = (p_payload->>'payment_id')::uuid
        ) then
          return 'duplicate_payment';
        end if;
      end if;
      if public.p5_has(p_payload, 'note') and not public.is_valid_optional_text(p_payload->'note', 500) then
        return 'bad_payload';
      end if;
    end if;

    if p_kind in ('edit_purchase', 'void_purchase') then
      if public.p5_has(p_payload, 'settle') then
        v_settle := p_payload->>'settle';
        if v_settle is null or v_settle not in ('refund', 'credit') then
          return 'bad_settle';
        end if;
      elsif p_kind = 'void_purchase' then
        return 'bad_settle';
      end if;
      if public.p5_has(p_payload, 'refund_amount')
         and not public.is_valid_piastres(p_payload->'refund_amount', 0, 100000000) then
        return 'bad_amount';
      end if;
      -- حمولة متناقضة: إلغاء بـcredit (رصيد) مع مبلغ رجوع نقدي صريح — التنفيذ
      -- كان بيتجاهل المبلغ في صمت (جولة موس 2، منخفض).
      if p_kind = 'void_purchase' and p_payload->>'settle' = 'credit'
         and public.p5_has(p_payload, 'refund_amount')
         and jsonb_typeof(p_payload->'refund_amount') <> 'null' then
        return 'bad_payload';
      end if;
      -- جولة موس 1 (عالي-1): السقف ما كانش بيتطبق على المبلغ الصريح، فكان ممكن
      -- يترجع نقد أكتر من اللي اتدفع. السقف في الإلغاء = صافي المدفوع على الشراء،
      -- وفي التعديل = الأقل من (صافي المدفوع، الفرق اللي الإجمالي قلّ بيه).
      if public.p5_has(p_payload, 'refund_amount')
         and jsonb_typeof(p_payload->'refund_amount') <> 'null' then
        if p_kind = 'void_purchase' then
          -- السقف = الأقل من (صافي المدفوع، إجمالي الشراء): دفعة أكبر من الإجمالي
          -- مسموحة، والزيادة رصيد عند المورد ما بترجعش نقد من إلغاء الشراء.
          v_cap := least(
            greatest(public.purchase_paid_net(p_shop, v_purchase.id), 0),
            v_purchase.total
          );
        elsif p_payload->>'settle' = 'refund' and public.p5_has(p_payload, 'total') then
          v_cap := least(
            greatest(public.purchase_paid_net(p_shop, v_purchase.id), 0),
            greatest(v_purchase.total - (p_payload->>'total')::int, 0)
          );
        else
          v_cap := 0;
        end if;
        if (p_payload->>'refund_amount')::int > v_cap then
          return 'refund_over_cap';
        end if;
      end if;
      -- سبب إجباري في تعديل وإلغاء الشراء (قرار المالك، جولة موس 4): إلغاء على
      -- مسار الفلوس من غير سبب هو الحاجة الوحيدة اللي المحل ما يقدرش يعيد بناءها.
      if not public.is_valid_text(p_payload->'reason', 500) then
        return 'reason_required';
      end if;
      -- تغيير المورد مع settle/refund_amount: الفرع بيحوّل النقد للمورد الجديد
      -- كله، فالطلب النقدي كان بيتنفذ كرصيد في صمت (جولة موس 2، متوسط).
      if p_kind = 'edit_purchase' and public.p5_has(p_payload, 'supplier_id')
         and (p_payload->>'supplier_id')::uuid is distinct from v_purchase.supplier_id
         and (public.p5_has(p_payload, 'settle')
              or (public.p5_has(p_payload, 'refund_amount')
                  and jsonb_typeof(p_payload->'refund_amount') <> 'null')) then
        return 'bad_payload';
      end if;
    end if;
    return null;
  end if;

  -- ---------- الدفعات ----------
  if p_kind = 'record_supplier_payment' then
    if not public.is_valid_uuid_text(p_payload->'payment_id') then
      return 'bad_payload';
    end if;
    if not public.is_valid_piastres(p_payload->'amount', 1, 100000000) then
      return 'bad_amount';
    end if;
    if not public.is_valid_date_text(p_payload->'business_date') then
      return 'bad_payload';
    end if;
    -- جولة موس 1 (عالي-2): المورد نفسه ما كانش بيتفحص — مورد من محل تاني كان
    -- بيعدّي الـFK ويكتب قيد في محلنا، ودفعة على شراء مورد مختلف كانت بتلخبط
    -- `purchase_paid_net` وحساب الإلغاء.
    if not public.is_valid_uuid_text(p_payload->'supplier_id') then
      return 'bad_payload';
    end if;
    if not exists (
      select 1 from public.suppliers s
      where s.id = (p_payload->>'supplier_id')::uuid and s.shop_id = p_shop
    ) then
      return 'not_found';
    end if;
    if public.p5_has(p_payload, 'purchase_id') and jsonb_typeof(p_payload->'purchase_id') <> 'null' then
      if not public.is_valid_uuid_text(p_payload->'purchase_id') then
        return 'bad_payload';
      end if;
      if not exists (
        select 1 from public.purchases p
        where p.id = (p_payload->>'purchase_id')::uuid and p.shop_id = p_shop and p.status = 'final'
      ) then
        return 'not_found';
      end if;
      if not exists (
        select 1 from public.purchases p
        where p.id = (p_payload->>'purchase_id')::uuid and p.shop_id = p_shop
          and p.supplier_id = (p_payload->>'supplier_id')::uuid
      ) then
        return 'supplier_mismatch';
      end if;
    end if;
    if public.p5_has(p_payload, 'note') and not public.is_valid_optional_text(p_payload->'note', 500) then
      return 'bad_payload';
    end if;
    if exists (
      select 1 from public.supplier_payments sp where sp.id = (p_payload->>'payment_id')::uuid
    ) then
      return 'duplicate_payment';
    end if;
    return null;
  end if;

  if p_kind in ('edit_supplier_payment', 'void_supplier_payment') then
    if not public.is_valid_uuid_text(p_payload->'payment_id') then
      return 'bad_payload';
    end if;
    select * into v_payment from public.supplier_payments sp
    where sp.id = (p_payload->>'payment_id')::uuid and sp.shop_id = p_shop;
    if v_payment.id is null then
      return 'not_found';
    end if;
    if v_payment.rev <> v_base_rev then
      return 'rev_conflict';
    end if;
    if p_role is distinct from 'owner' and v_payment.created_by is distinct from auth.uid() then
      return 'not_owner_row';
    end if;
    -- جولة موس 1 (عالي-3): صفوف الرجوع (`in`) مش دفعات، فإلغاؤها أو تعديلها كان
    -- بيكتب رجوع تاني ويكسر الرصيد. القابل للتعديل والإلغاء هو الدفعة الأصلية بس.
    if v_payment.direction <> 'out' then
      return 'not_reversible';
    end if;
    -- جولة موس 2 (عالي-1): إلغاء الشراء بيرجّع صافي المدفوع، فالدفعة الأصلية
    -- لوحدها كانت لسه قابلة للإلغاء بعده — رجوع نقدي مرتين لنفس الفلوس.
    -- جولة موس 4: الحارس مش «أي رجوع سابق» — ده كان بيمنع تصحيحات مشروعة (إلغاء
    -- دفعة تانية، تعديل نفس الدفعة مرتين، دفعة المورد الجديد بعد تغيير المورد).
    -- القاعدة: الشراء الملغي ما يتعكش، والعكس سقفه صافي المدفوع الحالي على الشراء.
    if v_payment.purchase_id is not null then
      if exists (
        select 1 from public.purchases p
        where p.id = v_payment.purchase_id and p.shop_id = p_shop and p.status = 'void'
      ) then
        return 'purchase_voided';
      end if;
      -- جولة موس 5: السقف بيتحسب من صافي المدفوع على الشراء كله، فبعد تغيير
      -- المورد الدفعة القديمة كانت بتعدّي السقف (الرجوع القديم + الدفعة الجديدة
      -- بيساووا بعض) وتكتب رجوع تاني ودين وهمي على المورد القديم. الدفعة لازم
      -- تكون لمورد الشراء الحالي.
      if not exists (
        select 1 from public.purchases p
        where p.id = v_payment.purchase_id and p.shop_id = p_shop
          and p.supplier_id = v_payment.supplier_id
      ) then
        return 'supplier_mismatch';
      end if;
      v_cap := greatest(public.purchase_paid_net(p_shop, v_payment.purchase_id), 0);
      if p_kind = 'void_supplier_payment' then
        if v_payment.amount > v_cap then
          return 'refund_over_cap';
        end if;
      elsif v_payment.amount - (p_payload->>'amount')::int > v_cap then
        -- تعديل: العكس = القديمة − الجديدة، وسقفه صافي المدفوع الحالي.
        return 'refund_over_cap';
      end if;
    end if;
    -- الإلغاء مرة واحدة: القيد المقابل بيربط بـ`reversed_ref_id`، والفهرس الفريد
    -- على العمود ده هو اللي بيمنع الإلغاء المزدوج.
    if exists (
      select 1 from public.supplier_ledger l
      join public.supplier_ledger r on r.reversed_ref_id = l.id
      where l.shop_id = p_shop and l.ref_id = v_payment.id and l.reason = 'payment'
    ) then
      return 'already_voided';
    end if;
    if p_kind = 'edit_supplier_payment' then
      if not public.is_valid_piastres(p_payload->'amount', 1, 100000000) then
        return 'bad_amount';
      end if;
    end if;
    -- نفس القاعدة على الدفعات: سبب إجباري.
    if not public.is_valid_text(p_payload->'reason', 500) then
      return 'reason_required';
    end if;
    return null;
  end if;

  return 'unknown_kind';
end;
$$;

revoke all on function public.validate_phase5_money_operation(uuid, text, text, jsonb) from public;
revoke all on function public.validate_phase5_money_operation(uuid, text, text, jsonb) from anon, authenticated;

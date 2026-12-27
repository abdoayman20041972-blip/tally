-- المرحلة 5 (بند 3 و5): تنفيذ عمليات الموردين والمشتريات والدفعات والدين.
--
-- كل نوع هنا بيكتب كل حاجة في نفس المعاملة: الصف + قيد الدفتر + صف الدفعة (لو
-- فيه نقد) + `entity_revisions` + `op_log`. مفيش كتابة على مراحل، ومفيش صف نقد
-- من غير قيد مقابل (القسم 1 من الخطة).
--
-- الأقفال: قفل المحل الاستشاري الأول (زي 0031)، وبعده قفل صف المورد
-- (`select ... for update`) قبل أي تغيير في رصيده — فعمليتين على نفس المورد
-- بيستنوا بعض، والرصيد بيتقرا بعد القفل مش قبله.

create or replace function public.execute_phase5_money_operation(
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
  v_supplier uuid;
  v_new_supplier uuid;
  v_purchase public.purchases%rowtype;
  v_payment public.supplier_payments%rowtype;
  v_before jsonb;
  v_after jsonb;
  v_summary text;
  v_ref_type text;
  v_ref_id uuid;
  v_flags jsonb := '{}'::jsonb;
  v_at timestamptz;
  v_date date;
  v_total int;
  v_new_total int;
  v_paid int;
  v_refund int;
  v_amount int;
  v_ledger uuid;
  v_new_payment uuid;
  v_refund_payment uuid;
  v_settle text;
  v_reason text;
  v_note text;
begin
  v_at := public.safe_timestamptz(p_payload->>'performed_at');
  v_reason := nullif(btrim(coalesce(p_payload->>'reason', '')), '');
  v_note := nullif(btrim(coalesce(p_payload->>'note', '')), '');

  -- قفل المحل: كل عمليات الموردين بتمشي بالتوالي داخل المحل الواحد.
  perform public.phase5_lock(p_shop, 'suppliers');

  -- ---------- الموردين ----------
  if p_kind = 'create_supplier' then
    v_entity := (p_payload->>'supplier_id')::uuid;
    insert into public.suppliers (id, shop_id, name, phone, note, active, created_by)
    values (
      v_entity, p_shop, btrim(p_payload->>'name'),
      nullif(btrim(coalesce(p_payload->>'phone', '')), ''),
      nullif(btrim(coalesce(p_payload->>'note', '')), ''), true, p_user
    );
    get diagnostics v_rows = row_count;
    v_after := public.supplier_snapshot(v_entity);
    perform public.write_entity_revision(p_shop, 'supplier', v_entity, null, v_after, p_kind, p_user, p_op_id);
    v_summary := 'مورد جديد: ' || (v_after->>'name');
    v_ref_type := 'supplier';
    v_ref_id := v_entity;
  elsif p_kind = 'update_supplier' then
    v_entity := (p_payload->>'supplier_id')::uuid;
    perform 1 from public.suppliers s where s.id = v_entity and s.shop_id = p_shop for update;
    v_before := public.supplier_snapshot(v_entity);
    -- `p5_has` مش `?`: المفتاح اللي قيمته `null` معناه «سيب القيمة زي ما هي»،
    -- والنص الفاضي (`''`) معناه «امسحها». الاختبار بوجود المفتاح كان بيمسح
    -- التليفون والملاحظة لما العميل يبعت تعديل جزئي (متوسط-5).
    update public.suppliers s
    set name = case when public.p5_has(p_payload, 'name')
                    then btrim(p_payload->>'name') else s.name end,
        phone = case when public.p5_has(p_payload, 'phone')
                     then nullif(btrim(coalesce(p_payload->>'phone', '')), '') else s.phone end,
        note = case when public.p5_has(p_payload, 'note')
                    then nullif(btrim(coalesce(p_payload->>'note', '')), '') else s.note end,
        rev = s.rev + 1
    where s.id = v_entity and s.shop_id = p_shop;
    get diagnostics v_rows = row_count;
    v_after := public.supplier_snapshot(v_entity);
    if v_before is distinct from v_after then
      perform public.write_entity_revision(p_shop, 'supplier', v_entity, v_before, v_after, p_kind, p_user, p_op_id);
    end if;
    v_summary := 'تعديل مورد: ' || (v_after->>'name');
    v_ref_type := 'supplier';
    v_ref_id := v_entity;
  elsif p_kind = 'set_supplier_active' then
    v_entity := (p_payload->>'supplier_id')::uuid;
    perform 1 from public.suppliers s where s.id = v_entity and s.shop_id = p_shop for update;
    v_before := public.supplier_snapshot(v_entity);
    update public.suppliers s
    set active = (p_payload->'active')::boolean, rev = s.rev + 1
    where s.id = v_entity and s.shop_id = p_shop;
    get diagnostics v_rows = row_count;
    v_after := public.supplier_snapshot(v_entity);
    if v_before is distinct from v_after then
      perform public.write_entity_revision(p_shop, 'supplier', v_entity, v_before, v_after, p_kind, p_user, p_op_id);
    end if;
    v_summary := case when (v_after->>'active') = 'true' then 'تفعيل مورد: ' else 'إيقاف مورد: ' end
                 || (v_after->>'name');
    v_ref_type := 'supplier';
    v_ref_id := v_entity;

  -- ---------- الرصيد الافتتاحي وتعديل الدين ----------
  elsif p_kind = 'record_supplier_opening_balance' then
    v_supplier := (p_payload->>'supplier_id')::uuid;
    v_amount := (p_payload->>'amount')::int;
    v_date := (p_payload->>'business_date')::date;
    perform 1 from public.suppliers s where s.id = v_supplier and s.shop_id = p_shop for update;
    v_ledger := public.write_supplier_ledger(
      p_shop, p_user, v_supplier, v_amount, 'opening_balance',
      (p_payload->>'entry_id')::uuid, null, v_date, v_at, v_note, null
    );
    v_after := jsonb_build_object('amount', v_amount, 'reason', 'opening_balance', 'business_date', v_date);
    perform public.write_entity_revision(p_shop, 'supplier_ledger', v_ledger, null, v_after, p_kind, p_user, p_op_id);
    v_flags := jsonb_build_object('ledger_id', v_ledger, 'amount', v_amount,
      'balance_after', (select coalesce(sum(l.amount), 0) from public.supplier_ledger l where l.shop_id = p_shop and l.supplier_id = v_supplier));
    v_summary := 'رصيد افتتاحي لمورد: ' || public.p5_money_text(v_amount);
    v_ref_type := 'supplier';
    v_ref_id := v_supplier;
    v_rows := 1;
  elsif p_kind = 'adjust_supplier_debt' then
    v_supplier := (p_payload->>'supplier_id')::uuid;
    v_amount := (p_payload->>'amount')::int;
    v_date := (p_payload->>'business_date')::date;
    perform 1 from public.suppliers s where s.id = v_supplier and s.shop_id = p_shop for update;
    v_ledger := public.write_supplier_ledger(
      p_shop, p_user, v_supplier, v_amount, 'adjust', p_op_id, null, v_date, v_at, null, v_reason
    );
    v_after := jsonb_build_object('amount', v_amount, 'reason', 'adjust', 'reason_text', v_reason);
    perform public.write_entity_revision(p_shop, 'supplier_ledger', v_ledger, null, v_after, p_kind, p_user, p_op_id);
    v_flags := jsonb_build_object('ledger_id', v_ledger, 'amount', v_amount, 'reason_text', v_reason,
      'balance_after', (select coalesce(sum(l.amount), 0) from public.supplier_ledger l where l.shop_id = p_shop and l.supplier_id = v_supplier));
    v_summary := 'تعديل دين مورد: ' || public.p5_money_text(v_amount) || ' — ' || coalesce(v_reason, '');
    v_ref_type := 'supplier';
    v_ref_id := v_supplier;
    v_rows := 1;

  -- ---------- المشتريات ----------
  elsif p_kind = 'record_purchase' then
    v_entity := (p_payload->>'purchase_id')::uuid;
    v_supplier := (p_payload->>'supplier_id')::uuid;
    v_date := (p_payload->>'business_date')::date;
    v_total := (p_payload->>'total')::int;
    v_paid := coalesce((p_payload->>'paid')::int, 0);
    perform 1 from public.suppliers s where s.id = v_supplier and s.shop_id = p_shop for update;
    insert into public.purchases
      (id, shop_id, supplier_id, bought_at, business_date, heads, net_grams, price_per_kg,
       total, paid, status, note, created_by)
    values
      (v_entity, p_shop, v_supplier, v_at, v_date,
       coalesce((p_payload->>'heads')::int, 0), coalesce((p_payload->>'net_grams')::int, 0),
       coalesce((p_payload->>'price_per_kg')::int, 0), v_total, v_paid, 'final', v_note, p_user);
    get diagnostics v_rows = row_count;
    -- قيد الائتمان أولًا، وبعده الدفعة: الاتنين بيمشوا على نفس صف المورد المقفول.
    perform public.write_supplier_ledger(
      p_shop, p_user, v_supplier, v_total, 'purchase_credit', v_entity, null, v_date, v_at, v_note, null
    );
    if v_paid > 0 then
      perform public.write_supplier_payment(
        (p_payload->>'payment_id')::uuid, p_shop, p_user, v_supplier, v_entity,
        'payment', 'out', v_paid, v_date, v_at, null
      );
    end if;
    -- `purchases.paid` كاش مشتق من الدفتر، مش مصدر تاني: بيتحدّث هنا من
    -- `purchase_paid_net` وبس، ومفيش مسار بيكتبه من الحمولة بعد كده.
    -- **ومقيّد بالإجمالي**: 0008 بيحط `paid <= total`، والدفعة الأكبر من
    -- الإجمالي مسموحة (بتبقى رصيد عند المورد في الدفتر) — فالكاش بيتقصّ على
    -- الإجمالي بدل ما الكتابة ترمي انتهاك القيد وتتحول لمراجعة server_error
    -- وتضيع الدفعة (جولة موس، عالي-2).
    update public.purchases p
    set paid = least(greatest(public.purchase_paid_net(p_shop, v_entity), 0), p.total)
    where p.id = v_entity and p.shop_id = p_shop;
    v_after := public.purchase_snapshot(v_entity);
    perform public.write_entity_revision(p_shop, 'purchase', v_entity, null, v_after, p_kind, p_user, p_op_id);
    v_flags := jsonb_build_object(
      'total', v_total, 'paid', v_paid,
      'balance_after', (select coalesce(sum(l.amount), 0) from public.supplier_ledger l where l.shop_id = p_shop and l.supplier_id = v_supplier)
    );
    v_summary := 'شراء بمبلغ ' || public.p5_money_text(v_total) || ' — مدفوع ' || public.p5_money_text(v_paid);
    v_ref_type := 'purchase';
    v_ref_id := v_entity;

  elsif p_kind = 'edit_purchase' then
    v_entity := (p_payload->>'purchase_id')::uuid;
    select * into v_purchase from public.purchases p
    where p.id = v_entity and p.shop_id = p_shop for update;
    v_before := public.purchase_snapshot(v_entity);
    v_new_supplier := coalesce((p_payload->>'supplier_id')::uuid, v_purchase.supplier_id);
    v_new_total := coalesce((p_payload->>'total')::int, v_purchase.total);
    -- `business_date` مش مفتاح في عقد `edit_purchase` (0058)، فالقراءة القديمة
    -- كانت كود ميت بيرجع دايمًا تاريخ الشراء (منخفض-8). التاريخ ده بيخص الشراء
    -- نفسه؛ حركة النقد الناتجة بتتأرخ وقت حدوثها تحت.
    v_date := v_purchase.business_date;
    v_settle := p_payload->>'settle';

    if v_new_supplier is distinct from v_purchase.supplier_id then
      -- تغيير المورد (بند 2): القديم بيتقفل بالكامل والنقد اللي اتدفع بيرجع منه،
      -- والجديد بياخد نفس الإجمالي ودفعة مساوية. الرصيد في الناحية الجديدة صح.
      perform 1 from public.suppliers s where s.id = v_purchase.supplier_id and s.shop_id = p_shop for update;
      perform 1 from public.suppliers s where s.id = v_new_supplier and s.shop_id = p_shop for update;
      v_paid := public.purchase_paid_net(p_shop, v_entity);
      perform public.write_supplier_ledger(
        p_shop, p_user, v_purchase.supplier_id, -v_purchase.total, 'purchase_adjust',
        v_entity, null, v_date, v_at, null, 'تغيير المورد'
      );
      if v_paid > 0 then
        perform public.write_supplier_payment(
          gen_random_uuid(), p_shop, p_user, v_purchase.supplier_id, v_entity,
          'supplier_refund', 'in', v_paid,
          (v_at at time zone 'Africa/Cairo')::date, v_at, 'رجوع فلوس من المورد القديم'
        );
      end if;
      perform public.write_supplier_ledger(
        p_shop, p_user, v_new_supplier, v_new_total, 'purchase_adjust',
        v_entity, null, v_date, v_at, null, 'تغيير المورد'
      );
      if v_paid > 0 then
        perform public.write_supplier_payment(
          gen_random_uuid(), p_shop, p_user, v_new_supplier, v_entity,
          'payment', 'out', v_paid,
          (v_at at time zone 'Africa/Cairo')::date, v_at, 'دفعة على المورد الجديد'
        );
      end if;
    elsif v_new_total <> v_purchase.total then
      perform 1 from public.suppliers s where s.id = v_new_supplier and s.shop_id = p_shop for update;
      perform public.write_supplier_ledger(
        p_shop, p_user, v_new_supplier, v_new_total - v_purchase.total, 'purchase_adjust',
        v_entity, null, v_date, v_at, null, v_reason
      );
      -- الإجمالي قلّ: الفرق اللي بقى رصيد لينا بيتحسم نقدًا لو المستخدم طلب
      -- `settle: refund`. السقف هو الفرق نفسه، والافتراضي أقل من (المدفوع، الفرق).
      if v_settle = 'refund' and v_new_total < v_purchase.total then
        v_refund := coalesce(
          (p_payload->>'refund_amount')::int,
          least(greatest(public.purchase_paid_net(p_shop, v_entity), 0), v_purchase.total - v_new_total)
        );
        if v_refund > 0 then
          -- النقد بيتأرخ وقت حدوثه (القاهرة) مش بتاريخ الشراء الأصلي؛ الرابط
          -- للشراء محفوظ في `supplier_payments.purchase_id`.
          perform public.write_supplier_payment(
            gen_random_uuid(), p_shop, p_user, v_new_supplier, v_entity,
            'purchase_refund', 'in', v_refund,
            (v_at at time zone 'Africa/Cairo')::date, v_at, 'فرق تعديل الشراء'
          );
        end if;
      end if;
    end if;

    update public.purchases p
    set supplier_id = v_new_supplier,
        total = v_new_total,
        heads = coalesce((p_payload->>'heads')::int, p.heads),
        net_grams = coalesce((p_payload->>'net_grams')::int, p.net_grams),
        price_per_kg = coalesce((p_payload->>'price_per_kg')::int, p.price_per_kg),
        business_date = v_date,
        rev = p.rev + 1
    where p.id = v_entity and p.shop_id = p_shop;
    get diagnostics v_rows = row_count;
    update public.purchases p
    set paid = least(greatest(public.purchase_paid_net(p_shop, v_entity), 0), p.total)
    where p.id = v_entity and p.shop_id = p_shop;
    v_after := public.purchase_snapshot(v_entity);
    perform public.write_entity_revision(p_shop, 'purchase', v_entity, v_before, v_after, p_kind, p_user, p_op_id);
    v_flags := jsonb_build_object(
      'total_before', v_purchase.total, 'total_after', v_new_total,
      'balance_after', (select coalesce(sum(l.amount), 0) from public.supplier_ledger l where l.shop_id = p_shop and l.supplier_id = v_new_supplier)
    );
    v_summary := 'تعديل شراء: ' || public.p5_money_text(v_purchase.total) || ' ← ' || public.p5_money_text(v_new_total);
    v_ref_type := 'purchase';
    v_ref_id := v_entity;

  elsif p_kind = 'void_purchase' then
    v_entity := (p_payload->>'purchase_id')::uuid;
    select * into v_purchase from public.purchases p
    where p.id = v_entity and p.shop_id = p_shop for update;
    v_before := public.purchase_snapshot(v_entity);
    v_date := v_purchase.business_date;
    v_settle := p_payload->>'settle';
    perform 1 from public.suppliers s where s.id = v_purchase.supplier_id and s.shop_id = p_shop for update;
    update public.purchases p
    set status = 'void', voided_at = now(), voided_by = p_user,
        void_reason = v_reason, rev = p.rev + 1
    where p.id = v_entity and p.shop_id = p_shop;
    get diagnostics v_rows = row_count;
    -- إلغاء الشراء قيد واحد بس: `purchase_void`. مفيش `payment_reversal` هنا —
    -- ده كان سبب ازدواج الرصيد في جولة 4، والفلوس اللي بترجع بتتكتب
    -- `purchase_refund` بقيمتها الفعلية.
    perform public.write_supplier_ledger(
      p_shop, p_user, v_purchase.supplier_id, -v_purchase.total, 'purchase_void',
      v_entity, null, v_date, v_at, null, v_reason
    );
    if v_settle = 'refund' then
      -- الافتراضي = الأقل من (صافي المدفوع، إجمالي الشراء): دفعة أكبر من الإجمالي
      -- مسموحة وبتبقى رصيد عند المورد، وما بترجعش نقد من الإلغاء.
      v_refund := coalesce(
        (p_payload->>'refund_amount')::int,
        least(greatest(public.purchase_paid_net(p_shop, v_entity), 0), v_purchase.total)
      );
      if v_refund > 0 then
        perform public.write_supplier_payment(
          gen_random_uuid(), p_shop, p_user, v_purchase.supplier_id, v_entity,
          'purchase_refund', 'in', v_refund,
          (v_at at time zone 'Africa/Cairo')::date, v_at, 'إلغاء شراء — رجوع نقدي'
        );
      end if;
    end if;
    update public.purchases p
    set paid = least(greatest(public.purchase_paid_net(p_shop, v_entity), 0), p.total)
    where p.id = v_entity and p.shop_id = p_shop;
    v_after := public.purchase_snapshot(v_entity);
    perform public.write_entity_revision(p_shop, 'purchase', v_entity, v_before, v_after, p_kind, p_user, p_op_id);
    v_flags := jsonb_build_object(
      'settle', v_settle, 'refund', coalesce(v_refund, 0), 'total', v_purchase.total,
      'balance_after', (select coalesce(sum(l.amount), 0) from public.supplier_ledger l where l.shop_id = p_shop and l.supplier_id = v_purchase.supplier_id)
    );
    v_summary := 'إلغاء شراء بمبلغ ' || public.p5_money_text(v_purchase.total);
    v_ref_type := 'purchase';
    v_ref_id := v_entity;

  -- ---------- الدفعات ----------
  elsif p_kind = 'record_supplier_payment' then
    v_supplier := (p_payload->>'supplier_id')::uuid;
    v_amount := (p_payload->>'amount')::int;
    v_date := (p_payload->>'business_date')::date;
    perform 1 from public.suppliers s where s.id = v_supplier and s.shop_id = p_shop for update;
    v_entity := public.write_supplier_payment(
      (p_payload->>'payment_id')::uuid, p_shop, p_user, v_supplier,
      (p_payload->>'purchase_id')::uuid, 'payment', 'out', v_amount, v_date, v_at, v_note
    );
    v_rows := 1;
    -- جولة موس 3: الدفعة المربوطة بشراء لازم تحدّث كاش `purchases.paid`، وإلا
    -- الشاشة بتعرض مدفوع قديم بعد دفعة تانية على نفس الشراء.
    if (p_payload->>'purchase_id') is not null then
      update public.purchases p
      set paid = least(greatest(public.purchase_paid_net(p_shop, (p_payload->>'purchase_id')::uuid), 0), p.total)
      where p.id = (p_payload->>'purchase_id')::uuid and p.shop_id = p_shop;
    end if;
    v_after := jsonb_build_object('supplier_id', v_supplier, 'amount', v_amount,
                                  'purchase_id', p_payload->'purchase_id', 'direction', 'out');
    perform public.write_entity_revision(p_shop, 'supplier_payment', v_entity, null, v_after, p_kind, p_user, p_op_id);
    v_flags := jsonb_build_object('amount', v_amount,
      'balance_after', (select coalesce(sum(l.amount), 0) from public.supplier_ledger l where l.shop_id = p_shop and l.supplier_id = v_supplier));
    v_summary := 'دفعة لمورد: ' || public.p5_money_text(v_amount);
    v_ref_type := 'supplier_payment';
    v_ref_id := v_entity;

  elsif p_kind in ('edit_supplier_payment', 'void_supplier_payment') then
    v_entity := (p_payload->>'payment_id')::uuid;
    select * into v_payment from public.supplier_payments sp
    where sp.id = v_entity and sp.shop_id = p_shop for update;
    -- إعادة التحقق من `rev` جوه التنفيذ: التحقق اللي قبل القفل ما يكفيش لو العملية
    -- دخلت من مسار تاني (موافقة المالك في `decide_review`)، والصف المقفول هو
    -- المصدر — لقطة مراجعة متسقة بدل تعديل فوق تعديل (متوسط-1).
    if v_payment.rev <> coalesce((p_payload->>'base_rev')::int, v_payment.rev) then
      raise exception 'phase5: rev_conflict على الدفعة %', v_entity;
    end if;
    perform 1 from public.suppliers s where s.id = v_payment.supplier_id and s.shop_id = p_shop for update;
    select l.id into v_ledger from public.supplier_ledger l
    where l.shop_id = p_shop and l.ref_id = v_payment.id and l.reason = 'payment';
    -- القيد الأصلي غايب = مفيش قيد مقابل يتكتب، والصف كان هيعدي بـ
    -- `reversed_ref_id = null` والفهرس الفريد ما بيمنعش التكرار (منخفض-1).
    if v_ledger is null then
      raise exception 'phase5: مفيش قيد دفتر للدفعة %', v_entity;
    end if;
    -- النقد بيتأرخ وقت حدوثه بتوقيت القاهرة، زي تعديل/إلغاء الشراء، مش بتاريخ
    -- الدفعة الأصلية — وإلا الحركة تختفي من تقارير اليوم اللي حصلت فيه (متوسط-12).
    v_date := (v_at at time zone 'Africa/Cairo')::date;

    -- الإلغاء: صف رجوع مستقل (in) مربوط بالقيد الأصلي بـ`reversed_ref_id`،
    -- والفهرس الفريد على العمود ده بيمنع الإلغاء مرتين.
    v_refund_payment := gen_random_uuid();
    insert into public.supplier_payments
      (id, shop_id, supplier_id, purchase_id, kind, direction, amount,
       business_date, note, created_by)
    values
      (v_refund_payment, p_shop, v_payment.supplier_id, v_payment.purchase_id,
       'refund', 'in', v_payment.amount, v_date,
       coalesce(v_reason, 'إلغاء دفعة'), p_user);
    perform public.write_supplier_ledger(
      p_shop, p_user, v_payment.supplier_id, v_payment.amount, 'refund',
      v_refund_payment, v_ledger, v_date, v_at, null, v_reason
    );
    update public.supplier_payments sp set rev = sp.rev + 1 where sp.id = v_entity;

    if p_kind = 'edit_supplier_payment' then
      -- تعديل الدفعة = رجوع القديمة + دفعة جديدة (بند 6)، مش تعديل صف.
      v_new_payment := gen_random_uuid();
      perform public.write_supplier_payment(
        v_new_payment, p_shop, p_user, v_payment.supplier_id, v_payment.purchase_id,
        'payment', 'out', (p_payload->>'amount')::int, v_date, v_at, v_reason
      );
      v_rows := 1;
    else
      v_new_payment := null;
      v_rows := 1;
    end if;

    -- كاش `purchases.paid` بيتحدّث هنا كمان: تعديل أو إلغاء دفعة مربوطة بشراء
    -- بيغيّر صافي المدفوع على الشراء.
    if v_payment.purchase_id is not null then
      update public.purchases p
      set paid = least(greatest(public.purchase_paid_net(p_shop, v_payment.purchase_id), 0), p.total)
      where p.id = v_payment.purchase_id and p.shop_id = p_shop;
    end if;
    v_before := jsonb_build_object('payment_id', v_entity, 'amount', v_payment.amount);
    -- الإلغاء مالوش دفعة جديدة: `amount_after` بيبقى صفر بدل `null` اللي كان
    -- بيتكتب في اللقطة (منخفض-8).
    v_after := jsonb_build_object(
      'payment_id', v_new_payment,
      'amount', case when p_kind = 'edit_supplier_payment'
                     then (p_payload->>'amount')::int else 0 end,
      'reversal_payment_id', v_refund_payment
    );
    perform public.write_entity_revision(
      p_shop, 'supplier_payment', v_entity, v_before, v_after, p_kind, p_user, p_op_id
    );
    -- الدفعة الجديدة صف قائم بحاله وليها سجلها: التعديل كان بيكتب مراجعة
    -- للقديمة بس، فالدفعة الجديدة كانت بتظهر من غير أي أثر في السجل (منخفض-8).
    if v_new_payment is not null then
      perform public.write_entity_revision(
        p_shop, 'supplier_payment', v_new_payment, null,
        jsonb_build_object('supplier_id', v_payment.supplier_id,
                           'amount', (p_payload->>'amount')::int,
                           'purchase_id', v_payment.purchase_id,
                           'direction', 'out', 'replaces', v_entity),
        p_kind, p_user, p_op_id
      );
    end if;
    v_flags := jsonb_build_object(
      'amount_before', v_payment.amount,
      'amount_after', case when p_kind = 'edit_supplier_payment'
                           then (p_payload->>'amount')::int else 0 end,
      'new_payment_id', v_new_payment,
      'balance_after', (select coalesce(sum(l.amount), 0) from public.supplier_ledger l where l.shop_id = p_shop and l.supplier_id = v_payment.supplier_id)
    );
    v_summary := case when p_kind = 'edit_supplier_payment' then 'تعديل دفعة: ' else 'إلغاء دفعة: ' end
                 || public.p5_money_text(v_payment.amount);
    v_ref_type := 'supplier_payment';
    v_ref_id := v_entity;
  end if;

  if v_rows <> 1 then
    return v_rows;
  end if;

  insert into public.op_log (id, shop_id, at, "by", kind, ref_type, ref_id, summary, scope, flags)
  values (p_op_id, p_shop, now(), p_user, p_kind, v_ref_type, v_ref_id, v_summary, 'owner', v_flags);

  return v_rows;
end;
$$;

revoke all on function public.execute_phase5_money_operation(uuid, uuid, text, text, jsonb, uuid) from public;
revoke all on function public.execute_phase5_money_operation(uuid, uuid, text, text, jsonb, uuid) from anon, authenticated;

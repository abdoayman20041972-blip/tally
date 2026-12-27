-- المرحلة 4 — معاينة التسوية على بطاقة المراجعة.
--
-- المشكلة (مراجعة ميوز، جولة 10، مانع عالي-1): المالك بيقرر على بطاقة تعديل أو
-- إلغاء وهو مش شايف الفائض اللي هيفضل رصيدًا دائنًا ولا مين هياخده. الرقم مش على
-- البطاقة أصلًا: حمولة العملية فيها `settle` و`refund_amount` بس، ورصيد العميل
-- مش جزء من أي صف بيتخزن. الحوار على شاشة الكاشير بيحسبه لحظيًا، فالمعلومة
-- موجودة للكاشير ومحجوبة عن صاحب القرار.
--
-- الحل: السيرفر بيحسب المعاينة بنفس قواعده (نفس حساب `validate_edit_operation`
-- و`execute_edit_operation`) ويختمها جوّه `before_snapshot` وقت إدخال البطاقة،
-- في أي مسار (late_arrival، member_inactive، server_error، إعادة تأسيس الأساس).
-- الأرقام سلطة السيرفر، مش أرقام بيبعتها العميل، والتنفيذ نفسه ما اتغيّرش.

create or replace function public.settlement_preview(p_shop uuid, p_kind text, p_payload jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_sale public.sales%rowtype;
  v_sale_id uuid;
  v_customer uuid;
  v_old_customer uuid;
  v_old_credit int;
  v_credit int;
  v_balance_after int;
  v_surplus int;
  v_refund int;
  v_credit_left int;
  v_requested int;
  v_settle text;
  v_blocked text;
  v_surplus_customer uuid;
begin
  -- المعاينة عرض: ما ينفعش تكسر إدخال بطاقة أبدًا. أي حمولة مشوّهة بترجع null
  -- والبطاقة بتتخزن زي ما هي (مراجعة ميوز، جولة 11 عالي-1).
  begin
  if p_kind not in ('edit_sale', 'void_sale', 'change_customer') then
    return null;
  end if;
  if (p_payload->>'sale_id') is null then
    return null;
  end if;
  begin
    v_sale_id := (p_payload->>'sale_id')::uuid;
  exception when others then
    return null;
  end;
  select * into v_sale from public.sales s where s.id = v_sale_id and s.shop_id = p_shop;
  if not found then
    return null;
  end if;

  v_old_customer := v_sale.customer_id;
  v_old_credit := v_sale.on_credit;
  v_settle := p_payload->>'settle';
  v_blocked := null;

  -- (م-3) غياب `customer_id` معناها «سيب العميل الحالي» في 0076، مش «شيله».
  -- قبل كده كانت بتتحوّل null فالمعاينة تحسبها إزالة عميل.
  v_customer := v_old_customer;
  if p_payload ? 'customer_id' then
    if jsonb_typeof(p_payload->'customer_id') = 'null' then
      v_customer := null;
    else
      begin
        v_customer := (p_payload->>'customer_id')::uuid;
      exception when others then
        -- معرّف مشوّه: البطاقة ممنوعة، والأرقام تتحسب كأن العميل ما اتغيّرش
        -- عشان تفضل معنى (مش صفر مضلل).
        v_customer := v_old_customer;
        v_blocked := 'bad_payload';
      end;
    end if;
  end if;

  -- (م-3) القيم المشوّهة بتتحول «هتترفض» مش صفر صامت.
  if p_payload ? 'refund_amount' and jsonb_typeof(p_payload->'refund_amount') <> 'null' then
    if public.is_valid_piastres(p_payload->'refund_amount', 0, 100000000) then
      v_refund := (p_payload->>'refund_amount')::int;
    else
      v_refund := 0;
      v_blocked := coalesce(v_blocked, 'bad_payload');
    end if;
  else
    v_refund := 0;
  end if;
  if p_payload ? 'settle' and jsonb_typeof(p_payload->'settle') <> 'null'
     and v_settle not in ('credit', 'refund') then
    v_blocked := coalesce(v_blocked, 'bad_settle');
    v_settle := null;
  end if;

  -- نفس قواعد التحقق والتنفيذ: تغيير العميل في التعديل بيحسب الفائض على العميل
  -- القديم، وغير كده على عميل الفاتورة بعد فرق الآجل.
  if p_kind = 'edit_sale' and v_customer is distinct from v_old_customer then
    v_balance_after := public.customer_balance(p_shop, v_old_customer);
    if v_old_customer is not null then
      v_balance_after := v_balance_after - v_old_credit;
    end if;
  elsif p_kind = 'edit_sale' then
    if p_payload ? 'on_credit' and jsonb_typeof(p_payload->'on_credit') <> 'null' then
      if public.is_valid_piastres(p_payload->'on_credit', 0, 100000000) then
        v_credit := (p_payload->>'on_credit')::int;
      else
        -- قيمة مشوّهة: البطاقة ممنوعة، والرقم بيتحسب على أسوأ حالة (آجل صفر)
        -- زي السلوك القديم، عشان المعاينة ما تقلّلش الفائض المحتمل.
        v_credit := 0;
        v_blocked := coalesce(v_blocked, 'bad_payload');
      end if;
    else
      v_credit := v_old_credit;
    end if;
    v_balance_after := public.customer_balance(p_shop, v_customer);
    v_balance_after := v_balance_after + (v_credit - v_old_credit);
  else
    -- (ل-7) العميل الغايب بياخد صفر صراحةً، مش اعتمادًا على إن
    -- `customer_balance(shop, null)` بترجع صفر بحكم `sum` الفاضي.
    if v_old_customer is null then
      v_balance_after := 0;
    else
      v_balance_after := public.customer_balance(p_shop, v_old_customer) - v_old_credit;
    end if;
  end if;

  v_surplus := greatest(0, -v_balance_after);
  v_requested := v_refund;
  v_surplus_customer := case
    when p_kind = 'change_customer' then v_old_customer
    when v_customer is distinct from v_old_customer then v_old_customer
    else v_customer
  end;

  -- (م-4) نفس أسباب الرفض اللي في 0076، عشان البطاقة ما تعرضش أرقام تنفيذ
  -- لعملية مستحيلة: فائض بلا `settle`، `settle` غير معروف، رد صفر أو أكبر من
  -- الفائض، وقيم مشوّهة.
  if v_surplus > 0 and v_settle is null then
    v_blocked := coalesce(v_blocked, 'settle_required');
  end if;
  if v_settle = 'refund' and v_refund <= 0 then
    v_blocked := coalesce(v_blocked, 'bad_payload');
  end if;
  if v_settle = 'refund' and v_refund > v_surplus then
    v_blocked := coalesce(v_blocked, 'refund_exceeds_surplus');
  end if;

  if v_blocked is not null then
    return jsonb_build_object(
      'blocked', v_blocked, 'surplus', v_surplus, 'refund', 0,
      'refund_requested', v_requested, 'credit_left', 0,
      'settle', coalesce(v_settle, 'credit'), 'customer_id', v_surplus_customer
    );
  end if;

  if v_surplus = 0 then
    -- (م-3و) صف «المستلم» مقصود في بطاقة الإلغاء بس: النقدي بيرجع لمين. على
    -- التعديل وتغيير العميل بفائض صفر كان ضوضاء.
    return jsonb_build_object(
      'blocked', null, 'surplus', 0, 'refund', 0, 'credit_left', 0,
      'refund_requested', v_requested, 'settle', coalesce(v_settle, 'credit'),
      'customer_id', case when p_kind = 'void_sale' then v_surplus_customer end
    );
  end if;

  if v_settle = 'refund' then
    v_credit_left := v_surplus - v_refund;
  else
    v_refund := 0;
    v_credit_left := v_surplus;
  end if;

  return jsonb_build_object(
    'blocked', null,
    'surplus', v_surplus,
    'refund', v_refund,
    'refund_requested', v_requested,
    'credit_left', v_credit_left,
    'settle', coalesce(v_settle, 'credit'),
    'customer_id', v_surplus_customer
  );
  exception when others then
    return null;
  end;
end;
$$;

revoke all on function public.settlement_preview(uuid, text, jsonb) from public;
revoke all on function public.settlement_preview(uuid, text, jsonb) from anon, authenticated;

-- الختم على كل صف مراجعة، من أي مسار بيدخله (enqueue_review، إعادة تأسيس الأساس).
create or replace function public.review_queue_stamp_settlement()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_preview jsonb;
begin
  -- المعاينة عرض: أي استثناء فيها ما يكسرش إدخال البطاقة.
  begin
    v_preview := public.settlement_preview(new.shop_id, new.kind, new.payload);
  exception when others then
    v_preview := null;
  end;
  -- الختم دايمًا لما فيه معاينة، حتى بفائض صفر: من غيره البطاقة الجديدة تبان
  -- زي القديمة فيشتغل المسار التقديري ويعرض ردًا السيرفر هيرفضه (مراجعة ميوز،
  -- جولة 11 عالي-2).
  if v_preview is not null then
    new.before_snapshot := coalesce(new.before_snapshot, '{}'::jsonb)
      || jsonb_build_object('settlement', v_preview);
  end if;
  return new;
end;
$$;

revoke all on function public.review_queue_stamp_settlement() from public;
revoke all on function public.review_queue_stamp_settlement() from anon, authenticated;

drop trigger if exists review_queue_stamp_settlement on public.review_queue;
create trigger review_queue_stamp_settlement
before insert on public.review_queue
for each row execute function public.review_queue_stamp_settlement();

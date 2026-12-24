-- إلغاء الرصيد الافتتاحي (قرار المالك، 24 ديسمبر: «اعمل الأفضل»).
--
-- المشكلة: الرصيد الافتتاحي بيتسجل مرة واحدة لكل عميل (0031 + الفهرس الفريد في
-- 0032)، فلو الرقم نفسه طلع غلط مفيش طريق لتصحيحه من الشاشة — الحراسات اللي في
-- 0032 بتمنع قيد تاني، وما بتمنعش الغلط في القيد الأول.
--
-- القرار: المالك يقدر يلغي القيد الافتتاحي **طول ما العميل مالوش أي قيد تاني** في
-- الدفتر، وبعدها يكتبه من جديد صح. أول ما يبقى على العميل قيود تانية الباب
-- بيتقفل، والتصحيح ساعتها بيبقى قيد تعديل في المرحلة 3 (مع التحصيل)، لأن
-- التصحيح بعد وجود قيود لازم يكون قيد مش مسح.
--
-- ليه مسح مش قيد عكسي: المرحلة 2 مالهاش دلالة محاسبية للعكس (مفيش تحصيل ولا
-- تعديل دين)، وقيد عكسي كان هيسيب أثر مضلّل في الدفتر. المسح مسموح هنا لأنه
-- الحالة الوحيدة اللي فيها الدفتر لسه نضيف: القيد الافتتاحي وبس.
--
-- الحمولة بتحمل `customer_id` و`ledger_id` (القيد اللي المالك شافه بعينه): من
-- غير كده السيرفر كان بيحذف «أي قيد افتتاحي موجود وقت الرفع»، فإلغاء قديم من
-- جهاز تاني كان بيمسح قيد جديد صح اتسجل بعده (مراجعة ميوز، جولة 5، عالي-1).
--
-- التنفيذ: نوع عملية جديد `cancel_opening_balance` بيمر من نفس الطابور
-- (`apply_operation`) زي أي كتابة تانية، فالجهاز بيشتغل أوفلاين وبيرفع بعدين.
-- 0031 و0032 ما بيتعدلوش (اتطبقوا على الحي): 0032 بيتشال من الاسم، والواجهة
-- بتحوّل النوع الجديد الأول وبعدها بتنادي القديمة زي ما هي — نفس أسلوب 0032 مع
-- 0031.
--
-- الفحص كله على السيرفر مش على الشاشة: الشاشة بتخفي الزرار لما الإلغاء مش
-- مسموح، والسيرفر بيرفض برضه لو الشاشة غلطت أو الحالة اتغيّرت بين القراءة
-- والرفع (جهاز تاني سجّل قيد في الوقت ده).

-- رفض عملية بحيث إعادة إرسالها ترجّع السبب الحقيقي: `log_rejected_op` (0023)
-- بيكتب صف `op_log` بمعرّف عشوائي، و`replay_reply` (0032) بتقرا السبب من الصف
-- اللي `id = op_id`، فكانت بترجع `already_rejected` العامة (مراجعة ميوز، جولة 5،
-- عالي-2أ). هنا الصف بياخد معرّف العملية نفسه، زي ما `execute_operation` بتعمل
-- في العمليات الناجحة.
create or replace function public.mark_rejected_op(
  p_shop uuid, p_user uuid, p_op uuid, p_kind text, p_reason text, p_scope text
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  update public.applied_ops set status = 'rejected' where id = p_op;
  insert into public.op_log (id, shop_id, at, "by", kind, ref_type, ref_id, summary, scope, flags)
  values (
    p_op, p_shop, now(), p_user, coalesce(p_kind, 'unknown'), 'rejected', p_op,
    p_reason, coalesce(p_scope, 'owner'), jsonb_build_object('reason', p_reason)
  )
  on conflict (id) do nothing;
end;
$$;

revoke all on function public.mark_rejected_op(uuid, uuid, uuid, text, text, text) from public;
revoke all on function public.mark_rejected_op(uuid, uuid, uuid, text, text, text) from anon, authenticated;

alter function public.apply_operation(jsonb) rename to apply_operation_0032;
revoke all on function public.apply_operation_0032(jsonb) from public;
revoke all on function public.apply_operation_0032(jsonb) from anon, authenticated;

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
  v_customer_id uuid;
  v_ledger_id uuid;
  v_reply jsonb;
  v_others int := 0;
  v_customer public.customers%rowtype;
  v_ledger public.customer_ledger%rowtype;
  v_rows int := 0;
  v_allowed_keys text[];
  v_extra text;
begin
  -- كل الأنواع التانية زي ما هي: نفس مسار 0032 بالحرف.
  if coalesce(v_kind, '') <> 'cancel_opening_balance' then
    return public.apply_operation_0032(payload);
  end if;

  if v_user is null then
    return jsonb_build_object('status', 'rejected', 'reason', 'no_session');
  end if;

  begin
    v_op_id := (payload->>'op_id')::uuid;
  exception when others then
    return jsonb_build_object('status', 'rejected', 'reason', 'bad_op_id');
  end;

  -- op_id غايب: رد مفهوم بدل ما التحويل يوصل لـ`applied_ops.id NOT NULL` ويطلع
  -- استثناء بيحرق محاولات الرفع (مراجعة ميوز، جولة 5، عالي-2ج).
  if v_op_id is null then
    return jsonb_build_object('status', 'rejected', 'reason', 'bad_op_id');
  end if;

  -- إعادة الإرسال بتمر على `replay_reply` الأول زي باقي الأنواع: بترجّع السبب
  -- الحقيقي لعملية اترفضت، وبتمنع تسريب حالة عملية من محل تاني (مراجعة ميوز،
  -- جولة 5، عالي-2أ وب). بعدها الإدخال تحت فاضل كحارس سباق.
  v_reply := public.replay_reply(v_op_id);
  if v_reply is not null then
    return v_reply;
  end if;

  -- idempotency من أول لحظة، زي 0031: إعادة إرسال نفس العملية بترجع حالتها
  -- المخزنة بدل ما تتنفّذ تاني.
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
    -- عضو موقوف أو مشال: 0031 بيحفظ العملية في `review_queue` عشان ما تضيعش،
    -- وده ما ينفعش هنا: قرار الموافقة بيمر على `validate_operation` اللي ما
    -- بتعرفش النوع ده (0033 اعترضته قبلها)، فالموافقة كانت هتترفض دايماً.
    -- وده مسح لقيد، مش كتابة بتضيع: الدفتر ما اتلمسش، فالمالك يعيد العملية بعد
    -- رجوع العضوية. الرفض بيقول السبب بنفسه بدل `no_membership` العامة.
    -- صف السجل محتاج محل: بناخد آخر عضوية للعضو (زي 0031) عشان السبب يوصل
    -- لإعادة الإرسال بدل ما العملية تفضل بلا أثر.
    select m.shop_id into v_shop
    from public.shop_members m
    where m.user_id = v_user
    order by (m.removed_at is null) desc, m.active desc
    limit 1;
    if v_shop is null then
      update public.applied_ops set status = 'rejected' where id = v_op_id;
    else
      perform public.mark_rejected_op(v_shop, v_user, v_op_id, v_kind, 'member_inactive', 'owner');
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

  -- مالك بس، زي تسجيل الرصيد الافتتاحي نفسه (0031): الكاشير ما بيلغيش قيد مالك.
  if v_role is distinct from 'owner' then
    perform public.mark_rejected_op(v_shop, v_user, v_op_id, v_kind, 'owner_only', 'owner');
    return jsonb_build_object('status', 'rejected', 'reason', 'owner_only', 'op_id', v_op_id);
  end if;

  -- سقف الحمولة زي 0031 (32KB) — العقد واحد في كل الأنواع (ميوز، جولة 5، منخفض-2).
  if octet_length(payload::text) > 32768 then
    perform public.mark_rejected_op(v_shop, v_user, v_op_id, v_kind, 'bad_payload', 'owner');
    return jsonb_build_object('status', 'rejected', 'reason', 'bad_payload', 'op_id', v_op_id);
  end if;

  -- مفاتيح مغلقة: `customer_id` و`ledger_id` وبس (أي مفتاح زيادة = bad_payload).
  v_allowed_keys := array['op_id', 'kind', 'performed_at'] || case v_kind
    when 'cancel_opening_balance' then array['customer_id', 'ledger_id']
  end;
  select string_agg(k, ',' order by k) into v_extra
  from jsonb_object_keys(payload) k
  where k <> all (v_allowed_keys);
  if v_extra is not null then
    perform public.mark_rejected_op(v_shop, v_user, v_op_id, v_kind, 'bad_payload', 'owner');
    return jsonb_build_object('status', 'rejected', 'reason', 'bad_payload', 'op_id', v_op_id);
  end if;

  begin
    v_customer_id := (payload->>'customer_id')::uuid;
    v_ledger_id := (payload->>'ledger_id')::uuid;
  exception when others then
    v_customer_id := null;
    v_ledger_id := null;
  end;

  -- قفل الكتالوج قبل قراءة الدفتر (نفس ترتيب 0031): قيد افتتاحي جديد بيتكتب على
  -- جهاز تاني في نفس اللحظة ما يعدّيش الفحص ده.
  perform pg_advisory_xact_lock(hashtext('catalog:' || v_shop::text));

  select * into v_customer
  from public.customers c
  where c.id = v_customer_id and c.shop_id = v_shop;
  if v_customer.id is null then
    perform public.mark_rejected_op(v_shop, v_user, v_op_id, v_kind, 'bad_payload', 'owner');
    return jsonb_build_object('status', 'rejected', 'reason', 'bad_payload', 'op_id', v_op_id);
  end if;

  -- القيد المطلوب بالذات، وفي نفس المحل والعميل (ميوز، جولة 5، منخفض-1).
  select * into v_ledger
  from public.customer_ledger l
  where l.id = v_ledger_id
    and l.shop_id = v_shop
    and l.customer_id = v_customer_id
    and l.reason = 'opening_balance';

  if v_ledger.id is null then
    perform public.mark_rejected_op(v_shop, v_user, v_op_id, v_kind, 'opening_balance_missing', 'owner');
    return jsonb_build_object(
      'status', 'rejected', 'reason', 'opening_balance_missing', 'op_id', v_op_id
    );
  end if;

  -- أي قيد تاني على العميل بيقفل الإلغاء: التصحيح بعد كده قيد في المرحلة 3.
  select count(*) into v_others
  from public.customer_ledger l
  where l.shop_id = v_shop
    and l.customer_id = v_customer_id
    and l.id <> v_ledger.id;

  if v_others > 0 then
    perform public.mark_rejected_op(v_shop, v_user, v_op_id, v_kind, 'opening_balance_has_entries', 'owner');
    return jsonb_build_object(
      'status', 'rejected', 'reason', 'opening_balance_has_entries', 'op_id', v_op_id
    );
  end if;

  delete from public.customer_ledger l
  where l.id = v_ledger.id and l.shop_id = v_shop;
  get diagnostics v_rows = row_count;
  if v_rows <> 1 then
    -- القيد اختفى بين القراءة والحذف (أو اتغيّر محلّه): نفس رد «مفيش قيد
    -- افتتاحي»، مش استثناء بيعيد المحاولة على حالة خلصت.
    perform public.mark_rejected_op(v_shop, v_user, v_op_id, v_kind, 'opening_balance_missing', 'owner');
    return jsonb_build_object(
      'status', 'rejected', 'reason', 'opening_balance_missing', 'op_id', v_op_id
    );
  end if;

  -- أثر المسح في المراجعة: `before` القيد زي ما كان، و`after` فاضي (اتشال).
  perform public.write_entity_revision(
    v_shop, 'customer_ledger', v_ledger.id,
    jsonb_build_object(
      'customer_id', v_customer_id, 'ref_id', v_ledger.ref_id,
      'amount', v_ledger.amount, 'reason', v_ledger.reason,
      'business_date', v_ledger.business_date, 'note', v_ledger.note
    ),
    null, v_kind, v_user, v_op_id
  );

  insert into public.op_log (id, shop_id, at, "by", kind, ref_type, ref_id, summary, scope, flags)
  values (
    v_op_id, v_shop, now(), v_user, v_kind, 'customer', v_customer_id,
    'إلغاء رصيد افتتاحي: ' || v_customer.name || ' = ' || v_ledger.amount::text,
    'owner',
    jsonb_build_object(
      'ledger_id', v_ledger.id, 'amount', v_ledger.amount,
      'business_date', v_ledger.business_date, 'balance_after', 0, 'cancelled', true
    )
  );

  return jsonb_build_object('status', 'applied', 'op_id', v_op_id, 'rows', 1);
end;
$$;

revoke all on function public.apply_operation(jsonb) from public;
revoke all on function public.apply_operation(jsonb) from anon;
grant execute on function public.apply_operation(jsonb) to authenticated;

-- إعادة الإرسال بعد الإلغاء: `replay_reply` في 0032 بتقرا `op_log` للمعرّف ده،
-- فصف الإلغاء بيوصل لصاحبه كـ`already_applied` — مفيش تغيير مطلوب فيها.

-- حذف عميل بلا حركة — للمالك بس (طلب عبده، 29 ديسمبر: «ضيف فى الملف وخلي بعد
-- الزر تحذير»).
--
-- المشكلة: «إيقاف» بيخرّج العميل من القوايم وبيمنع البيع عليه، لكن العميل اللي
-- اتعمل بالغلط (زي «عميل تجربة الإصلاح») بيفضل صف دائم في القاعدة. 0031/0034
-- ما فيهمش نوع حذف خالص، فالمسح كان بيتعمل من بره التطبيق — من غير سطر في
-- `op_log` ولا أثر في المراجعة.
--
-- القرار: نوع عملية جديد `delete_customer` بيمر من نفس البوابة
-- (`apply_operation`) زي أي كتابة تانية، فبيتسجل في `op_log` و`write_entity_revision`
-- زي باقي الأنواع. الحذف مرفوض على السيرفر لو على العميل **أي** فاتورة (مفتوحة
-- أو مثبتة أو ملغاة) أو **أي** قيد في الدفتر — التاريخ ما بيتمسحش أبدًا،
-- والإيقاف يفضل الطريق العادي لعميل عنده حركة. الفحص على السيرفر مش على الشاشة:
-- الشاشة بتخفي الزرار، والسيرفر بيرفض برضه لو الحالة اتغيرت بين القراءة والرفع.
--
-- الحذف بيتم في نفس المسار اللي 0033 فتحته لنوع واحد جديد: النسخة الحالية من
-- `apply_operation` بتتعاد تسميتها، والموزّع الجديد بيمسك النوع ده ويسلّم الباقي
-- زي ما هو. مفيش تعديل على أي ترحيل قديم (قاعدة الريبو).

alter function public.apply_operation(jsonb) rename to apply_operation_0091;
revoke all on function public.apply_operation_0091(jsonb) from public;
revoke all on function public.apply_operation_0091(jsonb) from anon, authenticated;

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

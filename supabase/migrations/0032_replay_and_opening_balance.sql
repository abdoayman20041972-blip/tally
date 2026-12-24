-- المرحلة 2 (مراجعة خارجية، 24 ديسمبر): إعادة إرسال عملية سبق حسمها.
--
-- 1) إعادة الإرسال كانت بترجع الحالة المخزنة وبس: `already_review` من غير
--    `current`، و`already_rejected` من غير سبب الرفض الأصلي (مراجعة جيمناي هليوم،
--    عالي-8). النتيجة على الجهاز: مصالحة بقيمة قديمة، ورسالة «العملية اترفضت»
--    العامة بدل السبب الحقيقي.
-- 2) `op_id` غايب أو `null` كان بيوصل لـ`applied_ops.id NOT NULL`، فيطلع خطأ
--    23502 (400) بدل رد `bad_op_id` المفهوم.
--
-- 0031 ما بيتعدلش: الدالة القديمة بتتشال من الاسم، والجديدة بتفحص إعادة الإرسال
-- الأول وبعدها بتنادي القديمة زي ما هي.

alter function public.apply_operation(jsonb) rename to apply_operation_0031;
revoke all on function public.apply_operation_0031(jsonb) from public;
revoke all on function public.apply_operation_0031(jsonb) from anon, authenticated;

-- رد إعادة الإرسال، مع فحص العضوية: الدالة security definer، ومن غير الفحص ده
-- أي مستخدم يعرف op_id ياخد سعر/حد ائتمان/سبب رفض من محل تاني (مراجعة ميوز، عالي-3).
create or replace function public.replay_reply(p_op uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_status text;
  v_shop uuid;
  v_current jsonb;
  v_reason text;
begin
  select a.status into v_status from public.applied_ops a where a.id = p_op;
  if v_status is null then
    return null;
  end if;

  select q.shop_id into v_shop from public.review_queue q where q.op_id = p_op;
  if v_shop is null then
    select l.shop_id into v_shop from public.op_log l where l.id = p_op;
  end if;

  if v_shop is null or not exists (
    select 1 from public.shop_members m
    where m.user_id = auth.uid()
      and m.shop_id = v_shop
      and m.active
      and m.removed_at is null
  ) then
    -- نفس رد المعرّف الغلط: مفيش تسريب وجود العملية ولا محتواها.
    return jsonb_build_object('status', 'rejected', 'reason', 'bad_op_id');
  end if;

  if v_status = 'review' then
    select q.before_snapshot into v_current from public.review_queue q where q.op_id = p_op;
    return jsonb_build_object(
      'status', 'review', 'reason', 'already_review', 'op_id', p_op, 'current', v_current
    );
  end if;

  if v_status = 'rejected' then
    select l.flags->>'reason' into v_reason from public.op_log l where l.id = p_op;
    return jsonb_build_object(
      'status', 'rejected', 'reason', coalesce(v_reason, 'already_rejected'), 'op_id', p_op
    );
  end if;

  return jsonb_build_object('status', 'applied', 'reason', 'already_applied', 'op_id', p_op);
end;
$$;

revoke all on function public.replay_reply(uuid) from public;
revoke all on function public.replay_reply(uuid) from anon, authenticated;

create or replace function public.apply_operation(payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_op uuid;
  v_reply jsonb;
begin
  begin
    v_op := (payload->>'op_id')::uuid;
  exception when others then
    return jsonb_build_object('status', 'rejected', 'reason', 'bad_op_id');
  end;
  if v_op is null then
    return jsonb_build_object('status', 'rejected', 'reason', 'bad_op_id');
  end if;

  -- إعادة إرسال عملية سبق حسمها: الحالة المخزنة ومعاها ما يلزمها.
  v_reply := public.replay_reply(v_op);
  if v_reply is not null then
    return v_reply;
  end if;

  -- أول مرة: نفس المسار بالحرف (بيحط الصف في applied_ops ويكمل التحقق والتنفيذ).
  begin
    return public.apply_operation_0031(payload);
  exception when unique_violation then
    -- سباق رصيدين افتتاحيين لنفس العميل: الفهرس الفريد بيرفض التاني. بدل صف
    -- مراجعة بـserver_error، رد مفهوم (ميوز جولة 2، متوسط-جديد-3).
    if payload->>'kind' = 'record_opening_balance' then
      update public.applied_ops set status = 'rejected' where id = v_op;
      return jsonb_build_object(
        'status', 'rejected', 'reason', 'opening_balance_exists', 'op_id', v_op
      );
    end if;
    raise;
  end;
end;
$$;

revoke all on function public.apply_operation(jsonb) from public;
revoke all on function public.apply_operation(jsonb) from anon;
grant execute on function public.apply_operation(jsonb) to authenticated;

-- قيد افتتاحي واحد لكل عميل: طبقة تانية تحت الفحص في 0031 (مراجعة جيمناي هليوم،
-- متوسط-10). `customer_id` معرّفه عالمي، فالفهرس مش محتاج المحل.
create unique index if not exists customer_ledger_one_opening_balance
  on public.customer_ledger (customer_id)
  where reason = 'opening_balance';

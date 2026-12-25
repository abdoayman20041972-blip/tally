-- المرحلة ٣ (بند ٥): قرار المالك على عمليات البيع — وقناة فك الحجز.
--
-- 0031 فضل زي ما هو باسم `decide_review_0031`، والنسخة دي بتفوّض له كل نوع مش
-- بيع. عمليات البيع بتتحقق بنفس ترتيب `apply_operation` (شكل ← حالة)، لكن
-- الموافقة بتمرّر `p_approved = true`: فحصا انحراف السعر ونافذة إلغاء التحصيل
-- بيتخطوا لأن القرار نفسه هو الموافقة، وفحص `rev` بيتخطى لأن العملية بتتنفّذ
-- دلوقتي على حالة السيرفر الحالية مش على rev الجهاز القديم.
--
-- كل قرار بيتكتب في `review_decisions` (متزامن لكل الأجهزة) بـ`rev_after`،
-- والجهاز صاحب العملية بيمسك القرار من الاستريم: موافقة → ترفع بـrev_after،
-- رفض → تراجع بترتيب عكسي وتتعلم `cascade_of`.

alter function public.decide_review(uuid, text, text) rename to decide_review_0031;
revoke all on function public.decide_review_0031(uuid, text, text) from public;
revoke all on function public.decide_review_0031(uuid, text, text) from anon, authenticated;


-- رفض سلسلة الفاتورة على السيرفر: كل عملية تانية لسه pending على نفس الفاتورة
-- بتتقفل برفض صريح، ومعاها قرار في `review_decisions` عشان الأجهزة تستهلكه.
--
-- بيتنادى من كل مسارات الرفض: الرفض الصريح من المالك، والرفض التلقائي عند فشل
-- التحقق أو التنفيذ وقت الموافقة. المسارين التانيين كانوا بيسيبوا التابعة
-- قابلة للموافقة بعد ما الجهاز شالها (مراجعة ميوز جولة 3).
create or replace function public.cascade_reject_sale(
  p_shop uuid, p_sale uuid, p_op uuid, p_user uuid, p_rev_after int, p_note text,
  p_after timestamptz
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if p_sale is null then
    return;
  end if;

  insert into public.review_decisions (id, shop_id, op_id, decision, rev_after, decided_at, decided_by)
  select gen_random_uuid(), p_shop, q.op_id, 'rejected', p_rev_after, now(), p_user
  from public.review_queue q
  where q.shop_id = p_shop and q.sale_id = p_sale
    and q.status = 'pending' and q.op_id <> p_op
    -- التابعة بس: اللي وصلت بعد العملية المرفوضة. العمليات الأقدم أو المستقلة
    -- على نفس الفاتورة مالهاش ذنب، وما ينفعش تتشال من غير ما المالك يشوفها.
    and q.created_at > p_after
  on conflict (op_id) do nothing;

  update public.applied_ops a
  set status = 'rejected'
  where a.id in (
    select q.op_id from public.review_queue q
    where q.shop_id = p_shop and q.sale_id = p_sale
      and q.status = 'pending' and q.op_id <> p_op
      and q.created_at > p_after
  );

  update public.review_queue q
  set status = 'rejected', decided_by = p_user,
      decision_note = coalesce(p_note, 'cascade_of:' || p_op)
  where q.shop_id = p_shop and q.sale_id = p_sale
    and q.status = 'pending' and q.op_id <> p_op
    and q.created_at > p_after;
end;
$$;

revoke all on function public.cascade_reject_sale(uuid, uuid, uuid, uuid, int, text, timestamptz) from public;
revoke all on function public.cascade_reject_sale(uuid, uuid, uuid, uuid, int, text, timestamptz) from anon, authenticated;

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
        v_reason := public.sale_precheck(v_row.shop_id, v_performer, v_performer_role,
                                         v_row.kind, v_row.payload, true);
      exception when others then
        v_reason := 'bad_payload';
      end;
    end if;
    if v_reason is not null then
      -- عملية مش هتتنفذ أبدًا: بتتقفل برفض صريح بالسبب بدل ما تفضل pending.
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

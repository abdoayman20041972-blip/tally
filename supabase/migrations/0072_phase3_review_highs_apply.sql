-- المرحلة ٣ (مراجعة جيمناي هليوم، عالي-2 وعالي-3): بوابة العمليات.
--
-- الدالة معادة بالكامل هنا لأن القاعدة «مفيش تعديل على migration قديم»، والفرق
-- عن 0051 تلات حاجات:
--
-- (١) عالي-2: فرع العضو الموقوف/المشال بقى تحت قفل العضو وسقف الـ20 صف زي
--     0024 و0031. من غيرهم العضو ده كان بيغرق طابور المراجعة بلا حد.
-- (٢) عالي-3: تصحيح الرصيد بقى تحت قفل استشاري لكل (محل، عميل) قبل فحص
--     السقف، فتصحيحان متزامنان ما بيتخطوش السقف.
-- (٣) نداء `sale_precheck` بقى بلا `p_approved` — التوقيع الجديد في 0071
--     بياخد السبب المحسوم بدل «موافق على كل حاجة» (عالي-9).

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
  v_reason text;
  v_review_reason text;
  v_rows int := 0;
  v_expected int := 1;
  v_sale_id uuid;
  v_current jsonb;
  v_before jsonb;
  v_performer uuid;
begin
  if coalesce(v_kind, '') not in (
    'open_sale', 'add_sale_line', 'update_sale_line', 'set_sale_customer', 'finalize_sale',
    'void_open_sale', 'take_over_open_sale', 'collect_debt', 'adjust_customer_balance',
    'set_sale_note', 'void_collection'
  ) then
    return public.apply_operation_0033(payload);
  end if;

  if v_user is null then
    return jsonb_build_object('status', 'rejected', 'reason', 'no_session');
  end if;

  begin
    v_op_id := (payload->>'op_id')::uuid;
  exception when others then
    return jsonb_build_object('status', 'rejected', 'reason', 'bad_op_id');
  end;
  if v_op_id is null then
    return jsonb_build_object('status', 'rejected', 'reason', 'bad_op_id');
  end if;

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
    select m.shop_id into v_shop
    from public.shop_members m
    where m.user_id = v_user
    order by (m.removed_at is null) desc, m.active desc
    limit 1;
    if v_shop is null then
      update public.applied_ops set status = 'rejected' where id = v_op_id;
      return jsonb_build_object('status', 'rejected', 'reason', 'no_membership');
    end if;
    if octet_length(payload::text) > 32768 then
      perform public.mark_rejected(v_shop, v_user, v_op_id, v_kind, 'bad_payload', 'owner');
      return jsonb_build_object('status', 'rejected', 'reason', 'bad_payload', 'op_id', v_op_id);
    end if;
    -- سقف الـ20 صف وقفل العضو (0024 و0031): عضو موقوف أو مشال عنده JWT صالح
    -- كان يقدر يغرق `review_queue` بعدد غير محدود من عمليات البيع المعلقة —
    -- نفس الثغرة اللي اتقفلت في 0024 للأنواع القديمة، ورجعت هنا مع أنواع
    -- المرحلة 3 (مراجعة جيمناي هليوم، عالي-2).
    perform pg_advisory_xact_lock(hashtext('member_inactive_queue:' || v_user::text));
    if (
      select count(*) from public.review_queue q
      where q."by" = v_user and q.reason = 'member_inactive' and q.status = 'pending'
    ) >= 20 then
      update public.applied_ops set status = 'rejected' where id = v_op_id;
      perform public.mark_rejected(v_shop, v_user, v_op_id, v_kind, 'queue_full', 'owner');
      return jsonb_build_object('status', 'rejected', 'reason', 'queue_full', 'op_id', v_op_id);
    end if;
    perform public.enqueue_review(v_shop, v_user, v_op_id, v_kind, payload, null, 'member_inactive');
    -- `sale_id` لازم يتسجّل هنا كمان: الـcascade بيلف على عمليات نفس الفاتورة،
    -- وعملية عضو موقوف من غير sale_id بتفضل pending برّه الـcascade (مراجعة
    -- ميوز جولة 3).
    if payload ? 'sale_id' then
      begin
        -- الفاتورة لازم تكون من نفس المحل: من غير الشرط ده العملية بتتعلّق
        -- بفاتورة محل تاني، والـcascade بيرجّع `rev_after` بتاعها (تسريب بين
        -- المحلات، مراجعة ميوز جولة 4).
        update public.review_queue q
        set sale_id = s.id
        from public.sales s
        where q.op_id = v_op_id
          and s.id = (payload->>'sale_id')::uuid
          and s.shop_id = v_shop;
      exception when others then
        null;
      end;
    end if;
    return jsonb_build_object('status', 'review', 'reason', 'member_inactive', 'op_id', v_op_id);
  end if;
  if v_memberships > 1 then
    update public.applied_ops set status = 'rejected' where id = v_op_id;
    return jsonb_build_object('status', 'rejected', 'reason', 'duplicate_membership');
  end if;

  select m.shop_id, m.role into v_shop, v_role
  from public.shop_members m
  where m.user_id = v_user and m.active and m.removed_at is null;

  if octet_length(payload::text) > 32768 then
    perform public.mark_rejected(v_shop, v_user, v_op_id, v_kind, 'bad_payload', 'shared');
    return jsonb_build_object('status', 'rejected', 'reason', 'bad_payload', 'op_id', v_op_id);
  end if;

  -- `sale_id` من الحمولة بيتقبل بس لو الفاتورة بتاعة محل العضو: الرد بيرجّع
  -- `current` = لقطة الفاتورة، ولو أخدنا المعرّف على عماه أي جهاز يقدر يقرا
  -- فاتورة محل تاني من رد العملية (مراجعة ميوز، ع-8 — تسريب بين المحلات).
  if payload ? 'sale_id' then
    begin
      v_sale_id := (payload->>'sale_id')::uuid;
    exception when others then
      v_sale_id := null;
    end;
    if v_sale_id is not null and not exists (
      select 1 from public.sales s where s.id = v_sale_id and s.shop_id = v_shop
    ) then
      v_sale_id := null;
    end if;
  end if;
  v_before := case when v_sale_id is null then null else public.sale_snapshot(v_sale_id) end;

  -- (١) الشكل والحدود والصلاحيات.
  -- استثناء جوه الفحص (تحويل أو قراءة) بيتحول رفضًا نظيفًا: من غير الحارس ده
  -- المعاملة كلها بترجع، والجهاز بيعيد الإرسال في حلقة (مراجعة ميوز جولة ٦).
  begin
    v_reason := public.validate_operation(v_shop, v_role, v_kind, payload);
  exception when others then
    v_reason := 'bad_payload';
  end;
  if v_reason is not null then
    -- طلب استلام الكاشير مراجعة بسبب خاص، مش رفض: المالك هو اللي بيقرر
    -- (قرار 2026-12-25). باقي أسباب الشكل والصلاحيات لسه رفضًا.
    if v_reason in ('permission_denied', 'take_over_request') then
      v_review_reason := case when v_reason = 'permission_denied'
                              then 'permission_pending' else v_reason end;
      perform public.enqueue_review(v_shop, v_user, v_op_id, v_kind, payload, v_before,
                                   v_review_reason);
      update public.review_queue q
      set sale_id = v_sale_id where q.op_id = v_op_id;
      return jsonb_build_object('status', 'review', 'reason', v_review_reason,
                                'op_id', v_op_id, 'current', v_before);
    end if;
    perform public.mark_rejected(v_shop, v_user, v_op_id, v_kind, v_reason,
                                public.operation_reason_scope(v_reason));
    return jsonb_build_object('status', 'rejected', 'reason', v_reason, 'op_id', v_op_id);
  end if;

  -- تصحيح الرصيد بيقرا مجموع التصحيحات ويقارنه بالافتتاحي، فتصحيحان متزامنان
  -- بيقروا نفس المجموع ويتخطوا السقف الاتنين. القفل على (المحل، العميل) بيمسك
  -- من قبل القراءة لحد آخر المعاملة (مراجعة جيمناي هليوم، عالي-3).
  if v_kind = 'adjust_customer_balance' then
    perform pg_advisory_xact_lock(
      hashtext('adjust_opening:' || v_shop::text || ':' || coalesce(payload->>'customer_id', ''))
    );
  end if;

  -- (٢) فحوص الحالة، بترتيب الخطة.
  begin
    v_reason := public.sale_precheck(v_shop, v_user, v_role, v_kind, payload);
  exception when others then
    v_reason := 'bad_payload';
  end;
  if v_reason is not null then
    v_current := case when v_sale_id is null then null else public.sale_snapshot(v_sale_id) end;
    -- المراجعة للحاجات اللي المالك له حق القرار فيها، بما فيها حقائق بايتة
    -- (استلام حصل، ساعة جهاز). `lines_diverged` رفض صريح: الحمولة اتبنت على
    -- أسطر مبقاش لها وجود، فالموافقة هتنفّذ إجمالي محدش اتفق عليه.
    if v_reason in ('sale_rev_conflict', 'owner_changed', 'business_date_skew',
                    'price_drift', 'void_window_expired', 'take_over_request') then
      perform public.enqueue_review(v_shop, v_user, v_op_id, v_kind, payload, v_before, v_reason);
      update public.review_queue q
      set sale_id = v_sale_id,
          base_rev = case when v_current is null then q.base_rev
                          else (v_current->>'rev')::int end
      where q.op_id = v_op_id;
      return jsonb_build_object(
        'status', 'review', 'reason', v_reason, 'op_id', v_op_id,
        'current', v_current,
        'lines', case when v_reason = 'lines_diverged' and v_sale_id is not null
                      then public.sale_lines_snapshot(v_sale_id) else null end
      );
    end if;
    perform public.mark_rejected(v_shop, v_user, v_op_id, v_kind, v_reason,
                                public.operation_reason_scope(v_reason));
    -- لقطة الأسطر بترجع مع الرفض برضه: الجهاز بيعيد المزامنة من السيرفر بدل ما
    -- يفضل شايف حاجة تانية.
    return jsonb_build_object('status', 'rejected', 'reason', v_reason, 'op_id', v_op_id,
                              'current', v_current,
                              'lines', case when v_reason = 'lines_diverged' and v_sale_id is not null
                                            then public.sale_lines_snapshot(v_sale_id) else null end);
  end if;

  -- (٣) التنفيذ. عدد الصفوف المعلن في العقد هو الفحص الأخير.
  if v_kind = 'finalize_sale' then
    v_expected := 1 + (case when (payload->>'paid_cash')::int > 0 then 1 else 0 end)
                    + (case when (payload->>'on_credit')::int > 0 then 1 else 0 end);
  end if;

  begin
    v_rows := public.execute_operation(v_shop, v_user, v_role, v_kind, payload, v_op_id);
    if v_rows <> v_expected then
      raise exception 'rows_mismatch';
    end if;
  exception when others then
    if sqlerrm = 'rows_mismatch' then
      update public.applied_ops set status = 'rejected' where id = v_op_id;
      perform public.mark_rejected(v_shop, v_user, v_op_id, v_kind, 'rows_mismatch', 'shared');
      return jsonb_build_object('status', 'rejected', 'reason', 'rows_mismatch', 'op_id', v_op_id);
    end if;
    if sqlstate = '23505' then
      -- تصادم فريد: رقم فاتورة أو معرّف تحصيل اتاخد في نفس اللحظة.
      v_reason := case when v_kind = 'collect_debt' then 'collection_duplicate'
                       else 'receipt_conflict' end;
      update public.applied_ops set status = 'rejected' where id = v_op_id;
      perform public.mark_rejected(v_shop, v_user, v_op_id, v_kind, v_reason, 'shared');
      return jsonb_build_object('status', 'rejected', 'reason', v_reason, 'op_id', v_op_id);
    end if;
    -- أي خطأ تاني: العملية كاملة في المراجعة، مفيش عملية بتضيع.
    perform public.enqueue_review(v_shop, v_user, v_op_id, v_kind, payload, v_before, sqlerrm);
    update public.review_queue q set sale_id = v_sale_id where q.op_id = v_op_id;
    return jsonb_build_object('status', 'review', 'reason', 'server_error', 'op_id', v_op_id);
  end;

  v_current := case when v_sale_id is null then null else public.sale_snapshot(v_sale_id) end;
  return jsonb_build_object('status', 'applied', 'op_id', v_op_id, 'rows', v_rows,
                            'current', v_current);
end;
$$;

revoke all on function public.apply_operation(jsonb) from public;
revoke all on function public.apply_operation(jsonb) from anon;
grant execute on function public.apply_operation(jsonb) to authenticated;

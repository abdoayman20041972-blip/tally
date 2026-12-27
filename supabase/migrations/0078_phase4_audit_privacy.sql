-- المرحلة 4 (بند 7 و8 و9): تدقيق «ملغية ومعدلة»، خصوصية التاريخ، وحالة بطاقة
-- المراجعة، وقرار المراجعة النهائي.
--
-- اللي في الملف ده:
--
-- (1) `entity_revisions.sale_id` و`sale_owner_id`: العمودين الحاكمين لشرط
--     الخصوصية على الصف نفسه (بند 9)، مع backfill مرة واحدة.
-- (2) `review_queue.state`: عقد حالة البطاقة بمخطط (بند 7) مش كلام —
--     open/stale/superseded/decided، مع `supersedes_op_id` و`rev_after`.
-- (3) `public.can_view_revision(shop_id, entity_type, sale_owner_id)`: الشرط
--     الواحد اللي في بند 9، بأقواسه.
-- (4) سياسات `entity_revisions` و`op_log` و`review_queue`.
-- (5) `decide_review`: الملاحظة اختيارية، إعادة التحقق وقت القرار (stale_base)،
--     `already_decided` نجاح فعلي مش تنفيذ تاني، وحالة البطاقة.
-- (6) `reset_review_base`: زر «إعادة تأسيس الأساس» للمالك.
--
-- ملاحظة مكتوبة بصراحة: شرط `op_log` في بند 9 مكتوب `shop_id = auth.shop_id()`،
-- والدالة دي مش موجودة في المشروع (التوكن بيحط shop_id في app_metadata، والفحص
-- في المشروع كله بـ`is_active_member`). استخدمت `is_active_member` — نفس المعنى
-- مع الحفاظ على شرط العضوية النشطة اللي 0028 بيشترطه. مسجّل في DECISIONS.md.

-- ---------- (1) عمودا الخصوصية ----------
alter table public.entity_revisions add column if not exists sale_id uuid;
alter table public.entity_revisions add column if not exists sale_owner_id uuid;
create index if not exists entity_revisions_sale_idx on public.entity_revisions (sale_id);

-- backfill مرة واحدة: صفوف الفاتورة اللي ليها صف sale معروف.
update public.entity_revisions r
set sale_id = r.entity_id,
    sale_owner_id = s.created_by
from public.sales s
where r.entity_type = 'sale'
  and s.id = r.entity_id
  and (r.sale_id is null or r.sale_owner_id is null);

-- الصفوف اللي مش قابلة للاستنتاج (دفتر/إعدادات/أجهزة/موردين) تفضل null
-- ⇒ المالك بس.

-- ---------- (2) حالة بطاقة المراجعة ----------
alter table public.review_queue
  add column if not exists state text not null default 'open';
alter table public.review_queue
  add column if not exists supersedes_op_id uuid;
alter table public.review_queue
  add column if not exists rev_after integer;
alter table public.review_queue
  add column if not exists decided_at timestamptz;

alter table public.review_queue drop constraint if exists review_queue_state_check;
alter table public.review_queue
  add constraint review_queue_state_check
  check (state in ('open', 'stale', 'superseded', 'decided'));

-- الصفوف القديمة: المحسوم بـstatus بيتقفل، والباقي مفتوح.
update public.review_queue q
set state = case when q.status = 'pending' then 'open' else 'decided' end,
    decided_at = case when q.status = 'pending' then null else q.received_at end
where q.state = 'open' and q.status <> 'pending';

create index if not exists review_queue_state_idx on public.review_queue (shop_id, state);

-- ---------- (3) شرط رؤية المراجعة (بند 9) ----------
-- (م-٧) دور العضو بيتقرا مرة واحدة، وبشرط العضوية النشطة جوه نفس الاستعلام:
-- الاستعلام الفرعي كان بيتكرر لكل صف، والأمان كان معتمد على ترتيب التقييم بدل
-- اشتراط active وremoved_at is null صراحةً.
create or replace function public.can_view_revision(
  p_shop uuid, p_entity_type text, p_sale_owner uuid
)
returns boolean
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_role text;
begin
  select m.role into v_role
  from public.shop_members m
  where m.user_id = auth.uid()
    and m.shop_id = p_shop
    and m.active
    and m.removed_at is null
  limit 1;
  if v_role is null then
    return false;
  end if;
  if v_role = 'owner' then
    return true;
  end if;
  return p_entity_type = 'sale'
    and p_sale_owner = auth.uid()
    and public.has_cashier_permission(p_shop, v_role, 'full_edit_history');
end;
$$;

revoke all on function public.can_view_revision(uuid, text, uuid) from public;
revoke all on function public.can_view_revision(uuid, text, uuid) from anon;
grant execute on function public.can_view_revision(uuid, text, uuid) to authenticated;

-- ---------- (4) السياسات ----------
drop policy if exists entity_revisions_select on public.entity_revisions;
create policy entity_revisions_select on public.entity_revisions
  for select to authenticated
  using (public.can_view_revision(shop_id, entity_type, sale_owner_id));

-- سجل العمليات: صفوفه هو، أو من عنده رؤية سجلات الكاشيرين.
--
-- بند 9 في الخطة بيكتب `scope = 'shared' OR ...`، وده بيرجّع قرار 0028 (الكاشير
-- بيشوف عملياته هو بس، ورؤية الكل صلاحية للمالك) لورا. القرار المسجل في
-- DECISIONS.md (23 ديسمبر) أحدث وأخص، فالمشروط بقى زي 0028 — والتغيير الوحيد
-- في المرحلة 4 إن الممنوح `can_view_all_logs` بيشوف الكل زي المالك.
drop policy if exists op_log_select on public.op_log;
create policy op_log_select on public.op_log
  for select to authenticated
  using (
    public.is_active_member(shop_id)
    and (
      public.member_can_view_all_logs(shop_id)
      or "by" = auth.uid()
    )
  );

-- طابور المراجعة: صفوفه هو (بأي حالة، عشان العضو المشال يعرف القرار — 0029)،
-- أو المالك.
--
-- (ع-٢) شرط `is_active_member` صريح زي `op_log_select` و`entity_revisions_select`:
-- السياسة كانت بتتحقق من `"by" = auth.uid()` أو الدالة المساعدة من غير شرط
-- العضوية، فالدفاع المتعمّق كان معتمد على الدالة لوحدها.
-- (م-٦) و`can_view_all_logs` ما بقتش توسّع الرؤية هنا: مصفوفة بند ٩ بتنص إن
-- الكاشير الممنوح يرى «صفوفه» في `review_queue`، والسياسة كانت بتسمح له يقرا
-- بطاقات كل الكاشيرين وحمولاتها. رؤية السجلات (`op_log`) حاجة، وقراءة حمولات
-- عمليات الزمايل حاجة تانية.
drop policy if exists review_queue_select on public.review_queue;
create policy review_queue_select on public.review_queue
  for select to authenticated
  using (
    -- صفوفه هو بأي حالة — بما فيها العضو المشال: قراره هو اللي بيعرفه (0029،
    -- و`phase1_review_queue_visibility` بيثبت الحالة دي).
    "by" = auth.uid()
    -- وتوسيع الرؤية لعضو نشط مالك بس، بشرط العضوية صريحًا (ع-٢).
    or (
      public.is_active_member(shop_id)
      and public.is_shop_owner(shop_id)
    )
  );

-- ---------- (5) كتابة المراجعة بتحمل العمودين ----------
create or replace function public.write_entity_revision(
  p_shop uuid, p_type text, p_entity uuid, p_before jsonb, p_after jsonb,
  p_action text, p_user uuid, p_op uuid
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_rev int;
  v_sale uuid;
  v_owner uuid;
begin
  if p_type = 'sale' then
    v_sale := p_entity;
    -- (ل-9) فلتر المحل: المعرّف لوحده كان يكفي لقراءة مالك فاتورة من محل تاني.
    select s.created_by into v_owner
    from public.sales s where s.id = p_entity and s.shop_id = p_shop;
  end if;
  perform pg_advisory_xact_lock(hashtext('entity_rev:' || p_type || ':' || p_entity::text));
  select coalesce(max(r.rev), 0) + 1 into v_rev
  from public.entity_revisions r
  where r.entity_type = p_type and r.entity_id = p_entity;
  insert into public.entity_revisions
    (id, shop_id, entity_type, entity_id, rev, before_json, after_json, action, "by", at, op_id,
     sale_id, sale_owner_id)
  values
    (gen_random_uuid(), p_shop, p_type, p_entity, v_rev, p_before, p_after, p_action, p_user, now(),
     p_op, v_sale, v_owner);
end;
$$;

revoke all on function public.write_entity_revision(uuid, text, uuid, jsonb, jsonb, text, uuid, uuid)
  from public;
revoke all on function public.write_entity_revision(uuid, text, uuid, jsonb, jsonb, text, uuid, uuid)
  from anon, authenticated;

-- ---------- (6) قرار المراجعة ----------
--
-- التغييرات عن 0031:
-- - الملاحظة اختيارية (بند 1 و7، والملزمة 9.3): الرفض من غير سبب مسموح.
-- - إعادة التحقق وقت القرار: قاعدة الفاتورة اتغيرت → `stale_base`، والبطاقة
--   بترجع `stale` مش بتتنفذ على أساس قديم (بند 7).
-- - `already_decided` نجاح فعلي: البطاقة المحسومة ما بتتنفذش تاني، والرد بيقول
--   القرار المخزون بدل ما يبان كأنه فشل (بند 1).
-- - حالة البطاقة بتتحرك: open → decided، أو open → stale.
-- - المنفّذ هو صاحب العملية (`review_queue.by`)، والتحقق بيمشي باسمه عن طريق
--   `app.acting_user` — الموافقة مش تنفيذ باسم الموافق (0029).
create or replace function public.decide_review(p_op_id uuid, p_decision text, p_note text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := auth.uid();
  v_shop uuid;
  v_row public.review_queue%rowtype;
  v_rows int := 0;
  v_decided int := 0;
  v_performer uuid;
  v_performer_role text;
  v_role_for_check text;
  v_reason text;
  v_note text;
  v_base jsonb;
  v_now_base jsonb;
  v_sale_id uuid;
  v_rev_after int;
  -- حمولة القرار بعد التعديل: الموافقة على بطاقة تأخر أو جهاز مختلف بتمشي
  -- بصلاحية المالك وبجهاز الفاتورة نفسه، وإلا إعادة التحقق بترجّع نفس سبب
  -- البطاقة للأبد والبطاقة تتحول stale بدل ما تتنفذ.
  v_payload jsonb;
  v_exec_payload jsonb;
  v_device text;
  v_parent uuid;
  v_seen uuid[] := array[]::uuid[];
  v_depth int := 0;
  v_review_codes text[] := array['stale_base', 'sale_rev_conflict', 'owner_changed',
                                 'late_arrival'];
begin
  if v_user is null then
    return jsonb_build_object('status', 'rejected', 'reason', 'no_session');
  end if;
  if p_decision not in ('approve', 'reject') then
    return jsonb_build_object('status', 'rejected', 'reason', 'bad_decision');
  end if;

  select * into v_row from public.review_queue r where r.op_id = p_op_id for update;
  if not found then
    return jsonb_build_object('status', 'rejected', 'reason', 'not_found');
  end if;

  v_shop := v_row.shop_id;
  if not public.is_shop_owner(v_shop) then
    return jsonb_build_object('status', 'rejected', 'reason', 'owner_only');
  end if;

  if v_row.state = 'decided' or v_row.status <> 'pending' then
    return jsonb_build_object(
      'status', 'decided',
      'decision', case v_row.status when 'approved' then 'approve' else 'reject' end,
      'reason', 'already_decided',
      'op_id', p_op_id,
      'rows', 0
    );
  end if;
  -- البطاقة الميتة (stale) بتترفض عادي: الرفض مش تنفيذ، والمقبرة اللي كانت
  -- بتمنع حتى الرفض كانت بتسيب العمليات معلقة للأبد.
  if v_row.state = 'stale' and p_decision = 'approve' then
    return jsonb_build_object('status', 'stale', 'reason', 'stale_base', 'op_id', p_op_id);
  end if;
  if v_row.state = 'superseded' then
    return jsonb_build_object('status', 'rejected', 'reason', 'superseded', 'op_id', p_op_id);
  end if;

  -- المنفّذ صاحب العملية، والموافق بيسجل قراره لوحده.
  v_performer := coalesce(v_row."by", v_user);
  select m.role into v_performer_role
  from public.shop_members m
  where m.shop_id = v_shop and m.user_id = v_performer
  order by (m.removed_at is null) desc, m.active desc
  limit 1;
  v_performer_role := coalesce(v_performer_role, 'cashier');
  v_payload := v_row.payload;
  -- (م-٨) الحمولة اللي هتتنفّذ منفصلة عن المخزّنة: حقن owner_device_code لازم
  -- لإعادة التحقق، لكنه ما يغيّرش حمولة البطاقة اللي في السجل.
  v_exec_payload := v_row.payload;
  if v_payload ? 'sale_id' then
    begin
      v_sale_id := (v_payload->>'sale_id')::uuid;
    exception when others then
      v_sale_id := null;
    end;
  end if;
  -- مراجعة سببها صلاحية مقفولة: الموافقة هي المنح، فالتحقق بيتم بصلاحية المالك.
  -- ومراجعة سببها مهلة أو جهاز: المالك هو اللي بيعدّي المهلة/الجهاز بقراره،
  -- فالتحقق بيتم بصلاحيته وبجهاز الفاتورة — وإلا نفس السبب يرجع للأبد.
  v_role_for_check := case
    when v_row.reason = 'permission_pending' then 'owner'
    else v_performer_role
  end;
  if v_row.reason in ('late_arrival', 'owner_changed') and v_sale_id is not null then
    select s.owner_device_code into v_device from public.sales s where s.id = v_sale_id;
    if v_device is not null then
      v_exec_payload := jsonb_set(v_exec_payload, '{device_code}', to_jsonb(v_device), true);
    end if;
  end if;

  if p_decision = 'approve' then
    -- (أ) إعادة التحقق من الأساس لأنواع الفاتورة (بند 7).
    if v_row.kind in ('edit_sale', 'void_sale', 'change_customer')
       and v_row.payload ? 'sale_id' then
      begin
        v_sale_id := (v_row.payload->>'sale_id')::uuid;
      exception when others then
        v_sale_id := null;
      end;
      if v_sale_id is not null then
        v_base := v_row.payload->'base_snapshot';
        v_now_base := public.sale_base_snapshot(v_shop, v_sale_id);
        -- اللقطة جاية من العميل، فالتحويل الرقمي بيتفحص قبل أي مقارنة: لقطة
        -- rev:"abc" كانت بترمي استثناء خام وتسيب البطاقة مفتوحة (مراجعة ميوز،
        -- جولة 3 عالي-7).
        if v_now_base is null
           or v_base is null
           or (case when (v_base->>'rev') ~ '^-?[0-9]{1,9}$' then (v_base->>'rev')::int end) is null
           or (case when (v_base->>'rev') ~ '^-?[0-9]{1,9}$' then (v_base->>'rev')::int end) <> coalesce((v_now_base->>'rev')::int, -2)
           or coalesce((case when (v_base->>'total') ~ '^-?[0-9]{1,9}$' then (v_base->>'total')::int end), -1) <> coalesce((v_now_base->>'total')::int, -2)
           or coalesce((case when (v_base->>'paid_cash') ~ '^-?[0-9]{1,9}$' then (v_base->>'paid_cash')::int end), -1)
                <> coalesce((v_now_base->>'paid_cash')::int, -2)
           or coalesce((case when (v_base->>'on_credit') ~ '^-?[0-9]{1,9}$' then (v_base->>'on_credit')::int end), -1)
                <> coalesce((v_now_base->>'on_credit')::int, -2)
           or coalesce((v_base->>'lines_digest'), '')
                <> coalesce((v_now_base->>'lines_digest'), '-')
           or (v_base->>'customer_id') is distinct from (v_now_base->>'customer_id') then
          update public.review_queue r
          set state = 'stale'
          where r.op_id = p_op_id and r.state = 'open';
          return jsonb_build_object(
            'status', 'stale', 'reason', 'stale_base', 'op_id', p_op_id,
            'current', public.sale_current_state(v_shop, v_sale_id)
          );
        end if;
      end if;
    end if;

    -- (ب) نفس تحقق النوع اللي apply_operation بيستخدمه، وباسم المنفّذ.
    if v_row.kind in ('create_product', 'update_product', 'set_product_active',
                      'reorder_products', 'set_prices', 'create_customer', 'update_customer',
                      'set_customer_active', 'set_credit_limit', 'record_opening_balance') then
      perform pg_advisory_xact_lock(hashtext('catalog:' || v_shop::text));
    end if;
    perform set_config('app.acting_user', v_performer::text, true);
    -- موافقة المالك على بطاقة تأخر/جهاز: بتعدّي المهلة والجهاز بس، وبصلاحية
    -- المنفّذ نفسه (مراجعة ميوز، جولة 2 عالي-5).
    -- البطاقة اللي اتولدت من إعادة تأسيس أساس: المالك أسسها بنفسه، فقراره
    -- بيعتمد من غير ما المهلة أو الجهاز يرجّعوا نفس السبب في حلقة stale
    -- (مراجعة ميوز، جولة 2 عالي-4).
    if v_row.reason in ('late_arrival', 'owner_changed') or v_row.supersedes_op_id is not null then
      perform set_config('app.review_approval', 'on', true);
    end if;
    -- الإعدادات: فحص الدور بيسبق فحص المفتاح (قاعدة 0031/0034)، و`p_approved`
    -- بيتخطى فحوص الحالة مش فحص الصلاحية — فبنفحص الدور هنا صريح قبل النداء.
    if v_row.kind = 'update_setting' and v_performer_role is distinct from 'owner' then
      v_reason := 'owner_only';
    else
      -- `p_approved = true` زي 0071: دي مسار الموافقة، والفحص اللي بيعتمد على
      -- `p_approved` (0048) لازم يعرف كده. من غيرها الموافقة على استلام فاتورة
      -- كانت بترجع `device_not_sale` وتبقى rejected.
      v_reason := public.validate_operation(
        v_shop, v_role_for_check, v_row.kind, v_exec_payload, true);
    end if;
    perform set_config('app.review_approval', '', true);
    perform set_config('app.acting_user', '', true);

    -- فحوص الحالة بتاعة المرحلة ٣ (انحراف السعر، نافذة الإلغاء، انحراف
    -- التاريخ، تغيّر rev): 0071 بتنادي `sale_precheck` من مسار الموافقة بالسبب
    -- اللي المالك حسمه. 0078 (المرحلة ٤) ندت `validate_operation` بس، فالقرار
    -- كان بينفّذ أرقام المالك ما شافهاش بدل ما يعيد عرض الصف.
    if v_reason is null and v_row.kind in (
         'open_sale', 'add_sale_line', 'update_sale_line', 'set_sale_customer',
         'finalize_sale', 'void_open_sale', 'take_over_open_sale', 'collect_debt',
         'adjust_customer_balance', 'set_sale_note', 'void_collection') then
      begin
        v_reason := public.sale_precheck(
          v_shop, v_performer, v_performer_role, v_row.kind, v_exec_payload,
          v_row.reason, v_row.base_rev);
      exception when others then
        v_reason := 'bad_payload';
      end;
    end if;
    if v_reason = 'row_changed_review_again' then
      -- الفاتورة اتغيّرت بعد ما المالك شاف الصف: مش رفض ومش تنفيذ. الصف بيفضل
      -- معلّق و`base_rev` بيتظبط على rev السيرفر الحالي، فالكارت يرجع للمالك
      -- بالقيم الجديدة (قرار 26 ديسمبر، 0071).
      update public.review_queue r
      set base_rev = coalesce(
        (select s.rev from public.sales s where s.id = v_row.sale_id), r.base_rev
      )
      where r.op_id = p_op_id and r.status = 'pending';
      return jsonb_build_object(
        'status', 'review', 'reason', 'row_changed_review_again', 'op_id', p_op_id
      );
    end if;

    if v_reason is not null and v_reason = any (v_review_codes) then
      update public.review_queue r
      set state = 'stale'
      where r.op_id = p_op_id and r.state = 'open';
      return jsonb_build_object('status', 'stale', 'reason', v_reason, 'op_id', p_op_id);
    end if;

    if v_reason is not null then
      v_note := 'رفض عند الموافقة: ' || v_reason;
      update public.applied_ops set status = 'rejected' where id = p_op_id;
      update public.review_queue r
      set status = 'rejected',
          state = 'decided',
          decided_by = v_user,
          decided_at = now(),
          decision_note = coalesce(nullif(btrim(coalesce(p_note, '')), ''), v_note)
      where r.op_id = p_op_id and r.status = 'pending';
      get diagnostics v_decided = row_count;
      if v_decided <> 1 then
        return jsonb_build_object(
          'status', 'decided', 'reason', 'already_decided', 'op_id', p_op_id
        );
      end if;
      insert into public.op_log (id, shop_id, at, "by", kind, ref_type, ref_id, summary, scope, flags)
      values (
        gen_random_uuid(), v_shop, now(), v_user, 'review_decision', 'review', p_op_id,
        v_note, 'owner',
        jsonb_build_object('decision', 'rejected', 'reason', v_reason, 'validation', 'failed')
      );
      -- المسار ده بيرجع بدري، فلازم يقفل سلسلة الاستبدال بنفسه، وإلا العملية
      -- الأصلية تفضل معلّقة على جهاز صاحبها للأبد (مراجعة ميوز، جولة 3 عالي-2).
      v_parent := v_row.supersedes_op_id;
      v_seen := array[]::uuid[];
      -- من غير سقف: السقف كان بيسيب الجد الـ21 معلّقًا للأبد بصمت، ومصفوفة
      -- الزيارات بتمنع الدوران لو السلسلة اتلفّت (مراجعة ميوز، جولة 4 عالي-4).
      while v_parent is not null and not (v_parent = any(v_seen)) loop
        v_seen := v_seen || v_parent;
        update public.applied_ops a
        set status = 'rejected'
        where a.id = v_parent
          and a.status = 'review'
          and exists (
            select 1 from public.review_queue r2
            where r2.op_id = a.id and r2.shop_id = v_shop
          );
        update public.review_queue r
        set status = 'rejected',
            state = 'superseded',
            decided_by = v_user,
            decided_at = now(),
            decision_note = 'superseded_by:' || p_op_id::text
        where r.op_id = v_parent and r.status = 'pending';
        select r.supersedes_op_id into v_parent
        from public.review_queue r where r.op_id = v_parent and r.shop_id = v_shop;
      end loop;
      -- سلسلة الفاتورة: رفض العملية الأولى بيقفل اللواحق المعلّقة على نفس
      -- الفاتورة (0052). 0078 ندت مسار الرفض من غير النداء ده، فاللاحقة كانت
      -- تفضل pending وقابلة للموافقة بعد ما الجهاز شالها.
      if v_row.sale_id is not null then
        perform public.cascade_reject_sale(
          v_shop, v_row.sale_id, p_op_id, v_user, v_rev_after, null, v_row.created_at);
      end if;
      return jsonb_build_object(
        'status', 'rejected', 'reason', v_reason, 'op_id', p_op_id, 'decision', 'rejected'
      );
    end if;

    v_rows := public.execute_operation(
      v_shop, v_performer, v_role_for_check, v_row.kind, v_exec_payload, p_op_id
    );
    if v_rows <> 1 and v_row.kind not in ('set_prices', 'reorder_products') then
      raise exception 'decide_review: لم يتم كتابة أي صف للعملية % (rows=%)', p_op_id, v_rows;
    end if;
    -- (م-٨) القلب محروس: صف applied_ops بيتغيّر من review لـapplied بس، فسباق
    -- تزامن ما بيقلبش حالة صف اتقفل على قرار تاني.
    insert into public.applied_ops (id, status, at)
    values (p_op_id, 'applied', now())
    on conflict (id) do update set status = 'applied'
    where public.applied_ops.status = 'review';

    if v_sale_id is not null then
      select s.rev into v_rev_after from public.sales s where s.id = v_sale_id;
    end if;
  else
    update public.applied_ops set status = 'rejected' where id = p_op_id;
  end if;

  -- البطاقة اللي اتبدل أساسها بتتقفل بقرار البطاقة الجديدة: من غير كده عملية
  -- الجهاز الأصلية تفضل `review` في `pending_ops` والفاتورة مقفولة على صاحبها
  -- للأبد (مراجعة ميوز، عالي-14).
  if v_row.supersedes_op_id is not null then
    -- سلسلة الاستبدال كلها بتتقفل، مش الأب المباشر بس: أ←ب←ج كانت بتسيب أ
    -- معلّقة للأبد (مراجعة ميوز، جولة 3 عالي-2).
    v_parent := v_row.supersedes_op_id;
    v_seen := array[]::uuid[];
    while v_parent is not null and not (v_parent = any(v_seen)) loop
      v_seen := v_seen || v_parent;
      update public.applied_ops a
      set status = case when p_decision = 'approve' then 'applied' else 'rejected' end
      where a.id = v_parent
        and a.status = 'review'
        and exists (
          select 1 from public.review_queue r2
          where r2.op_id = a.id and r2.shop_id = v_shop
        );
      update public.review_queue r
      set status = case when p_decision = 'approve' then 'approved' else 'rejected' end,
          state = 'superseded',
          decided_by = v_user,
          decided_at = now(),
          decision_note = 'superseded_by:' || p_op_id::text
      where r.op_id = v_parent and r.status = 'pending';
      select r.supersedes_op_id into v_parent
      from public.review_queue r where r.op_id = v_parent and r.shop_id = v_shop;
    end loop;
  end if;

  update public.review_queue r
  set status = case when p_decision = 'approve' then 'approved' else 'rejected' end,
      state = 'decided',
      decided_by = v_user,
      decided_at = now(),
      decision_note = nullif(btrim(coalesce(p_note, '')), ''),
      rev_after = v_rev_after
  where r.op_id = p_op_id and r.status = 'pending';
  get diagnostics v_decided = row_count;
  if v_decided <> 1 then
    return jsonb_build_object(
      'status', 'decided', 'reason', 'already_decided', 'op_id', p_op_id
    );
  end if;

  -- رفض المالك بيقفل سلسلة الفاتورة على السيرفر (0052/0071): نفس النداء في
  -- مسار الرفض الصريح، وإلا اللواحق تفضل معلّقة.
  if p_decision = 'reject' and v_row.sale_id is not null then
    perform public.cascade_reject_sale(
      v_shop, v_row.sale_id, p_op_id, v_user, v_rev_after,
      'cascade_of:' || p_op_id, v_row.created_at);
  end if;

  insert into public.op_log (id, shop_id, at, "by", kind, ref_type, ref_id, summary, scope, flags)
  values (
    gen_random_uuid(), v_shop, now(), v_user, 'review_decision', 'review', p_op_id,
    p_decision || coalesce(': ' || nullif(btrim(p_note), ''), ''),
    'owner', jsonb_build_object('decision', p_decision)
  );

  return jsonb_build_object(
    'status', 'decided', 'decision', p_decision, 'rows', v_rows, 'rev_after', v_rev_after
  );
end;
$$;

revoke all on function public.decide_review(uuid, text, text) from public;
revoke all on function public.decide_review(uuid, text, text) from anon;
grant execute on function public.decide_review(uuid, text, text) to authenticated;

-- ---------- (7) إعادة تأسيس الأساس (بند 7) ----------
-- المالك بس. البطاقة اللي أساسها اتغير بتتحول `superseded`، وبتتولد محاولة
-- جديدة على أساس مقروء من جديد — مش على أرقام محفوظة من قبل.
create or replace function public.reset_review_base(p_op_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := auth.uid();
  v_row public.review_queue%rowtype;
  v_shop uuid;
  v_sale_id uuid;
  v_new_op uuid := gen_random_uuid();
  v_payload jsonb;
  v_base jsonb;
  v_current jsonb;
  v_superseded int := 0;
begin
  if v_user is null then
    return jsonb_build_object('status', 'rejected', 'reason', 'no_session');
  end if;
  select * into v_row from public.review_queue r where r.op_id = p_op_id for update;
  if not found then
    return jsonb_build_object('status', 'rejected', 'reason', 'not_found');
  end if;
  v_shop := v_row.shop_id;
  if not public.is_shop_owner(v_shop) then
    return jsonb_build_object('status', 'rejected', 'reason', 'owner_only');
  end if;
  if v_row.state <> 'stale' then
    return jsonb_build_object('status', 'rejected', 'reason', 'not_stale');
  end if;
  -- بطاقة تحصيل (مفيش sale_id): مفيش أساس فاتورة يتأسس من جديد، فاللي بيحصل
  -- إنها تتبدّل ببطاقة جديدة مفتوحة والمالك يقرر. قبل كده كانت بترجع not_stale
  -- وتعلق للأبد و`applied_ops` بيفضل review.
  if v_row.payload ? 'sale_id' then
    begin
      v_sale_id := (v_row.payload->>'sale_id')::uuid;
    exception when others then
      v_sale_id := null;
    end;
    if v_sale_id is null then
      return jsonb_build_object('status', 'rejected', 'reason', 'bad_payload');
    end if;

    v_base := public.sale_base_snapshot(v_shop, v_sale_id);
    if v_base is null then
      return jsonb_build_object('status', 'rejected', 'reason', 'sale_not_found');
    end if;
    v_current := public.sale_current_state(v_shop, v_sale_id);
    v_payload := jsonb_set(
      jsonb_set(v_row.payload, '{base_snapshot}', v_base),
      '{base_rev}', to_jsonb((v_base->>'rev')::int)
    );
  else
    v_base := v_row.payload->'base_snapshot';
    -- البطاقة الجديدة بتورث أساسها من البطاقة القديمة، ولو القديمة اتخزنت بلا
    -- أساس (بطاقات قديمة/عضو موقوف) بنبنيه من صف الدفتر بدل ما نولّد بطاقة عمياء
    -- تانية (مراجعة ميوز، جولة 8 عالي-1).
    v_current := coalesce(
      v_row.before_snapshot,
      public.card_base(v_shop, v_row.kind, v_row.payload)
    );
    v_payload := v_row.payload;
    -- بطاقة من غير sale_id بتبني أساسها من حمولة العميل، فـrev بيتفحص رقميًا
    -- قبل التحويل، وإلا الـreset بيفشل بخطأ خام والبطاقة تفضل معلّقة
    -- (مراجعة ميوز، جولة 3 عالي-7). الرفض لـrev موجود ومشوّه بس: حمولات
    -- void_collection وforgive_customer_debt مالهاش rev خالص، والرفض على
    -- غيابه كان بيسدّ مسار إعادة ضبطها كلها (مراجعة ميوز، جولة 4 عالي-1).
    -- (ل-11) `!~` على NULL بيرجع NULL فيمر صامتًا؛ coalesce بيحوّل الغياب لنص
    -- فاضي، والغياب نفسه مسموح (حمولات مالهاش rev).
    if (v_base ? 'rev') and coalesce(v_base->>'rev', '') !~ '^-?[0-9]{1,9}$' then
      return jsonb_build_object('status', 'rejected', 'reason', 'bad_payload');
    end if;
  end if;
  v_payload := jsonb_set(v_payload, '{op_id}', to_jsonb(v_new_op::text));
  -- `performed_at` بيفضل زي ما الكاشير عمله. تحويله لـ`now()` كان بيخلي العملية
  -- المتأخرة تعدّي المهلة بحساب غلط، والمالك هو اللي بيعدّي المهلة بقراره.

  update public.review_queue r
  set state = 'superseded'
  where r.op_id = p_op_id and r.state = 'stale';
  get diagnostics v_superseded = row_count;
  if v_superseded <> 1 then
    return jsonb_build_object('status', 'rejected', 'reason', 'not_stale');
  end if;

  insert into public.review_queue
    (id, shop_id, op_id, kind, payload, before_snapshot, base_rev, "by", performed_at,
     received_at, reason, status, state, supersedes_op_id)
  values (
    gen_random_uuid(), v_shop, v_new_op, v_row.kind, v_payload, v_current,
    coalesce((v_base->>'rev')::int, v_row.base_rev), v_row."by", v_row.performed_at, now(),
    v_row.reason, 'pending', 'open', p_op_id
  );

  insert into public.op_log (id, shop_id, at, "by", kind, ref_type, ref_id, summary, scope, flags)
  values (
    gen_random_uuid(), v_shop, now(), v_user, 'review_reset_base', 'review', v_new_op,
    'إعادة تأسيس أساس بطاقة مراجعة', 'owner',
    jsonb_build_object('supersedes', p_op_id, 'rev', (v_base->>'rev')::int)
  );

  return jsonb_build_object(
    'status', 'reset', 'op_id', v_new_op, 'supersedes', p_op_id,
    'base_snapshot', v_base, 'current', v_current
  );
end;
$$;

revoke all on function public.reset_review_base(uuid) from public;
revoke all on function public.reset_review_base(uuid) from anon;
grant execute on function public.reset_review_base(uuid) to authenticated;

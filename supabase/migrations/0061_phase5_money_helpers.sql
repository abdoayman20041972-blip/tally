-- المرحلة 5 (بند 3 و5): تنفيذ عمليات الموردين والمشتريات والدفعات والدين.
--
-- كل نوع هنا بيكتب كل حاجة في نفس المعاملة: الصف + قيد الدفتر + صف الدفعة (لو
-- فيه نقد) + `entity_revisions` + `op_log`. مفيش كتابة على مراحل، ومفيش صف نقد
-- من غير قيد مقابل (القسم 1 من الخطة).
--
-- الأقفال: قفل المحل الاستشاري الأول (زي 0031)، وبعده قفل صف المورد
-- (`select ... for update`) قبل أي تغيير في رصيده — فعمليتين على نفس المورد
-- بيستنوا بعض، والرصيد بيتقرا بعد القفل مش قبله.

-- قيد دفتر واحد. الإشارة بتتحدد من الاتجاه: out ⇒ سالب، in ⇒ موجب.
create or replace function public.write_supplier_ledger(
  p_shop uuid, p_user uuid, p_supplier uuid, p_amount int, p_reason text,
  p_ref uuid, p_reversed uuid, p_business_date date, p_at timestamptz,
  p_note text, p_reason_text text
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_id uuid := gen_random_uuid();
begin
  insert into public.supplier_ledger
    (id, shop_id, supplier_id, amount, reason, ref_id, reversed_ref_id,
     business_date, at, note, reason_text, created_by)
  values
    (v_id, p_shop, p_supplier, p_amount, p_reason, p_ref, p_reversed,
     p_business_date, p_at, p_note, p_reason_text, p_user);
  return v_id;
end;
$$;

revoke all on function public.write_supplier_ledger(uuid, uuid, uuid, int, text, uuid, uuid, date, timestamptz, text, text) from public;
revoke all on function public.write_supplier_ledger(uuid, uuid, uuid, int, text, uuid, uuid, date, timestamptz, text, text) from anon, authenticated;

-- صف نقد واحد. كل صف نقد بياخد قيد دفتر مقابل بنفس قيمته.
create or replace function public.write_supplier_payment(
  p_id uuid, p_shop uuid, p_user uuid, p_supplier uuid, p_purchase uuid,
  p_kind text, p_direction text, p_amount int, p_business_date date, p_at timestamptz, p_note text
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  insert into public.supplier_payments
    (id, shop_id, supplier_id, purchase_id, kind, direction, amount,
     business_date, note, created_by)
  values
    (p_id, p_shop, p_supplier, p_purchase, p_kind, p_direction, p_amount,
     p_business_date, p_note, p_user);
  perform public.write_supplier_ledger(
    p_shop, p_user, p_supplier,
    case when p_direction = 'out' then -p_amount else p_amount end,
    case
      when p_kind = 'payment' then 'payment'
      when p_kind = 'supplier_refund' then 'supplier_refund'
      else 'refund'
    end,
    p_id, null, p_business_date, p_at, p_note, null
  );
  return p_id;
end;
$$;

revoke all on function public.write_supplier_payment(uuid, uuid, uuid, uuid, uuid, text, text, int, date, timestamptz, text) from public;
revoke all on function public.write_supplier_payment(uuid, uuid, uuid, uuid, uuid, text, text, int, date, timestamptz, text) from anon, authenticated;

create or replace function public.supplier_snapshot(p_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select jsonb_build_object(
    'name', s.name, 'phone', s.phone, 'note', s.note, 'active', s.active, 'rev', s.rev,
    'balance', (
      select coalesce(sum(l.amount), 0) from public.supplier_ledger l where l.supplier_id = s.id
    )
  )
  from public.suppliers s where s.id = p_id;
$$;

revoke all on function public.supplier_snapshot(uuid) from public;
revoke all on function public.supplier_snapshot(uuid) from anon, authenticated;

create or replace function public.purchase_snapshot(p_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select jsonb_build_object(
    'supplier_id', p.supplier_id, 'business_date', p.business_date, 'heads', p.heads,
    'net_grams', p.net_grams, 'price_per_kg', p.price_per_kg, 'total', p.total,
    'paid', p.paid, 'status', p.status, 'rev', p.rev, 'note', p.note
  )
  from public.purchases p where p.id = p_id;
$$;

revoke all on function public.purchase_snapshot(uuid) from public;
revoke all on function public.purchase_snapshot(uuid) from anon, authenticated;

-- صافي المدفوع على شراء = Σ(out) − Σ(in) لصفوفه المربوطة.
create or replace function public.purchase_paid_net(p_shop uuid, p_purchase uuid)
returns int
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce(sum(
    case when sp.direction = 'out' then sp.amount else -sp.amount end
  ), 0)::int
  from public.supplier_payments sp
  where sp.shop_id = p_shop and sp.purchase_id = p_purchase;
$$;

revoke all on function public.purchase_paid_net(uuid, uuid) from public;
revoke all on function public.purchase_paid_net(uuid, uuid) from anon, authenticated;

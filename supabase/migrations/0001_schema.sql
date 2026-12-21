-- Tally initial schema (plan v4, sections 5.2 / 5.3)
-- Money in piastres (integer), weight in grams (integer), timestamps ISO UTC.

create extension if not exists "pgcrypto";

-- ---------- shops & membership ----------
create table if not exists public.shops (
  id uuid primary key,
  name text not null,
  created_at timestamptz not null default now(),
  created_by uuid
);

create table if not exists public.shop_members (
  id uuid primary key,
  user_id uuid not null references auth.users(id),
  shop_id uuid not null references public.shops(id),
  display_name text not null,
  role text not null check (role in ('owner','cashier')),
  active boolean not null default true,
  pin_reset_at timestamptz,
  removed_at timestamptz,
  created_at timestamptz not null default now(),
  created_by uuid,
  unique (shop_id, user_id)
);

create table if not exists public.devices (
  id uuid primary key,
  shop_id uuid not null references public.shops(id),
  code text not null,
  name text,
  created_at timestamptz not null default now(),
  created_by uuid,
  unique (shop_id, code)
);

create table if not exists public.settings (
  id uuid primary key,
  shop_id uuid not null references public.shops(id),
  key text not null,
  value jsonb,
  created_at timestamptz not null default now(),
  created_by uuid,
  unique (shop_id, key)
);

-- ---------- catalogue ----------
create table if not exists public.products (
  id uuid primary key,
  shop_id uuid not null references public.shops(id),
  name text not null,
  unit text not null check (unit in ('kg','piece','head')),
  price integer not null default 0,
  sort integer not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  created_by uuid
);

create table if not exists public.customers (
  id uuid primary key,
  shop_id uuid not null references public.shops(id),
  name text not null,
  phone text,
  note text,
  credit_limit integer,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  created_by uuid
);

-- ---------- sales ----------
create table if not exists public.sales (
  id uuid primary key,
  shop_id uuid not null references public.shops(id),
  -- نص مش رقم: {deviceCode}-{YYMMDD}-{seq:4} (خطة 6.2)
  receipt_no text not null,
  day_seq integer,
  opened_date date,
  -- بيتثبت وقت الإتمام (خطة 5.1 و6.2) — null طول ما الفاتورة مفتوحة
  business_date date,
  status text not null default 'open' check (status in ('open','final','void')),
  customer_id uuid references public.customers(id),
  owner_device_code text,
  opened_at timestamptz not null default now(),
  finalized_at timestamptz,
  voided_at timestamptz,
  voided_by uuid,
  void_reason text,
  total integer not null default 0 check (total >= 0),
  paid_cash integer not null default 0 check (paid_cash >= 0),
  on_credit integer not null default 0 check (on_credit >= 0),
  over_limit boolean not null default false,
  rev integer not null default 0,
  note text,
  created_at timestamptz not null default now(),
  created_by uuid,
  unique (shop_id, receipt_no)
);

create table if not exists public.sale_lines (
  id uuid primary key,
  shop_id uuid not null references public.shops(id),
  sale_id uuid not null references public.sales(id),
  product_id uuid references public.products(id),
  name_snapshot text not null,
  unit text not null check (unit in ('kg','piece','head')),
  qty integer not null,
  original_price_snapshot integer not null,
  price_snapshot integer not null,
  price_overridden boolean not null default false,
  line_total integer not null,
  removed_at timestamptz,
  removed_by uuid,
  created_at timestamptz not null default now(),
  created_by uuid
);

create table if not exists public.sale_payments (
  id uuid primary key,
  shop_id uuid not null references public.shops(id),
  sale_id uuid not null references public.sales(id),
  amount integer not null,
  kind text not null check (kind in ('sale_cash','edit_refund','edit_extra','void_refund')),
  business_date date not null,
  at timestamptz not null,
  by uuid,
  created_at timestamptz not null default now(),
  created_by uuid
);

create table if not exists public.customer_ledger (
  id uuid primary key,
  shop_id uuid not null references public.shops(id),
  customer_id uuid not null references public.customers(id),
  amount integer not null,
  reason text not null check (reason in ('sale_credit','collection','collection_void','void','adjust','opening_balance')),
  ref_id uuid,
  reversed_ref_id uuid references public.customer_ledger(id),
  business_date date not null,
  at timestamptz not null,
  note text,
  created_at timestamptz not null default now(),
  created_by uuid
);
create unique index if not exists customer_ledger_reversed_ref_uidx
  on public.customer_ledger (reversed_ref_id) where reversed_ref_id is not null;

create table if not exists public.op_log (
  id uuid primary key,
  shop_id uuid not null references public.shops(id),
  at timestamptz not null,
  by uuid,
  kind text not null,
  ref_type text,
  ref_id uuid,
  summary text,
  scope text not null default 'shared' check (scope in ('shared','owner')),
  flags jsonb,
  created_at timestamptz not null default now()
);

-- ---------- suppliers / purchases ----------
create table if not exists public.suppliers (
  id uuid primary key,
  shop_id uuid not null references public.shops(id),
  name text not null,
  phone text,
  note text,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  created_by uuid
);

create table if not exists public.purchases (
  id uuid primary key,
  shop_id uuid not null references public.shops(id),
  supplier_id uuid references public.suppliers(id),
  bought_at timestamptz not null,
  business_date date not null,
  heads integer not null default 0,
  net_grams integer not null default 0,
  price_per_kg integer not null default 0,
  total integer not null default 0,
  paid integer not null default 0 check (paid >= 0),
  status text not null default 'final' check (status in ('final','void')),
  rev integer not null default 0,
  note text,
  created_at timestamptz not null default now(),
  created_by uuid
);

create table if not exists public.supplier_ledger (
  id uuid primary key,
  shop_id uuid not null references public.shops(id),
  supplier_id uuid not null references public.suppliers(id),
  amount integer not null,
  reason text not null check (reason in ('purchase_credit','payment','payment_void','adjust','opening_balance')),
  ref_id uuid,
  reversed_ref_id uuid references public.supplier_ledger(id),
  business_date date not null,
  at timestamptz not null,
  note text,
  created_at timestamptz not null default now(),
  created_by uuid
);
create unique index if not exists supplier_ledger_reversed_ref_uidx
  on public.supplier_ledger (reversed_ref_id) where reversed_ref_id is not null;

-- ---------- expenses / stock / waste ----------
create table if not exists public.expenses (
  id uuid primary key,
  shop_id uuid not null references public.shops(id),
  category text not null,
  amount integer not null,
  business_date date not null,
  at timestamptz not null,
  status text not null default 'final' check (status in ('final','void')),
  rev integer not null default 0,
  note text,
  created_at timestamptz not null default now(),
  created_by uuid
);

create table if not exists public.stock_counts (
  id uuid primary key,
  shop_id uuid not null references public.shops(id),
  target_month text not null check (target_month ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  live_heads integer not null default 0,
  live_grams integer not null default 0,
  live_value integer not null default 0,
  total_value integer not null default 0,
  at timestamptz not null,
  by uuid,
  note text,
  created_at timestamptz not null default now(),
  created_by uuid
);

create table if not exists public.stock_count_lines (
  id uuid primary key,
  shop_id uuid not null references public.shops(id),
  stock_count_id uuid not null references public.stock_counts(id),
  product_id uuid references public.products(id),
  qty integer not null default 0,
  unit_value integer not null default 0,
  line_value integer not null default 0,
  created_at timestamptz not null default now(),
  created_by uuid
);

create table if not exists public.waste_logs (
  id uuid primary key,
  shop_id uuid not null references public.shops(id),
  product_id uuid references public.products(id),
  qty integer not null,
  unit text not null check (unit in ('kg','piece','head')),
  business_date date not null,
  at timestamptz not null,
  by uuid,
  note text,
  created_at timestamptz not null default now(),
  created_by uuid
);

-- ---------- audit / review / ops ----------
create table if not exists public.entity_revisions (
  id uuid primary key,
  shop_id uuid not null references public.shops(id),
  entity_type text not null,
  entity_id uuid not null,
  rev integer not null default 0,
  before_json jsonb,
  after_json jsonb,
  action text,
  by uuid,
  at timestamptz not null,
  reason text,
  created_at timestamptz not null default now()
);

create table if not exists public.cashier_permissions (
  id uuid primary key,
  shop_id uuid not null references public.shops(id),
  action text not null,
  allowed boolean not null default false,
  updated_at timestamptz not null default now(),
  updated_by uuid,
  created_at timestamptz not null default now(),
  unique (shop_id, action)
);

create table if not exists public.applied_ops (
  id uuid primary key,
  status text not null check (status in ('applied','review','rejected')),
  at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create table if not exists public.review_queue (
  id uuid primary key,
  shop_id uuid not null references public.shops(id),
  op_id uuid not null unique,
  kind text not null,
  payload jsonb,
  before_snapshot jsonb,
  base_rev integer,
  by uuid,
  performed_at timestamptz,
  received_at timestamptz not null default now(),
  reason text,
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  decided_by uuid,
  decision_note text,
  created_at timestamptz not null default now()
);

create table if not exists public.client_errors (
  id uuid primary key,
  device_code text,
  shop_id uuid references public.shops(id),
  user_id uuid,
  area text,
  message text check (char_length(message) <= 500),
  stack text check (char_length(stack) <= 2000),
  at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create table if not exists public.backup_runs (
  id uuid primary key,
  ran_at timestamptz not null default now(),
  status text not null,
  release_tag text,
  created_at timestamptz not null default now()
);

create table if not exists public.keepalive (
  id uuid primary key,
  updated_at timestamptz not null default now()
);

-- ---------- indexes (plan 5.3) ----------
create index if not exists sales_business_date_idx on public.sales (business_date);
create index if not exists sales_status_idx on public.sales (status);
create index if not exists sale_lines_sale_id_idx on public.sale_lines (sale_id);
create index if not exists sale_payments_business_date_idx on public.sale_payments (business_date);
create index if not exists customer_ledger_customer_id_idx on public.customer_ledger (customer_id);
create index if not exists op_log_at_idx on public.op_log (at);
create index if not exists purchases_business_date_idx on public.purchases (business_date);
create index if not exists expenses_business_date_idx on public.expenses (business_date);

-- ---------- keepalive (plan 7.6): one row, one RPC ----------
insert into public.keepalive (id, updated_at)
values ('00000000-0000-0000-0000-000000000001', now())
on conflict (id) do nothing;

create or replace function public.keepalive_ping()
returns timestamptz
language sql
security definer
set search_path = public, pg_temp
as $$
  update public.keepalive
     set updated_at = now()
   where id = '00000000-0000-0000-0000-000000000001'
  returning updated_at;
$$;

revoke all on function public.keepalive_ping() from public;
grant execute on function public.keepalive_ping() to anon, authenticated;

-- ---------- سياسات: عضوية نشطة (خطة 7.3) ----------
-- دالة مساعدة عشان السياسات تقدر تتحقق من shop_members من غير recursion على RLS.
create or replace function public.is_active_member(target_shop uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
    from public.shop_members m
    where m.user_id = auth.uid()
      and m.shop_id = target_shop
      and m.active
  );
$$;

revoke all on function public.is_active_member(uuid) from public;
grant execute on function public.is_active_member(uuid) to authenticated;

-- ---------- RLS: on everywhere, default deny (plan 7.3) ----------
do $$
declare t text;
begin
  for t in
    select tablename from pg_tables where schemaname = 'public'
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
  end loop;
end $$;

-- no DELETE, no direct INSERT/UPDATE on operational tables.
revoke all on all tables in schema public from anon, authenticated;

-- the single exception the plan allows: signed-in users may report client errors.
grant insert on public.client_errors to authenticated;
create policy client_errors_insert_own on public.client_errors
  for insert to authenticated
  with check (
    user_id = auth.uid()
    and shop_id is not null
    and public.is_active_member(shop_id)
  );

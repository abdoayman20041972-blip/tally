-- المرحلة ٣ (بند ٥): قناة فك الحجز وقرارات المراجعة.
--
-- (١) `review_queue` بقى فيه `sale_id` (بطاقات المراجعة بتتجمّع على الفاتورة)
--     و`rev_after` (الـrev اللي العملية بتتبعت بيه بعد القرار — بند ٥: إعادة
--     تأسيس base_rev من رد القرار، مش من rev محلي متوقع).
-- (٢) `review_decisions`: جدول متزامن لكل الأجهزة، صف واحد لكل قرار، بيحمل
--     `rev_after` اللي الجهاز بيعيد إرسال العملية بيه. الكتابة من `decide_review`
--     بس (سيرفر)، والقراءة لكل عضو نشط في المحل.
--
-- استريم PowerSync في `powersync/sync-streams.yaml` بنفس شرط سياسة القراءة.

alter table public.review_queue add column if not exists sale_id uuid;
alter table public.review_queue add column if not exists rev_after integer;

create index if not exists review_queue_sale_idx on public.review_queue (sale_id);
create index if not exists review_queue_shop_status_idx on public.review_queue (shop_id, status);

create table if not exists public.review_decisions (
  id uuid primary key,
  shop_id uuid not null references public.shops(id),
  op_id uuid not null unique,
  decision text not null check (decision in ('approved','rejected')),
  rev_after integer,
  decided_at timestamptz not null default now(),
  decided_by uuid
);

alter table public.review_decisions enable row level security;
alter table public.review_decisions force row level security;

-- زي 0030: الصلاحية الأولى، وبعدها السياسة. مفيش كتابة لأي دور عميل خالص —
-- القرار بيتكتب من `decide_review` (security definer) بس.
revoke all on public.review_decisions from public, anon, authenticated;
grant select on public.review_decisions to authenticated;

drop policy if exists review_decisions_select on public.review_decisions;
create policy review_decisions_select on public.review_decisions
  for select to authenticated
  using (public.is_active_member(shop_id));

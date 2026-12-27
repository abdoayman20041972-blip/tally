-- المرحلة 5 (بند 1 — ترحيل M1، الجزء الثالث): نقد الموردين وقواعد الدفتر.
--
-- نموذج الفلوس (القسم 1 من الخطة): **الدفتر هو مصدر الدين، والدفعات هي مصدر
-- النقد، وكل صف نقد ليه قيد دفتر واحد مقابل.** يعني:
--   - `supplier_ledger` = الرصيد (موجب = علينا للمورد، سالب = لينا عنده).
--   - `supplier_payments` = النقد اللي اتحرك (out = دفعنا، in = رجع لنا).
--   - قاعدة الإشارة الواحدة: out ⇒ قيد سالب، in ⇒ قيد موجب. مفيش استثناء.
--
-- عشان كده `payment_void` القديم في `supplier_ledger.reason` بقى من عيلة
-- واحدة مع `refund`، والقيم الجديدة `purchase_adjust` و`purchase_void`
-- و`adjust` بتغطي تعديل الشراء وإلغاؤه وتعديل الدين بسبب.

create table if not exists public.supplier_payments (
  id uuid primary key,
  shop_id uuid not null references public.shops(id),
  supplier_id uuid not null references public.suppliers(id),
  -- دفعة مربوطة بشراء (nullable): الدفعة غير المربوطة مسموحة، والربط بيتم
  -- على الجهاز أو بقرار المستخدم بعد 24 ساعة (pending_parent في بند 2).
  purchase_id uuid references public.purchases(id),
  kind text not null check (kind in ('payment', 'refund', 'purchase_refund', 'supplier_refund')),
  direction text not null check (direction in ('out', 'in')),
  amount integer not null check (amount > 0),
  business_date date not null,
  note text,
  -- عدّاد التعديل: تعديل الدفعة بيعمل refund + دفعة جديدة، و`base_rev` بيقارن هنا.
  rev integer not null default 0,
  created_by uuid,
  created_at timestamptz not null default now(),
  -- مفيش `ref_id`: المعرّف هو `id`، والمفتاح ده هو اللي بيمنع التكرار،
  -- فدفعتين على نفس الشراء مسموحين.
  unique (shop_id, id)
);

create index if not exists supplier_payments_supplier_idx
  on public.supplier_payments (shop_id, supplier_id);

create index if not exists supplier_payments_purchase_idx
  on public.supplier_payments (shop_id, purchase_id)
  where purchase_id is not null;

create index if not exists supplier_payments_date_idx
  on public.supplier_payments (shop_id, business_date);

-- توسيع أسباب الدفتر: purchase_adjust وpurchase_void وadjust وrefund.
alter table public.supplier_ledger
  drop constraint if exists supplier_ledger_reason_check;

alter table public.supplier_ledger
  add constraint supplier_ledger_reason_check check (
    reason in (
      'purchase_credit', 'purchase_adjust', 'purchase_void',
      'payment', 'refund', 'supplier_refund', 'payment_void',
      'adjust', 'opening_balance'
    )
  );

-- العمود في جملة لوحده: حارس schema-parity بيقرا `alter table ... add column`.
alter table public.supplier_ledger add column if not exists reason_text text;

-- قيد افتتاحي واحد لكل مورد: الرصيد الافتتاحي بيتكتب مرة واحدة، وأي تعديل
-- بعد كده `adjust` بسببه (بند 1).
create unique index if not exists supplier_ledger_opening_uidx
  on public.supplier_ledger (shop_id, supplier_id)
  where reason = 'opening_balance';

create index if not exists supplier_ledger_supplier_idx
  on public.supplier_ledger (shop_id, supplier_id);

-- حارس الإلغاء المزدوج للشراء كان منطقي في الكود بس (جولة الفحص الخارجي، منخفض-1):
-- قيد `purchase_void` واحد لكل شراء، والفهرس الجزئي ده بيخليه قاعدة في القاعدة
-- نفسها، مش اتفاق بين دالتين.
create unique index if not exists supplier_ledger_purchase_void_uidx
  on public.supplier_ledger (shop_id, ref_id)
  where reason = 'purchase_void';

-- الاتجاه والإشارة ما يتناقضوش (نفس البند): الدفعة خارجة دايمًا، وأي صف رجوع
-- (`refund` / `purchase_refund` / `supplier_refund`) داخل دايمًا. القاعدة كانت
-- في الكود بس، فأي كتابة مستقبلية كانت تقدر تخالفها.
alter table public.supplier_payments
  drop constraint if exists supplier_payments_kind_direction_check;
alter table public.supplier_payments
  add constraint supplier_payments_kind_direction_check check (
    (kind = 'payment' and direction = 'out')
    or (kind <> 'payment' and direction = 'in')
  );

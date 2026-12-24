-- المرحلة ٣ (بند ٢ و٣): الأعمدة اللي عقد البيع محتاجها في 0001، والفهارس اللي
-- بيعتمد عليها التحقق (تحصيل مزدوج، إلغاء تحصيل) والقراءة/المزامنة.
--
-- 0001 فيه `sale_lines.price_overridden` بالفعل، فاللي ناقص هو أعمدة تعدية
-- انحراف السعر (price_drift_minor + الموافقة) وأعمدة الاستلام على `sales`.
-- كل الإضافات `if not exists` عشان الملف ينفع على قاعدة فيها الأعمدة.
--
-- الفهرس الفريد على `customer_ledger (shop_id, ref_id)` للقيود من نوع collection
-- هو اللي بيقفل التحصيل المزدوج (بند ١٠): collection_id اللي الجهاز ولّده هو
-- ref_id، فتحصيلين بنفس المعرّف = انتهاك فريد = collection_duplicate. الفهرس
-- الثاني على reversed_ref_id بيمنع إلغاء نفس التحصيل مرتين.

alter table public.sales add column if not exists taken_over_by uuid;
alter table public.sales add column if not exists taken_over_at timestamptz;

alter table public.sale_lines add column if not exists price_drift_minor boolean not null default false;
alter table public.sale_lines add column if not exists price_drift_approved_by uuid;
alter table public.sale_lines add column if not exists price_drift_approved_at timestamptz;

create unique index if not exists customer_ledger_collection_ref_uniq
  on public.customer_ledger (shop_id, ref_id)
  where reason = 'collection';

create unique index if not exists customer_ledger_reversed_ref_uniq
  on public.customer_ledger (shop_id, reversed_ref_id)
  where reversed_ref_id is not null;

-- فهارس القراءة والمزامنة (بند ٣: نفس فهارس 5.3 المحلية).
create index if not exists sales_shop_business_date_idx on public.sales (shop_id, business_date);
create index if not exists sales_shop_status_idx on public.sales (shop_id, status);
create index if not exists sale_lines_sale_idx on public.sale_lines (sale_id);
create index if not exists sale_payments_business_date_idx on public.sale_payments (shop_id, business_date);
create index if not exists sale_payments_sale_idx on public.sale_payments (sale_id);

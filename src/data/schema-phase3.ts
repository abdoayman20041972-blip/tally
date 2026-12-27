/**
 * جداول المرحلة 3 (الفاتورة وأسطرها ودفعاتها وقرارات المراجعة) — مقسومة من
 * `schema.ts` عشان الملف يفضل تحت حد الـ300 سطر.
 */
import { column, Table } from '@powersync/web';

/**
 * الفواتير (المرحلة 3، بند 3) — قراءة للعضوية النشطة (0053)، والكتابة من
 * `apply_operation` بس. `rev` هو عدّاد السيرفر، والجهاز بيبعته `base_rev`
 * وبيزوّده محليًا بنفس القاعدة (كل عملية ناجحة +1).
 */
export const sales = new Table({
  shop_id: column.text,
  receipt_no: column.text,
  day_seq: column.integer,
  opened_date: column.text,
  business_date: column.text,
  status: column.text,
  customer_id: column.text,
  owner_device_code: column.text,
  opened_at: column.text,
  finalized_at: column.text,
  voided_at: column.text,
  voided_by: column.text,
  void_reason: column.text,
  total: column.integer,
  paid_cash: column.integer,
  on_credit: column.integer,
  over_limit: column.integer,
  rev: column.integer,
  note: column.text,
  /** الاستلام (0045): الجهاز الجديد ومين استلم وامتى. */
  taken_over_by: column.text,
  taken_over_at: column.text,
  created_at: column.text,
  created_by: column.text,
});

/** أسطر الفاتورة (0053) — اللقطات من السيرفر، والسعر المتفق عليه وقت الإضافة. */
export const saleLines = new Table({
  shop_id: column.text,
  sale_id: column.text,
  product_id: column.text,
  name_snapshot: column.text,
  unit: column.text,
  qty: column.integer,
  original_price_snapshot: column.integer,
  price_snapshot: column.integer,
  price_overridden: column.integer,
  price_drift_minor: column.integer,
  price_drift_approved_by: column.text,
  price_drift_approved_at: column.text,
  line_total: column.integer,
  removed_at: column.text,
  removed_by: column.text,
  created_at: column.text,
  created_by: column.text,
});

/** دفعات الفواتير (0053): صف نقدي لكل فاتورة مدفوعة. */
export const salePayments = new Table({
  shop_id: column.text,
  sale_id: column.text,
  amount: column.integer,
  kind: column.text,
  business_date: column.text,
  at: column.text,
  by: column.text,
  created_at: column.text,
  created_by: column.text,
});

/**
 * قرارات المراجعة (0046): قناة فك الحجز. صف واحد لكل قرار، و`rev_after` هو
 * الـrev اللي العمليات اللي بعدها بتتبعت بيه.
 */
export const reviewDecisions = new Table({
  shop_id: column.text,
  op_id: column.text,
  decision: column.text,
  rev_after: column.integer,
  decided_at: column.text,
  decided_by: column.text,
});

/** طابور العمليات (المرحلة 2) — محلي بس: عملية واحدة = صف واحد. */

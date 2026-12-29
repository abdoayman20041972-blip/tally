/**
 * جداول المرحلة 5 (المشتريات والموردين والمصروفات والهالك) — مقسومة من
 * `schema.ts` عشان الملف يفضل تحت حد الـ300 سطر.
 */
import { column, Table } from '@powersync/web';

export const suppliers = new Table({
  shop_id: column.text,
  name: column.text,
  phone: column.text,
  note: column.text,
  active: column.integer,
  rev: column.integer,
  created_at: column.text,
  created_by: column.text,
});
/** المشتريات (المرحلة 5): الرأس بس — رؤوس/وزن صافي/سعر الكيلو/الإجمالي. */
export const purchases = new Table({
  shop_id: column.text,
  supplier_id: column.text,
  bought_at: column.text,
  business_date: column.text,
  heads: column.integer,
  net_grams: column.integer,
  price_per_kg: column.integer,
  total: column.integer,
  paid: column.integer,
  status: column.text,
  rev: column.integer,
  note: column.text,
  voided_at: column.text,
  voided_by: column.text,
  void_reason: column.text,
  created_at: column.text,
  created_by: column.text,
});
export const supplierPayments = new Table({
  shop_id: column.text,
  supplier_id: column.text,
  purchase_id: column.text,
  kind: column.text,
  direction: column.text,
  amount: column.integer,
  business_date: column.text,
  note: column.text,
  rev: column.integer,
  created_by: column.text,
  created_at: column.text,
});
export const supplierLedger = new Table({
  shop_id: column.text,
  supplier_id: column.text,
  amount: column.integer,
  reason: column.text,
  ref_id: column.text,
  reversed_ref_id: column.text,
  business_date: column.text,
  at: column.text,
  note: column.text,
  reason_text: column.text,
  created_at: column.text,
  created_by: column.text,
});
export const expenses = new Table({
  shop_id: column.text,
  category: column.text,
  category_id: column.text,
  category_name_snapshot: column.text,
  amount: column.integer,
  /**
   * مبلغ الرد عند الإلغاء (0070). كان ناقص من مخطط الجهاز، فكل استعلام تقرير
   * بيلمسه (`readCashFlow`، `readExpenseRows`، `readRetroAdjustments`) كان
   * بيرمي `no such column: refund_amount` — والتقرير اليومي والشهري ما كانوش
   * بيتحسبوا خالص على الموقع.
   */
  refund_amount: column.integer,
  business_date: column.text,
  at: column.text,
  status: column.text,
  rev: column.integer,
  note: column.text,
  voided_at: column.text,
  voided_by: column.text,
  void_reason: column.text,
  created_at: column.text,
  created_by: column.text,
});
export const expenseCategories = new Table({
  shop_id: column.text,
  name: column.text,
  active: column.integer,
  rev: column.integer,
  created_at: column.text,
  created_by: column.text,
});
export const wasteLogs = new Table({
  shop_id: column.text,
  product_id: column.text,
  qty: column.integer,
  unit: column.text,
  business_date: column.text,
  at: column.text,
  by: column.text,
  note: column.text,
  kind: column.text,
  correction_of: column.text,
  rev: column.integer,
  created_at: column.text,
  created_by: column.text,
});

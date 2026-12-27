/**
 * أنواع الصفوف اللي استعلامات التقارير بترجعها (المرحلة 6، بند 0) — في الدومين
 * عشان الدومين يجمعها من غير ما يعتمد على طبقة البيانات.
 */

/** صف مبلغ بتاريخه التجاري. */
export interface AmountRow {
  businessDate: string;
  amount: number;
}

/** صف مصروف: المبلغ ومبلغ الرد اللي رجع منه (قرار 10). */
export interface ExpenseRow {
  businessDate: string;
  amount: number;
  refundAmount: number;
}

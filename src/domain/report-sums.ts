/**
 * مجاميع التقارير في الدومين (المرحلة 6، بند 0): قاعدة البند إن الاستعلامات
 * بترجع **صفوف**، والمجاميع هنا — فالحساب قابل للاختبار من غير قاعدة، ومفيش
 * `SUM` مخبّي في SQL بيفلت من فحص.
 */
import type { AmountRow, ExpenseRow } from './report-types';

export type { AmountRow, ExpenseRow };

/** Σ المبالغ. */
export function sumAmounts(rows: AmountRow[]): number {
  return rows.reduce((total, row) => total + row.amount, 0);
}

/**
 * Σ المصروفات = المبلغ ناقص الرد لكل صف. الاستحقاق في شهر المصروف نفسه
 * (قرار 10)، والرد بيقلّل الشهر الأصلي — فالجزء غير المردود ما بيختفيش،
 * والكاش بيتحرك في يوم الإلغاء من `cash_flow`.
 */
export function expensesNet(rows: ExpenseRow[]): number {
  return rows.reduce((total, row) => total + row.amount - row.refundAmount, 0);
}

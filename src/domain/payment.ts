/**
 * تقسيم الدفع (المرحلة 3، بند 8): نقدي/آجل/جزئي، والفكة للعرض بس.
 *
 * القاعدة (بند 2): `paid_cash + on_credit = total` بالحرف، و`paid_cash = 0`
 * مسموح لو `on_credit = total` وفيه عميل. الدفع الزيادة مرفوض — الفكة بتتحسب
 * للعرض ومش بتتبعت في الحمولة.
 */

export interface Split {
  paid: number;
  onCredit: number;
}

/** قسمة الإجمالي على المدفوع: `null` لو المدفوع سالب أو أكبر من الإجمالي. */
export function paymentSplit(total: number, paidCash: number): Split | null {
  if (!Number.isFinite(total) || !Number.isFinite(paidCash)) return null;
  if (total < 0 || paidCash < 0 || paidCash > total) return null;
  return { paid: paidCash, onCredit: total - paidCash };
}

/** الباقي للعميل (فكة) — عرض بس، مش جزء من الفاتورة. */
export function change(tendered: number, total: number): number {
  if (!Number.isFinite(tendered) || !Number.isFinite(total)) return 0;
  return Math.max(0, Math.trunc(tendered) - Math.trunc(total));
}

/** فئات الفكة السريعة (بند 8): 50/100/200/500. */
export const CASH_SHORTCUTS = [5000, 10000, 20000, 50000] as const;

/**
 * أقرب فئة أكبر من الإجمالي — لو الإجمالي أكبر من كل الفئات، مفيش اختصار.
 */
export function nextCashShortcut(total: number): number | null {
  for (const value of CASH_SHORTCUTS) {
    if (value >= total) return value;
  }
  return null;
}

/**
 * حد الدين (بند 2، بصيغة الملزمة حرفيًا): التنبيه لما (الرصيد الصافي قبل
 * الفاتورة + الآجل) يعدّي الحد. `null` = بلا حد، فمفيش تنبيه. الرصيد السالب
 * (له) بيقلل الأساس زي ما هو — مفيش `max(0, …)`.
 */
export function overLimit(balance: number, onCredit: number, limit: number | null): boolean {
  if (limit === null) return false;
  return balance + onCredit > limit;
}

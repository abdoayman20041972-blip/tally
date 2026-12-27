/**
 * مساعدة شاشة الجرد: تحويل المدخلات النصية لأرقام صحيحة، والتحذيرات قبل الحفظ
 * (بند 3 وقرار 9) — مقسومة عن الشاشة عشان قاعدة الـ300 سطر.
 */
import { t } from '../../i18n/ar';
import { daysAfter, monthEnd } from '../../domain/stock';

/** رقم صحيح من نص فارغ = 0؛ الكسور/النص الغلط بترجع NaN وبتترفض قبل الطابور. */
export function wholeNumber(value: string): number {
  const parsed = Number(value.trim() === '' ? '0' : value);
  return Number.isFinite(parsed) ? parsed : Number.NaN;
}

/**
 * تحذيرات قبل الحفظ: قيمة صفر مع كمية، أو قيمة أكبر من 3× متوسط قيمة سطر
 * الشهر السابق، أو تاريخ عد بعد آخر الشهر بأكتر من 3 أيام (اتجاه واحد).
 */
export function countWarnings(input: {
  month: string;
  countedAt: string;
  lines: { qty: number; value: number }[];
  previousAverage: number | null;
}): string[] {
  const out: string[] = [];
  for (const line of input.lines) {
    if (line.value === 0 && line.qty > 0) out.push(t('countWarnZeroValue'));
    if (input.previousAverage !== null && line.value > input.previousAverage * 3) {
      out.push(t('countWarnAverage', { value: input.previousAverage }));
    }
  }
  if (daysAfter(monthEnd(input.month), input.countedAt) > 3) out.push(t('countWarnFarDate'));
  return [...new Set(out)];
}

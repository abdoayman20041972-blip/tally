/**
 * نص «نسخ أرقام الشهر» (بند 5). النص المنسوخ لازم يقول الشهر والسنة، والسطور
 * الستة، وحالة الاكتمال ووقت الحساب، وكلمة «أرقام مؤقتة» لو التقرير غير مكتمل.
 */
import { formatMoney } from './money';
import type { MonthlyReport } from './report';

const MONTHS = [
  'يناير',
  'فبراير',
  'مارس',
  'أبريل',
  'مايو',
  'يونيو',
  'يوليو',
  'أغسطس',
  'سبتمبر',
  'أكتوبر',
  'نوفمبر',
  'ديسمبر',
];

/** `2026-01` ← «يناير 2026». */
export function monthLabel(month: string): string {
  const [year, value] = month.split('-');
  const index = Number(value) - 1;
  const name = MONTHS[index] ?? month;
  return `${name} ${year}`;
}

/** القيمة المعروضة: «لا يُحسب» بدل صفر كاذب. */
export function amountOrDash(value: number | null): string {
  return value === null ? 'لا يُحسب' : formatMoney(value);
}

/** النص المنسوخ من التقرير الشهري. */
export function monthCopyText(report: MonthlyReport): string {
  const lines = [
    `تقرير ${monthLabel(report.month)}`,
    `المبيعات: ${formatMoney(report.sales)}`,
    `المشتريات: ${formatMoney(report.purchases)}`,
    `المصروفات: ${formatMoney(report.expenses)}`,
    `الافتتاحي: ${amountOrDash(report.opening.value)}`,
    `الختامي: ${amountOrDash(report.closing)}`,
    `المكسب: ${amountOrDash(report.profit)}`,
    report.incomplete ? 'الأرقام مؤقتة' : 'الأرقام مكتملة',
    `محسوب في: ${report.computedAt}`,
  ];
  return lines.join('\n');
}

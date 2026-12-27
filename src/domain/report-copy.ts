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
    `محسوب في: ${cairoDateTime(report.computedAt)}`,
  ];
  return lines.join('\n');
}

/** وحدة الصنف بالعربي — الشاشة ما بتعرضش `kg`/`piece`/`head` خام (متوسطة-8). */
export function unitLabel(unit: string): string {
  const labels: Record<string, string> = { kg: 'كجم', piece: 'قطعة', head: 'رأس' };
  return labels[unit] ?? unit;
}

/** اسم الجدول بالعربي في أمثلة التواريخ الشاذة. */
export function tableLabel(table: string): string {
  const labels: Record<string, string> = {
    sales: 'مبيعات',
    sale_payments: 'دفعات بيع',
    purchases: 'مشتريات',
    expenses: 'مصروفات',
    customer_ledger: 'دفتر عملاء',
    supplier_ledger: 'دفتر موردين',
    waste_logs: 'هالك',
  };
  return labels[table] ?? table;
}

/** وقت بتوقيت القاهرة بصيغة مقروءة `YYYY-MM-DD HH:mm` بدل ISO خام. */
export function cairoDateTime(iso: string | null): string {
  if (!iso) return '';
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return iso;
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Cairo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(at);
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? '';
  return `${get('year')}-${get('month')}-${get('day')} ${get('hour')}:${get('minute')}`;
}

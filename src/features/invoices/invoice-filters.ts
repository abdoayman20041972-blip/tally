/** فلاتر قايمة الفواتير (المرحلة 3، بند 9) — ثابت مشترك بره ملف المكوّن
 * (قاعدة `react-refresh/only-export-components`: ملف المكوّن بيصدّر مكوّنات بس). */
import { t } from '../../i18n/ar';

export type InvoiceFilter = 'all' | 'open' | 'final' | 'void';

export const INVOICE_FILTERS: [InvoiceFilter, Parameters<typeof t>[0]][] = [
  ['all', 'invoicesAll'],
  ['open', 'invoicesOpen'],
  ['final', 'invoicesFinal'],
  ['void', 'invoicesVoid'],
];

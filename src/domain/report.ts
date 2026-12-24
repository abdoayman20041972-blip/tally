/**
 * ملخص اليوم للكاشير (المرحلة 3، بند 11) — الصيغ ملزمة من الخطة:
 *
 *   المبيعات   = Σ total للفواتير status='final' وbusiness_date = اليوم
 *   عدد الفواتير = عدّها
 *   النقدي     = Σ sale_payments.amount الموجبة في اليوم
 *   الآجل       = Σ on_credit لنفس الفواتير
 *   المرتجع النقدي = Σ sale_payments.amount السالبة
 *   التحصيلات  = −Σ(collection) − Σ(collection_void)  [القيود سالبة فالناتج موجب]
 *
 * المفتوحة والملغاة مش في أي رقم، وبتظهر كسطر منفصل بره الإجماليات.
 * والتاريخ التجاري بتوقيت القاهرة — فاتورة 23:59 اتقفلت 00:01 بتتحسب في اليوم
 * الجديد برقمها القديم.
 */

export interface DaySale {
  id: string;
  status: 'open' | 'final' | 'void';
  businessDate: string | null;
  total: number;
  onCredit: number;
}

export interface DayPayment {
  amount: number;
  businessDate: string;
}

export interface DayLedgerEntry {
  amount: number;
  reason: string;
  businessDate: string;
}

export interface DaySummary {
  salesTotal: number;
  salesCount: number;
  cashTotal: number;
  creditTotal: number;
  cashReturns: number;
  collections: number;
  openCount: number;
  voidCount: number;
}

/** التاريخ التجاري (`YYYY-MM-DD`) بتوقيت القاهرة لحظة معيّنة. */
export function businessDate(instant: Date, timeZone = 'Africa/Cairo'): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(instant);
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? '';
  return `${get('year')}-${get('month')}-${get('day')}`;
}

/** نفس اليوم التجاري؟ */
export function isSameBusinessDay(a: Date, b: Date, timeZone = 'Africa/Cairo'): boolean {
  return businessDate(a, timeZone) === businessDate(b, timeZone);
}

/** انحراف التاريخ بالأيام (قرار 2: |business_date − تاريخ performed_at| ≤ 1). */
export function businessDateSkew(business: string, performed: Date): number {
  const day = Date.UTC(
    Number(business.slice(0, 4)),
    Number(business.slice(5, 7)) - 1,
    Number(business.slice(8, 10)),
  );
  const actual = businessDate(performed);
  const actualDay = Date.UTC(
    Number(actual.slice(0, 4)),
    Number(actual.slice(5, 7)) - 1,
    Number(actual.slice(8, 10)),
  );
  return Math.round(Math.abs(day - actualDay) / 86400000);
}

export function daySummary(input: {
  date: string;
  sales: DaySale[];
  payments: DayPayment[];
  ledger: DayLedgerEntry[];
}): DaySummary {
  const finals = input.sales.filter(
    (sale) => sale.status === 'final' && sale.businessDate === input.date,
  );
  const payments = input.payments.filter((row) => row.businessDate === input.date);
  const ledger = input.ledger.filter((row) => row.businessDate === input.date);

  return {
    salesTotal: finals.reduce((sum, sale) => sum + sale.total, 0),
    salesCount: finals.length,
    cashTotal: payments.filter((row) => row.amount > 0).reduce((sum, row) => sum + row.amount, 0),
    creditTotal: finals.reduce((sum, sale) => sum + sale.onCredit, 0),
    cashReturns: payments.filter((row) => row.amount < 0).reduce((sum, row) => sum + row.amount, 0),
    collections:
      -ledger
        .filter((row) => row.reason === 'collection')
        .reduce((sum, row) => sum + row.amount, 0) -
      ledger
        .filter((row) => row.reason === 'collection_void')
        .reduce((sum, row) => sum + row.amount, 0),
    openCount: input.sales.filter((sale) => sale.status === 'open').length,
    voidCount: input.sales.filter((sale) => sale.status === 'void').length,
  };
}

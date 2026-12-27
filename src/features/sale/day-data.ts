/**
 * بيانات ملخص اليوم (بند 11): المحمّل الافتراضي من القاعدة المحلية.
 *
 * الملف منفصل عن الشاشة عشان قاعدة fast-refresh (ملف المكوّن يصدّر مكوّنات بس)،
 * وعشان المعرض البصري يحقن محمّل بديل.
 */
import { currentShopId } from '../../data/repos/op-log';
import { listLedgerForDay } from '../../data/repos/customer-ledger';
import { listPaymentsForDay, listSalesForDay } from '../../data/repos/sales';
import { pendingOpCountOrMissing } from '../../data/repos/op-queries';
import { businessDate, daySummary, type DaySummary } from '../../domain/day-report';

export interface DayData {
  date: string;
  summary: DaySummary;
  pending: number;
}

/** المحمّل الافتراضي: القاعدة المحلية. المعرض بيحقن محمّل بديل. */
export async function loadDayData(): Promise<DayData | null> {
  const shopId = await currentShopId();
  if (!shopId) return null;
  const today = businessDate(new Date());
  const [sales, payments, ledger] = await Promise.all([
    listSalesForDay(shopId, today),
    listPaymentsForDay(shopId, today),
    listLedgerForDay(shopId, today),
  ]);
  const summary = daySummary({
    date: today,
    sales: sales.map((sale) => ({
      id: sale.id,
      status: sale.status,
      businessDate: sale.business_date,
      total: sale.total,
      onCredit: sale.on_credit,
    })),
    payments: payments.map((row) => ({
      amount: row.amount,
      businessDate: row.business_date,
    })),
    ledger: ledger.map((row) => ({
      amount: row.amount,
      reason: row.reason,
      businessDate: row.business_date,
    })),
  });
  return { date: today, summary, pending: await pendingOpCountOrMissing() };
}

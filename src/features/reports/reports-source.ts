/**
 * مصدر بيانات شاشات التقارير (المرحلة 6، بنود 3–6).
 *
 * الشاشات بتتعامل مع الواجهة دي بدل ما تنادي القاعدة، فبتتختبر وتتعرض ببيانات
 * وهمية. القراءة كلها من `data/repos/report-*` و`statement`، والكتابة من بوابة
 * العمليات — والحساب كله في الدومين.
 */
import { currentShopId } from '../../data/repos/op-log';
import { readSyncStatus } from '../../data/repos/sync-status';
import { listProducts, type ProductRow } from '../../data/repos/products';
import { listCustomers } from '../../data/repos/customers';
import {
  readTopProducts,
  readCashFlow,
  readDebts,
  readRetroAdjustments,
  readWaste,
} from '../../data/repos/report-data';
import {
  readCreditRows,
  readExpenseRows,
  readPurchaseRows,
  readSalesRows,
} from '../../data/repos/report-totals';
import { readAcks, readCounts, readQueueState } from '../../data/repos/stock-read';
import { readBadDates, readBadDateSamples } from '../../data/repos/report-dates';
import {
  listPendingStockCounts,
  recordStockCount,
  setOpeningZeroAck,
  type PendingStockCount,
  type StockCountInput,
} from '../../data/repos/stock-count';
import { readOpeningBalance, readStatementEntries } from '../../data/repos/statement';
import { completeness, dailySummary, monthlyReport, staleSyncFor } from '../../domain/report';
import type { DailySummary, MonthlyReport } from '../../domain/report';
import { expensesNet, sumAmounts } from '../../domain/report-sums';
import type { AckRow, CountRow } from '../../domain/stock';
import { monthEnd, monthStart, previousMonth } from '../../domain/stock';
import { customerStatement, type Statement } from '../../domain/statement';

export interface ReportsSource {
  daily(date: string): Promise<DailySummary | null>;
  monthly(month: string): Promise<MonthlyReport | null>;
  counts(): Promise<CountRow[]>;
  acks(): Promise<AckRow[]>;
  pendingCounts(): Promise<PendingStockCount[]>;
  products(): Promise<ProductRow[]>;
  customers(): Promise<{ id: string; name: string }[]>;
  statement(customerId: string, from: string, to: string): Promise<Statement | null>;
  recordCount(input: StockCountInput): Promise<string>;
  ack(month: string, supersedesId?: string | null): Promise<string>;
}

/** «النهاردة» بتوقيت القاهرة — التاريخ التجاري مش تاريخ UTC. */
export function todayInCairo(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Cairo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
  return parts;
}

export function currentMonthInCairo(now: Date = new Date()): string {
  return todayInCairo(now).slice(0, 7);
}

async function queueState(shopId: string) {
  const state = await readQueueState(shopId);
  const sync = readSyncStatus();
  return { ...state, lastSyncAt: sync.lastSyncedAt };
}

export const reportsSource: ReportsSource = {
  async daily(date) {
    const shopId = await currentShopId();
    if (!shopId) return null;
    const today = todayInCairo();
    const [cash, sales, credit, purchases, expenses, badDates, queue] = await Promise.all([
      readCashFlow(shopId, date, date, today),
      readSalesRows(shopId, date, date, today),
      readCreditRows(shopId, date, date, today),
      readPurchaseRows(shopId, date, date, today),
      readExpenseRows(shopId, date, date, today),
      readBadDates(shopId, date, date, today),
      queueState(shopId),
    ]);
    return dailySummary({
      date,
      sales: sumAmounts(sales),
      credit: sumAmounts(credit),
      purchases: sumAmounts(purchases),
      expenses: expensesNet(expenses),
      cash,
      completeness: completeness({
        ...queue,
        badDates,
        countsInReview: 0,
        pendingCounts: 0,
        // «مفتوح» لليوم الجاري بس: يوم ماضي في نفس الشهر خلص ومش بيتغير.
        monthOpen: date === today,
        // «مزامنة قديمة» معناها آخر مزامنة قبل نهاية اليوم المطلوب؛ النهاردة
        // نهايتها لسه ما جاتش، فالسبب هو month_open مش stale_sync (مانع 3).
        staleSync: date < today && staleSyncFor(queue.lastSyncAt, date),
      }),
    });
  },

  async monthly(month) {
    const shopId = await currentShopId();
    if (!shopId) return null;
    const today = todayInCairo();
    const from = monthStart(month);
    const to = monthEnd(month);
    const [
      cash,
      sales,
      purchases,
      expenses,
      counts,
      acks,
      retro,
      waste,
      debts,
      badDates,
      badSamples,
      topProducts,
      queue,
      pending,
    ] = await Promise.all([
      readCashFlow(shopId, from, to, today),
      readSalesRows(shopId, from, to, today),
      readPurchaseRows(shopId, from, to, today),
      readExpenseRows(shopId, from, to, today),
      readCounts(shopId),
      readAcks(shopId),
      readRetroAdjustments(shopId, from, to),
      readWaste(shopId, from, to, today),
      readDebts(shopId, today),
      readBadDates(shopId, from, to, today),
      readBadDateSamples(shopId, from, to, today),
      readTopProducts(shopId, from, to),
      queueState(shopId),
      listPendingStockCounts(),
    ]);
    // جرد الشهر أو جرد الشهر اللي قبله (اللي منه الافتتاحي) بيوقف الرقم: سبب
    // «معلّق» أو «في المراجعة» لازم يظهر حتى لو الجرد بتاع الشهر السابق.
    const relatedMonths = new Set([month, previousMonth(month)]);
    const countsInReview = counts.filter(
      (count) => relatedMonths.has(count.targetMonth) && count.status === 'pending_review',
    ).length;
    return monthlyReport({
      month,
      sales: sumAmounts(sales),
      purchases: sumAmounts(purchases),
      expenses: expensesNet(expenses),
      counts,
      acks,
      cash,
      retro,
      waste,
      topProducts,
      badDates: { count: badDates, samples: badSamples },
      debts,
      computedAt: new Date().toISOString(),
      completeness: completeness({
        ...queue,
        badDates,
        countsInReview,
        pendingCounts: pending.filter((count) => relatedMonths.has(count.targetMonth)).length,
        monthOpen: month === currentMonthInCairo(),
        staleSync: staleSyncFor(queue.lastSyncAt, to),
      }),
    });
  },

  async counts() {
    const shopId = await currentShopId();
    return shopId ? readCounts(shopId) : [];
  },

  async acks() {
    const shopId = await currentShopId();
    return shopId ? readAcks(shopId) : [];
  },

  pendingCounts: listPendingStockCounts,

  async products() {
    const shopId = await currentShopId();
    return shopId ? listProducts(shopId) : [];
  },

  async customers() {
    const shopId = await currentShopId();
    if (!shopId) return [];
    const rows = await listCustomers(shopId);
    return rows.map((row) => ({ id: row.id, name: row.name }));
  },

  async statement(customerId, from, to) {
    const shopId = await currentShopId();
    if (!shopId) return null;
    const [opening, entries] = await Promise.all([
      readOpeningBalance(shopId, customerId, from),
      readStatementEntries(shopId, customerId, from, to),
    ]);
    return customerStatement(opening, entries);
  },

  recordCount: recordStockCount,
  ack: (month, supersedesId) => setOpeningZeroAck(month, supersedesId ?? null),
};

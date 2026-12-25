/**
 * مصدر بيانات شاشات التقارير (المرحلة 6، بنود 3–6).
 *
 * الشاشات بتتعامل مع الواجهة دي بدل ما تنادي القاعدة، فبتتختبر وتتعرض ببيانات
 * وهمية. القراءة كلها من `data/repos/report-data` و`statement`، والكتابة من
 * بوابة العمليات — والحساب كله في الدومين.
 */
import { currentShopId } from '../../data/repos/op-log';
import { readSyncStatus } from '../../data/repos/sync-status';
import { listProducts, type ProductRow } from '../../data/repos/products';
import { listCustomers } from '../../data/repos/customers';
import {
  readTopProducts,
  readCashFlow,
  readCreditTotal,
  readDebts,
  readExpensesTotal,
  readPurchasesTotal,
  readRetroAdjustments,
  readSalesTotal,
  readWaste,
} from '../../data/repos/report-data';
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
import { completeness, dailySummary, monthlyReport } from '../../domain/report';
import type { DailySummary, MonthlyReport } from '../../domain/report';
import type { AckRow, CountRow } from '../../domain/stock';
import { monthEnd, monthStart } from '../../domain/stock';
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

async function queueState() {
  const state = await readQueueState();
  const sync = readSyncStatus();
  return { ...state, lastSyncAt: sync.lastSyncedAt };
}

export const reportsSource: ReportsSource = {
  async daily(date) {
    const shopId = await currentShopId();
    if (!shopId) return null;
    const [cash, sales, credit, purchases, expenses, badDates, queue] = await Promise.all([
      readCashFlow(shopId, date, date),
      readSalesTotal(shopId, date, date),
      readCreditTotal(shopId, date, date),
      readPurchasesTotal(shopId, date, date),
      readExpensesTotal(shopId, date, date),
      readBadDates(shopId, date, date, todayInCairo()),
      queueState(),
    ]);
    return dailySummary({
      date,
      sales,
      credit,
      purchases,
      expenses,
      cash,
      completeness: completeness({
        ...queue,
        badDates,
        countsInReview: 0,
        pendingCounts: 0,
        monthOpen: date.slice(0, 7) === currentMonthInCairo(),
      }),
    });
  },

  async monthly(month) {
    const shopId = await currentShopId();
    if (!shopId) return null;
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
      readCashFlow(shopId, from, to),
      readSalesTotal(shopId, from, to),
      readPurchasesTotal(shopId, from, to),
      readExpensesTotal(shopId, from, to),
      readCounts(shopId),
      readAcks(shopId),
      readRetroAdjustments(shopId, from, to),
      readWaste(shopId, from, to),
      readDebts(shopId, todayInCairo()),
      readBadDates(shopId, from, to, todayInCairo()),
      readBadDateSamples(shopId, from, to, todayInCairo()),
      readTopProducts(shopId, from, to),
      queueState(),
      listPendingStockCounts(),
    ]);
    const countsInReview = counts.filter(
      (count) => count.targetMonth === month && count.status === 'pending_review',
    ).length;
    return monthlyReport({
      month,
      sales,
      purchases,
      expenses,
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
        pendingCounts: pending.filter((count) => count.targetMonth === month).length,
        monthOpen: month === currentMonthInCairo(),
        staleSync: queue.lastSyncAt !== null && queue.lastSyncAt.slice(0, 10) < to,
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

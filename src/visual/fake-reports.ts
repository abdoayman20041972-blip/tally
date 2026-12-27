/**
 * مصدر تقارير وهمي للمعرض البصري (خطة المرحلة 7، بند 7).
 *
 * الشاشات الحقيقية (`MonthlyReportScreen`، `StockCountScreen`، `StatementSheet`)
 * بتاخد `ReportsSource`، فالمعرض بياخد نفس المكوّنات بمصدر ثابت من غير سيرفر
 * ولا قاعدة ولا جلسة. الأرقام عرض، مش حسابات — الحساب كله في الدومين ومختبَر
 * في مكانه.
 */
import type { ReportsSource } from '../features/reports/reports-source';
import type { MonthlyReport } from '../domain/report';
import type { Statement } from '../domain/statement';
import type { CountRow } from '../domain/stock';

const demoMonthly: MonthlyReport = {
  month: '2026-11',
  sales: 4820500,
  purchases: 2410000,
  expenses: 315000,
  opening: {
    value: 1250000,
    source: 'count',
    gapDays: 0,
    partial: false,
    sourceMonth: '2026-10',
    assumedZero: false,
    linesCount: 4,
    activeProducts: 6,
  },
  closing: 1412500,
  profit: 1107500,
  assumedZeroOpening: false,
  incomplete: false,
  reasons: [],
  completeness: {
    incomplete: false,
    reasons: [],
    pendingOps: 0,
    reviewOps: 0,
    rejectedOps: 0,
    lastSyncAt: '2026-12-27T18:40:00Z',
    badDates: 0,
  },
  partialCount: null,
  movement: { in: 4820500, out: 3865000, net: 955500 },
  retro: { count: 1, amount: -45000 },
  waste: { qty: 12500, value: 112500 },
  topProducts: [
    { name: 'فراخ بيضاء', qty: 412500, unit: 'kg', value: 3712500 },
    { name: 'فراخ بلدي', qty: 88000, unit: 'kg', value: 968000 },
    { name: 'بطاطس', qty: 140, unit: 'piece', value: 119000 },
  ],
  badDates: { count: 0, samples: [] },
  debts: { customers: 386000, suppliers: 214000, asOf: '2026-11-30T21:00:00Z' },
  computedAt: '2026-12-01T09:00:00Z',
};

const demoStatement: Statement = {
  openingBalance: 45000,
  closingBalance: 86500,
  lines: [
    {
      id: 'l1',
      businessDate: '2026-12-02',
      at: '2026-12-02T10:15:00Z',
      kind: 'sale_credit',
      amount: 125000,
      refId: 's-1042',
      voided: false,
      reversed: false,
      balance: 170000,
    },
    {
      id: 'l2',
      businessDate: '2026-12-05',
      at: '2026-12-05T17:02:00Z',
      kind: 'collection',
      amount: -83500,
      refId: null,
      voided: false,
      reversed: false,
      balance: 86500,
    },
  ],
};

export const demoReportsSource: ReportsSource = {
  daily: async () => null,
  monthly: async () => demoMonthly,
  counts: async (): Promise<CountRow[]> => [
    {
      id: 'c1',
      targetMonth: '2026-11',
      countedAt: '2026-11-30',
      createdAt: '2026-11-30T20:00:00Z',
      totalValue: 1412500,
      status: 'accepted',
      linesCount: 4,
      activeProducts: 6,
      partial: false,
      supersedesId: null,
    },
    {
      id: 'c2',
      targetMonth: '2026-10',
      countedAt: '2026-10-31',
      createdAt: '2026-10-31T20:00:00Z',
      totalValue: 1250000,
      status: 'accepted',
      linesCount: 3,
      activeProducts: 6,
      partial: true,
      supersedesId: null,
    },
  ],
  acks: async () => [{ id: 'a1', month: '2026-09', supersededBy: null }],
  pendingCounts: async () => [
    { opId: 'op-c1', targetMonth: '2026-12', total: 1420000, status: 'queued' },
  ],
  products: async () => [
    { id: 'p1', name: 'فراخ بيضاء', unit: 'kg', price: 9000, sort: 1, active: true },
    { id: 'p2', name: 'فراخ بلدي', unit: 'kg', price: 11000, sort: 2, active: true },
  ],
  customers: async () => [{ id: 'c1', name: 'أحمد محمود' }],
  statement: async () => demoStatement,
  recordCount: async () => 'op-demo',
  ack: async () => 'op-demo-ack',
};

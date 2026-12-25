import { describe, expect, it } from 'vitest';
import { cashMovement, completeness, monthlyReport } from '../../src/domain/report';
import type { CashRow } from '../../src/domain/report';
import type { CountRow } from '../../src/domain/stock';
import { customerStatement, type StatementEntry } from '../../src/domain/statement';

/**
 * حالات القبول (القسم 6) والثوابت الأربعة (القسم 2) على نفس مجموعة القسم 5.
 * الأرقام من الخطة بالحرف: مبيعات 100,000 · مكسب 20,000 · صافي −6,000.
 */

const clean = completeness({
  pendingOps: 0,
  reviewOps: 0,
  rejectedOps: 0,
  lastSyncAt: '2026-02-01T08:00:00.000Z',
  badDates: 0,
  countsInReview: 0,
  pendingCounts: 0,
  monthOpen: false,
});

function count(over: Partial<CountRow> & { id: string; targetMonth: string }): CountRow {
  return {
    countedAt: `${over.targetMonth}-28T18:00:00.000Z`,
    createdAt: `${over.targetMonth}-28T18:00:00.000Z`,
    totalValue: 0,
    status: 'accepted',
    linesCount: 40,
    partial: false,
    ...over,
  };
}

const JANUARY_CASH: CashRow[] = [
  { businessDate: '2026-01-05', kind: 'sale_payment', direction: 'in', amount: 60000 },
  { businessDate: '2026-01-25', kind: 'collection', direction: 'in', amount: 3000 },
  { businessDate: '2026-01-07', kind: 'supplier_payment', direction: 'out', amount: 50000 },
  { businessDate: '2026-01-07', kind: 'expense', direction: 'out', amount: 15000 },
  { businessDate: '2026-01-28', kind: 'supplier_payment', direction: 'out', amount: 4000 },
];

const COUNTS: CountRow[] = [
  count({ id: 'dec', targetMonth: '2025-12', totalValue: 5000, countedAt: '2025-12-31T18:00:00Z' }),
  count({
    id: 'jan-late',
    targetMonth: '2026-01',
    totalValue: 10000,
    countedAt: '2026-01-31T18:00:00Z',
  }),
  count({
    id: 'jan-early',
    targetMonth: '2026-01',
    totalValue: 9000,
    countedAt: '2026-01-15T18:00:00Z',
  }),
];

function january(counts: CountRow[]) {
  return monthlyReport({
    month: '2026-01',
    sales: 100000,
    purchases: 70000,
    expenses: 15000,
    counts,
    acks: [],
    cash: JANUARY_CASH,
    retro: { count: 1, amount: -2000 },
    waste: { qty: 3, value: 300 },
    topProducts: [],
    badDates: { count: 0, samples: [] },
    debts: { customers: 37000, suppliers: 16000, asOf: '2026-02-01' },
    completeness: clean,
    computedAt: '2026-02-01T09:00:00.000Z',
  });
}

describe('حالات القبول (القسم 6)', () => {
  it('شهر من غير جرد → «لا يُحسب» بسبب الختامي', () => {
    const report = january(COUNTS.filter((row) => row.targetMonth !== '2026-01'));
    expect(report.closing).toBeNull();
    expect(report.profit).toBeNull();
    expect(report.reasons).toContain('closing_missing');
  });

  it('فجوة: مارس من غير جرد فبراير → لا يُحسب بسبب gap_before', () => {
    const report = monthlyReport({
      month: '2026-03',
      sales: 0,
      purchases: 0,
      expenses: 0,
      counts: [
        count({ id: 'jan', targetMonth: '2026-01', totalValue: 10000 }),
        count({ id: 'mar', targetMonth: '2026-03', totalValue: 12000 }),
      ],
      acks: [],
      cash: [],
      retro: { count: 0, amount: 0 },
      waste: { qty: 0, value: 0 },
      topProducts: [],
      badDates: { count: 0, samples: [] },
      debts: { customers: 0, suppliers: 0, asOf: '2026-04-01' },
      completeness: clean,
      computedAt: '2026-04-01T09:00:00.000Z',
    });
    expect(report.opening.value).toBe(10000);
    expect(report.opening.gapDays).toBe(29);
    expect(report.profit).toBeNull();
    expect(report.reasons).toContain('gap_before');
  });

  it('إقرار → مكسب محسوب موسوم assumed_zero_opening', () => {
    const report = monthlyReport({
      month: '2026-01',
      sales: 100000,
      purchases: 70000,
      expenses: 15000,
      counts: COUNTS.filter((row) => row.targetMonth !== '2025-12'),
      acks: [{ id: 'ack', month: '2026-01', supersededBy: null }],
      cash: JANUARY_CASH,
      retro: { count: 1, amount: -2000 },
      waste: { qty: 3, value: 300 },
      topProducts: [],
      badDates: { count: 0, samples: [] },
      topProducts: [],
      badDates: { count: 0, samples: [] },
      debts: { customers: 37000, suppliers: 16000, asOf: '2026-02-01' },
      completeness: clean,
      computedAt: '2026-02-01T09:00:00.000Z',
    });
    expect(report.opening.value).toBe(0);
    expect(report.assumedZeroOpening).toBe(true);
    expect(report.profit).toBe(25000);
  });

  it('جرد ناقص بيتحسب وموسوم', () => {
    const report = january([
      ...COUNTS.filter((row) => row.id !== 'jan-late'),
      count({
        id: 'jan-partial',
        targetMonth: '2026-01',
        totalValue: 10000,
        linesCount: 12,
        partial: true,
      }),
    ]);
    expect(report.profit).toBe(20000);
    expect(report.partialCount).toEqual({ linesCount: 12 });
    expect(report.reasons).toContain('count_partial');
  });

  it('جرد لسه في الطابور → لا يُحسب بسب count_pending', () => {
    const pending = completeness({
      pendingOps: 0,
      reviewOps: 0,
      rejectedOps: 0,
      lastSyncAt: '2026-02-01T08:00:00.000Z',
      badDates: 0,
      countsInReview: 0,
      pendingCounts: 1,
      monthOpen: false,
    });
    const report = monthlyReport({
      month: '2026-01',
      sales: 100000,
      purchases: 70000,
      expenses: 15000,
      counts: COUNTS.filter((row) => row.targetMonth !== '2026-01'),
      acks: [],
      cash: JANUARY_CASH,
      retro: { count: 1, amount: -2000 },
      waste: { qty: 3, value: 300 },
      topProducts: [],
      badDates: { count: 0, samples: [] },
      topProducts: [],
      badDates: { count: 0, samples: [] },
      debts: { customers: 37000, suppliers: 16000, asOf: '2026-02-01' },
      completeness: pending,
      computedAt: '2026-02-01T09:00:00.000Z',
    });
    expect(report.profit).toBeNull();
    expect(report.reasons).toContain('count_pending');
    expect(report.incomplete).toBe(true);
  });
});

describe('الثوابت الأربعة', () => {
  it('1) مجموع حركة الأيام = حركة الشهر', () => {
    const days = ['2026-01-05', '2026-01-07', '2026-01-25', '2026-01-28'];
    const perDay = days.map((date) =>
      cashMovement(JANUARY_CASH.filter((row) => row.businessDate === date)),
    );
    const total = perDay.reduce((acc, day) => ({ in: acc.in + day.in, out: acc.out + day.out }), {
      in: 0,
      out: 0,
    });
    expect(total).toEqual({ in: 63000, out: 69000 });
    expect(total.in - total.out).toBe(cashMovement(JANUARY_CASH).net);
  });

  it('2) افتتاحي شهر = ختامي اللي قبله لما الشهرين ورا بعض', () => {
    const report = january(COUNTS);
    expect(report.opening.value).toBe(5000);
    expect(report.opening.sourceMonth).toBe('2025-12');
    expect(report.opening.gapDays).toBe(0);
  });

  it('3) كشف الحساب = مجموع القيود حتى نهاية الفترة', () => {
    const entries: StatementEntry[] = [
      {
        id: 'a',
        businessDate: '2026-01-10',
        at: '2026-01-10T10:00:00Z',
        kind: 'sale_credit',
        amount: 1000,
        refId: null,
        voided: false,
        reversed: false,
      },
      {
        id: 'b',
        businessDate: '2026-01-11',
        at: '2026-01-11T10:00:00Z',
        kind: 'collection',
        amount: -400,
        refId: null,
        voided: false,
        reversed: false,
      },
    ];
    const statement = customerStatement(0, entries);
    expect(statement.closingBalance).toBe(600);
    expect(statement.closingBalance).toBe(entries.reduce((sum, e) => sum + e.amount, 0));
  });

  it('4) Σ سطور التقرير = الإجمالي بالقروش', () => {
    const report = january(COUNTS);
    const lines = [
      report.sales,
      -report.purchases,
      -report.expenses,
      report.closing ?? 0,
      -(report.opening.value ?? 0),
    ];
    expect(lines.reduce((sum, value) => sum + value, 0)).toBe(report.profit);
  });
});

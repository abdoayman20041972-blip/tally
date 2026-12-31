import { describe, expect, it } from 'vitest';
import { completeness, dailySummary, monthlyReport } from '../../src/domain/report';
import type { CashRow } from '../../src/domain/report';
import type { AckRow, CountRow } from '../../src/domain/stock';
import { customerStatement, type StatementEntry } from '../../src/domain/statement';

/**
 * مجموعة البيانات الثابتة (القسم 5 من الخطة) وأرقامها المتوقعة بالحرف.
 *
 * الصفوف الـ13 بتتبني هنا بنفس تاريخها التجاري، وحركة الكاش بتتولد من نفس
 * خريطة `cash_flow` في 0070، والمتوقع هو اللي مكتوب في الخطة:
 * مبيعات يناير 100,000 · مكسب يناير 20,000 · صافي الحركة −6,000 ·
 * كشف العميل 37,000 · ديون 37,000 · مستحق موردين 16,000.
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
    activeProducts: 40,
    ...over,
  };
}

/** الصف 1 و2 و3 و8 و9: حركة كاش يناير زي ما الـview بيولّدها. */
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

function january(counts: CountRow[], acks: AckRow[] = []) {
  return monthlyReport({
    month: '2026-01',
    sales: 100000,
    purchases: 70000,
    expenses: 15000,
    counts,
    acks,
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

describe('مجموعة القبول (القسم 5) — الأرقام بالحرف', () => {
  it('مبيعات يناير 100,000 ومكسبها 20,000', () => {
    const report = january(COUNTS);
    expect(report.sales).toBe(100000);
    expect(report.opening.value).toBe(5000);
    expect(report.closing).toBe(10000);
    expect(report.profit).toBe(20000);
    expect(report.assumedZeroOpening).toBe(false);
    expect(report.partialCount).toBeNull();
  });

  it('الجرد الأحدث بس هو المعتمد (صف 13 ما بيدخلش)', () => {
    const report = january(COUNTS);
    expect(report.closing).toBe(10000);
  });

  it('صافي حركة يناير −6,000 والهالك سطر معلومات', () => {
    const report = january(COUNTS);
    expect(report.movement).toEqual({ in: 63000, out: 69000, net: -6000 });
    expect(report.waste).toEqual({ qty: 3, value: 300 });
    // الهالك مش طرف في معادلة المكسب.
    expect(report.profit).toBe(20000);
  });

  it('تعديلات واردة = −2,000 ومش داخلين في مكسب يناير', () => {
    const report = january(COUNTS);
    expect(report.retro).toEqual({ count: 1, amount: -2000 });
  });

  it('ملخصات الأيام الأربعة', () => {
    const day5 = dailySummary({
      date: '2026-01-05',
      sales: 60000,
      credit: 0,
      purchases: 0,
      expenses: 0,
      cash: JANUARY_CASH.filter((row) => row.businessDate === '2026-01-05'),
      completeness: clean,
    });
    expect(day5.cash).toBe(60000);
    expect(day5.movement).toEqual({ in: 60000, out: 0, net: 60000 });

    const day7 = dailySummary({
      date: '2026-01-07',
      sales: 0,
      credit: 0,
      purchases: 70000,
      expenses: 15000,
      cash: JANUARY_CASH.filter((row) => row.businessDate === '2026-01-07'),
      completeness: clean,
    });
    expect(day7.movement).toEqual({ in: 0, out: 65000, net: -65000 });
    expect(day7.purchases).toBe(70000);
    expect(day7.expenses).toBe(15000);

    const day25 = dailySummary({
      date: '2026-01-25',
      sales: 0,
      credit: 0,
      purchases: 0,
      expenses: 0,
      cash: JANUARY_CASH.filter((row) => row.businessDate === '2026-01-25'),
      completeness: clean,
    });
    expect(day25.collections).toBe(3000);
    expect(day25.cash).toBe(0);
    expect(day25.movement.net).toBe(3000);

    const day28 = dailySummary({
      date: '2026-01-28',
      sales: 0,
      credit: 0,
      purchases: 0,
      expenses: 0,
      cash: JANUARY_CASH.filter((row) => row.businessDate === '2026-01-28'),
      completeness: clean,
    });
    expect(day28.movement.net).toBe(-4000);
  });

  it('كشف العميل بينتهي على 37,000', () => {
    const entries: StatementEntry[] = [
      {
        id: 'dec-sale',
        businessDate: '2025-12-31',
        at: '2025-12-31T21:59:00Z',
        kind: 'sale_credit',
        amount: 2000,
        refId: null,
        voided: false,
        reversed: false,
      },
      {
        id: 'void',
        businessDate: '2026-01-05',
        at: '2026-01-05T10:00:00Z',
        kind: 'sale_credit_void',
        amount: -2000,
        refId: null,
        voided: true,
        reversed: true,
      },
      {
        id: 'jan-sale',
        businessDate: '2026-01-20',
        at: '2026-01-20T10:00:00Z',
        kind: 'sale_credit',
        amount: 40000,
        refId: null,
        voided: false,
        reversed: false,
      },
      {
        id: 'collection',
        businessDate: '2026-01-25',
        at: '2026-01-25T10:00:00Z',
        kind: 'collection',
        amount: -3000,
        refId: null,
        voided: false,
        reversed: false,
      },
    ];
    // الرصيد المرحّل قبل يناير = قيد ديسمبر الآجل.
    const statement = customerStatement(
      2000,
      entries.filter((e) => e.businessDate >= '2026-01-01'),
    );
    expect(statement.openingBalance).toBe(2000);
    expect(statement.closingBalance).toBe(37000);
    // القيد الملغي والعكسي ظاهرين.
    expect(statement.lines.some((line) => line.voided)).toBe(true);
    expect(statement.lines.some((line) => line.reversed)).toBe(true);
  });
});

import { describe, expect, it } from 'vitest';
import {
  closingForMonth,
  countDigest,
  isPartialCount,
  monthEnd,
  monthStart,
  openingForMonth,
  pickCountForMonth,
  previousMonth,
  stockValue,
  type AckRow,
  type CountRow,
} from '../../src/domain/stock';

function count(over: Partial<CountRow> & { id: string; targetMonth: string }): CountRow {
  return {
    countedAt: '2026-01-31T18:00:00.000Z',
    createdAt: '2026-01-31T18:00:00.000Z',
    totalValue: 10000,
    status: 'accepted',
    linesCount: 40,
    partial: false,
    activeProducts: 40,
    ...over,
  };
}

describe('دومين الجرد (بند 1)', () => {
  it('أسماء الشهور وحدودها', () => {
    expect(previousMonth('2026-01')).toBe('2025-12');
    expect(previousMonth('2026-03')).toBe('2026-02');
    expect(monthStart('2026-02')).toBe('2026-02-01');
    expect(monthEnd('2026-02')).toBe('2026-02-28');
    expect(monthEnd('2024-02')).toBe('2024-02-29');
  });

  it('الاختيار بالترتيب الحاسم: counted_at ثم created_at ثم id', () => {
    const rows = [
      count({
        id: 'a',
        targetMonth: '2026-01',
        countedAt: '2026-01-15T10:00:00Z',
        totalValue: 9000,
      }),
      count({
        id: 'b',
        targetMonth: '2026-01',
        countedAt: '2026-01-31T10:00:00Z',
        totalValue: 10000,
      }),
      count({
        id: 'c',
        targetMonth: '2026-01',
        countedAt: '2026-01-31T10:00:00Z',
        totalValue: 12000,
      }),
    ];
    expect(pickCountForMonth(rows, '2026-01')?.id).toBe('c');
    expect(closingForMonth(rows, '2026-01')).toBe(12000);
  });

  it('المرفوض وفي المراجعة ما بيتحسبوش', () => {
    const rows = [
      count({ id: 'r', targetMonth: '2026-01', status: 'rejected' }),
      count({ id: 'p', targetMonth: '2026-01', status: 'pending_review' }),
    ];
    expect(pickCountForMonth(rows, '2026-01')).toBeNull();
  });

  it('الافتتاحي = ختامي الشهر اللي قبله لو له جرد', () => {
    const rows = [count({ id: 'd', targetMonth: '2025-12', totalValue: 5000 })];
    const opening = openingForMonth('2026-01', rows, []);
    expect(opening).toMatchObject({
      value: 5000,
      source: 'count',
      sourceMonth: '2025-12',
      gapDays: 0,
      assumedZero: false,
      partial: false,
    });
  });

  it('غياب الافتتاحي = missing مش صفر', () => {
    expect(openingForMonth('2026-01', [], []).value).toBeNull();
    expect(openingForMonth('2026-01', [], []).source).toBe('missing');
  });

  it('الإقرار بيدي صفر موسوم', () => {
    const acks: AckRow[] = [{ id: 'k', month: '2026-01', supersededBy: null }];
    const opening = openingForMonth('2026-01', [], acks);
    expect(opening.value).toBe(0);
    expect(opening.assumedZero).toBe(true);
  });

  it('الإقرار المستبدل مش ساري', () => {
    const acks: AckRow[] = [{ id: 'k', month: '2026-01', supersededBy: 'k2' }];
    expect(openingForMonth('2026-01', [], acks).value).toBeNull();
  });

  it('الفجوة: افتتاحي من جرد أقدم + عدد أيام الفجوة', () => {
    const rows = [count({ id: 'd', targetMonth: '2025-11', totalValue: 5000 })];
    const opening = openingForMonth('2026-01', rows, []);
    expect(opening.value).toBe(5000);
    expect(opening.sourceMonth).toBe('2025-11');
    // من أول يوم في ديسمبر لآخر يوم فيه = 31 يوم مش مغطيين بجرد (مش 32).
    expect(opening.gapDays).toBe(31);
  });

  it('البصمة حتمية وبتتغير بالشهر والسطور', () => {
    const base = {
      targetMonth: '2026-01',
      countedAt: '2026-01-31T18:00:00.000Z',
      liveHeads: 12,
      liveGrams: 24000,
      liveValue: 30000,
      lines: [
        { productId: 'b', qty: 3, value: 500 },
        { productId: 'a', qty: 1, value: 700 },
      ],
    };
    const digest = countDigest(base);
    expect(digest).toMatch(/^[0-9a-f]{64}$/);
    // ترتيب السطور مش بيأثر: البصمة مرتبة بالـproduct_id.
    expect(countDigest({ ...base, lines: [...base.lines].reverse() })).toBe(digest);
    expect(countDigest({ ...base, targetMonth: '2026-02' })).not.toBe(digest);
    expect(countDigest({ ...base, liveHeads: 13 })).not.toBe(digest);
    expect(countDigest({ ...base, lines: [{ productId: 'a', qty: 1, value: 700 }] })).not.toBe(
      digest,
    );
  });

  it('الجرد الناقص والقيمة', () => {
    expect(isPartialCount(12, 40)).toBe(true);
    expect(isPartialCount(40, 40)).toBe(false);
    expect(stockValue(30000, [{ value: 700 }, { value: 500 }])).toBe(31200);
  });

  it('السلسلة بتعدّي حلقة وسطى مرفوضة أو في المراجعة', () => {
    const rows = [
      count({ id: 'a', targetMonth: '2026-01', countedAt: '2026-01-31T18:00:00Z' }),
      count({ id: 'b', targetMonth: '2026-01', status: 'rejected', supersedesId: 'a' }),
      count({
        id: 'c',
        targetMonth: '2026-01',
        countedAt: '2026-01-20T18:00:00Z',
        supersedesId: 'b',
      }),
    ];
    expect(pickCountForMonth(rows, '2026-01')?.id).toBe('c');
  });

  it('استبدال مرفوض ما بيشيلش المعتمد', () => {
    const rows = [
      count({ id: 'a', targetMonth: '2026-01' }),
      count({ id: 'b', targetMonth: '2026-01', status: 'rejected', supersedesId: 'a' }),
    ];
    expect(pickCountForMonth(rows, '2026-01')?.id).toBe('a');
  });

  it('أيام الفجوة بتتحسب من غير اليوم الزيادة', () => {
    const rows = [count({ id: 'nov', targetMonth: '2025-11', totalValue: 5000 })];
    expect(openingForMonth('2026-01', rows, []).gapDays).toBe(31);
    expect(openingForMonth('2026-03', rows, []).gapDays).toBe(90);
  });

  it('البصمة بتوحّد حالة حروف معرّف الصنف', () => {
    const upper = countDigest({
      targetMonth: '2026-01',
      countedAt: '2026-01-31T18:00:00.000Z',
      liveHeads: 1,
      liveGrams: 2,
      liveValue: 3,
      lines: [{ productId: 'AAAAAAAA-0000-4000-8000-000000000001', qty: 1, value: 5 }],
    });
    const lower = countDigest({
      targetMonth: '2026-01',
      countedAt: '2026-01-31T18:00:00.000Z',
      liveHeads: 1,
      liveGrams: 2,
      liveValue: 3,
      lines: [{ productId: 'aaaaaaaa-0000-4000-8000-000000000001', qty: 1, value: 5 }],
    });
    expect(upper).toBe(lower);
  });
});

import { describe, expect, it } from 'vitest';
import { compareReview, kindKey, type ReviewItem } from '../../src/domain/review-ops';

/**
 * بطاقة المراجعة (بند 9): المقارنة قبل/بعد لازم تقرا القيمة الحقيقية اللي
 * رجعت من السيرفر (`before_snapshot`)، و«بلا حد» تفضل مختلفة عن صفر.
 */

function item(overrides: Partial<ReviewItem>): ReviewItem {
  return {
    opId: 'op-1',
    kind: 'set_prices',
    reason: 'price_conflict',
    byName: 'محمود',
    performedAt: '2026-12-24T08:12:00.000Z',
    note: null,
    payload: {},
    before: null,
    ...overrides,
  };
}

describe('مقارنة قبل/بعد', () => {
  it('دفعة أسعار: صف لكل صنف بالاسم والقيمة الحقيقية مش قيمة الجهاز', () => {
    const rows = compareReview(
      item({
        payload: {
          items: [
            { product_id: 'p1', price: 13000, base_price: 12000 },
            { product_id: 'p2', price: 16000, base_price: 15000 },
          ],
        },
        before: {
          items: [
            { product_id: 'p1', name: 'لحمة', unit: 'kg', price: 12500 },
            { product_id: 'p2', name: 'فراخ', unit: 'kg', price: 15000 },
          ],
        },
      }),
    );

    expect(rows).toHaveLength(2);
    expect(rows[0]?.label).toBe('لحمة');
    // القيمة الحقيقية 12500، مش base_price 12000 اللي الجهاز شافه.
    expect(rows[0]?.before).toEqual({ kind: 'money', piastres: 12500 });
    expect(rows[0]?.after).toEqual({ kind: 'money', piastres: 13000 });
    expect(rows[1]?.before).toEqual({ kind: 'money', piastres: 15000 });
  });

  it('صنف مش في القيمة الحقيقية: بيرجع لسعر الأساس ومعرّف الصنف', () => {
    const rows = compareReview(
      item({
        payload: { items: [{ product_id: 'p9', price: 9000, base_price: 8000 }] },
        before: { items: [] },
      }),
    );
    expect(rows[0]?.label).toBe('p9');
    expect(rows[0]?.before).toEqual({ kind: 'money', piastres: 8000 });
    expect(rows[0]?.after).toEqual({ kind: 'money', piastres: 9000 });
  });

  it('حد الدين: null «بلا حد» مش صفر، والصفر يفضل صفر', () => {
    const rows = compareReview(
      item({
        kind: 'set_credit_limit',
        payload: { customer_id: 'c1', credit_limit: 0, base_credit_limit: null },
        before: { customer_id: 'c1', name: 'أم خالد', credit_limit: null },
      }),
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]?.label).toBe('أم خالد');
    expect(rows[0]?.before).toEqual({ kind: 'no-limit' });
    expect(rows[0]?.after).toEqual({ kind: 'money', piastres: 0 });
  });

  it('أنواع تانية: مفاتيح الحمولة زي ما هي، ومفاتيح العملية ما تظهرش', () => {
    const rows = compareReview(
      item({
        kind: 'update_product',
        payload: { op_id: 'op-1', kind: 'update_product', performed_at: 'x', name: 'لحمة' },
        before: { id: 'p1', name: 'لحمة بقري' },
      }),
    );
    expect(rows).toHaveLength(1);
    // المفتاح بيتبعت كـ`labelKey` والشاشة بتترجمه؛ المفتاح الخام ما يوصلش للعرض.
    expect(rows[0]).toEqual({
      labelKey: 'reviewFieldName',
      before: { kind: 'text', text: 'لحمة بقري' },
      after: { kind: 'text', text: 'لحمة' },
    });
  });

  it('حقول الفلوس بتتعرض كفلوس مش نص بالقروش', () => {
    const rows = compareReview(
      item({
        kind: 'record_opening_balance',
        payload: { customer_id: 'c1', amount: 50000, note: null },
        before: { id: 'c1', name: 'أم خالد' },
      }),
    );
    const amount = rows.find((row) => row.labelKey === 'reviewFieldAmount');
    expect(amount?.after).toEqual({ kind: 'money', piastres: 50000 });
  });

  it('نوع مش معروف في القاموس بياخد الاسم العام', () => {
    expect(kindKey('set_prices')).toBe('reviewKindSetPrices');
    expect(kindKey('weird_kind')).toBe('reviewKindOther');
  });
});

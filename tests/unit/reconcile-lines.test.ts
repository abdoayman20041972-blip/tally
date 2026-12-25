/**
 * مصالحة `lines_diverged`: السيرفر بيرجّع لقطة أسطره مع الرفض، والجهاز لازم
 * يستبدل بيها أسطره المحلية.
 *
 * من غير ده الرفض بيرجّع الفاتورة بس والجهاز يفضل شايف أسطره القديمة — سيرفر
 * بيبعت حقيقة والجهاز بيرميها (مراجعة ميوز جولة 6).
 */
import { describe, expect, it } from 'vitest';
import { reconcileOp } from '../../src/data/ops/reconcile';
import type { PendingOp } from '../../src/data/repos/pending-ops';
import { fakeTx } from './fake-queue-db';

function op(over: Partial<PendingOp> & Pick<PendingOp, 'kind'>): PendingOp {
  return {
    opId: 'op-1',
    performedAt: '2026-12-25T00:00:00.000Z',
    payload: {},
    before: {},
    targets: [],
    status: 'queued',
    attempts: 0,
    lastError: null,
    blockedBy: null,
    blockedAt: null,
    createdAt: '2026-12-25T00:00:00.000Z',
    ...over,
  } as PendingOp;
}

describe('مصالحة رفض lines_diverged', () => {
  it('بتستبدل أسطر الفاتورة المحلية بلقطة السيرفر', async () => {
    const store: Record<string, Record<string, unknown>[]> = {
      sales: [{ id: 's1', status: 'open', rev: 2, total: 0 }],
      sale_lines: [
        {
          id: 'l1',
          sale_id: 's1',
          unit: 'kg',
          qty: 1000,
          price_snapshot: 10000,
          line_total: 10000,
        },
        { id: 'l2', sale_id: 's1', unit: 'kg', qty: 500, price_snapshot: 10000, line_total: 5000 },
      ],
    };
    const tx = fakeTx(store);

    await reconcileOp(
      tx,
      op({ kind: 'finalize_sale', payload: { sale_id: 's1' } }),
      // `current` بيرجّع `total` المخزّن على السيرفر، وده صفر لحد الإتمام —
      // فلو كتبناه بعد اللقطة كان بيمسح إجمالي اللقطة (مراجعة ميوز جولة ١٠).
      { id: 's1', status: 'open', rev: 2, total: 0 },
      // شكل السيرفر الحقيقي (sale_lines_snapshot): كائن فيه lines بعناصر
      // {line_id, qty, price, removed} — مش صفوف الجدول (مراجعة ميوز جولة 7).
      {
        lines: [
          {
            line_id: 'l1',
            product_id: 'p1',
            name: 'لحمة',
            unit: 'kg',
            qty: 1500,
            price: 10000,
            removed: false,
          },
        ],
        total: 10000,
        lines_count: 1,
      },
    );

    expect(store.sale_lines).toHaveLength(1);
    // الكمية اتعدّلت، و`line_total` اتحسب من جديد (١.٥ كجم × ١٠٠ ج = ١٥٠ ج).
    expect(store.sale_lines?.[0]).toMatchObject({
      id: 'l1',
      qty: 1500,
      price_snapshot: 10000,
      line_total: 15000,
    });
    // الإجمالي جاي من اللقطة ومش بيتلغي بـ`current.total = 0`.
    expect(store.sales?.[0]).toMatchObject({ total: 10000 });
  });
});

describe('مصالحة سطر سيرفر غايب محليًا', () => {
  it('بتكتب السطر الغايب بدل ما تتجاهله', async () => {
    const store: Record<string, Record<string, unknown>[]> = {
      sales: [{ id: 's1', shop_id: 'shop1', created_by: 'u1', status: 'open', rev: 3, total: 0 }],
      sale_lines: [],
    };
    const tx = fakeTx(store);

    await reconcileOp(tx, op({ kind: 'finalize_sale', payload: { sale_id: 's1' } }), null, {
      lines: [
        {
          line_id: 'l9',
          product_id: 'p9',
          name: 'جبنة',
          unit: 'piece',
          qty: 2,
          price: 5000,
          removed: false,
        },
      ],
      total: 10000,
      lines_count: 1,
    });

    expect(store.sale_lines).toHaveLength(1);
    expect(store.sale_lines?.[0]).toMatchObject({
      id: 'l9',
      sale_id: 's1',
      shop_id: 'shop1',
      product_id: 'p9',
      name_snapshot: 'جبنة',
      unit: 'piece',
      qty: 2,
      price_snapshot: 5000,
      line_total: 10000,
    });
  });
});

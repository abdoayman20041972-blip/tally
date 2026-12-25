/**
 * المصالحة على أنواع البيع (مراجعة ميوز جولة 1، حرج-٤ وحرج-٦).
 *
 * الحرجة ٤: رد المراجعة بيجيب `current` = لقطة الفاتورة بس. الدفعة وقيد الآجل
 * والسطر اللي اتكتبوا متفائلين على الجهاز لازم يتشالوا، وإلا الجهاز بيعرض فلوس
 * ودين مش موجودين على السيرفر.
 *
 * الحرجة ٦: الرفض من غير `current` بيرجّع الفاتورة من لقطة `before_json`
 * بأعمدة `touched` بس. `rev` كان برّه القايمة، فالفاتورة تفضل بـrev وهمي وتدخل
 * حلقة `sale_rev_conflict` مع كل عملية بعدها.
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
    status: 'review',
    attempts: 0,
    lastError: null,
    blockedBy: null,
    blockedAt: null,
    createdAt: '2026-12-25T00:00:00.000Z',
    ...over,
  } as PendingOp;
}

describe('مصالحة الإتمام بعد رد المراجعة (حرج-٤)', () => {
  it('بترجّع الفاتورة من current وتشيل الدفعة وقيد الآجل المتفائلين', async () => {
    const store = {
      sales: [{ id: 's1', status: 'final', rev: 3, total: 12500, paid_cash: 12500 }],
      sale_payments: [{ id: 'pay1', sale_id: 's1', amount: 12500 }],
      customer_ledger: [{ id: 'led1', ref_id: 's1', amount: 2500 }],
    };
    const tx = fakeTx(store);
    const pending = op({
      kind: 'finalize_sale',
      payload: { sale_id: 's1', payment_id: 'pay1', ledger_entry_id: 'led1' },
      // شكل اللقطة الحقيقي من البوابة: مفتاح لكل target، والجدول اللي الصف
      // فيه مش موجود بيتسجل مصفوفة فاضية (مش مفتاح غايب).
      before: {
        sales: [{ id: 's1', status: 'open', rev: 2, total: 0, paid_cash: 0 }],
        sale_payments: [],
        customer_ledger: [],
      },
      targets: [
        { table: 'sales', id: 's1' },
        { table: 'sale_payments', id: 'pay1' },
        { table: 'customer_ledger', id: 'led1' },
      ],
    });

    await reconcileOp(tx, pending, {
      id: 's1',
      status: 'open',
      rev: 2,
      total: 0,
      paid_cash: 0,
      on_credit: 0,
    });

    expect(store.sale_payments).toEqual([]);
    expect(store.customer_ledger).toEqual([]);
    expect(store.sales[0]).toMatchObject({ status: 'open', rev: 2, total: 0, paid_cash: 0 });
  });

  it('بتشيل السطر المتفائل لما السطر نفسه يرجع مراجعة', async () => {
    const store = {
      sales: [{ id: 's1', status: 'open', rev: 2, total: 12500 }],
      sale_lines: [{ id: 'l1', sale_id: 's1', line_total: 12500 }],
    };
    const tx = fakeTx(store);
    const pending = op({
      kind: 'add_sale_line',
      payload: { sale_id: 's1', line_id: 'l1' },
      before: { sales: [{ id: 's1', status: 'open', rev: 1, total: 0 }], sale_lines: [] },
      targets: [
        { table: 'sale_lines', id: 'l1' },
        { table: 'sales', id: 's1' },
      ],
    });

    await reconcileOp(tx, pending, { id: 's1', status: 'open', rev: 1, total: 0 });

    expect(store.sale_lines).toEqual([]);
    expect(store.sales[0]).toMatchObject({ rev: 1, total: 0 });
  });
});

describe('مصالحة الرفض من غير current (حرج-٦)', () => {
  it('rev بيرجع من اللقطة زي باقي أعمدة الفاتورة', async () => {
    const store = {
      sales: [{ id: 's1', status: 'final', rev: 9, total: 99000, paid_cash: 99000 }],
    };
    const tx = fakeTx(store);
    const pending = op({
      kind: 'finalize_sale',
      payload: { sale_id: 's1' },
      before: { sales: [{ id: 's1', status: 'open', rev: 8, total: 12500, paid_cash: 0 }] },
      targets: [{ table: 'sales', id: 's1' }],
    });

    await reconcileOp(tx, pending, null);

    expect(store.sales[0]).toMatchObject({
      status: 'open',
      rev: 8,
      total: 12500,
      paid_cash: 0,
    });
  });
});

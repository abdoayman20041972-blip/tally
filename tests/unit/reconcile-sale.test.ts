/**
 * المصالحة على أنواع البيع (مراجعة ميوز جولة 1، حرج-4 وحرج-6؛ جولة 2 أكدت
 * إن الشرط الأول كان ميت لأن اللقطة اليدوية مش زي لقطة البوابة).
 *
 * عشان ما يتكررش نفس الغلط: اللقطة هنا بتتبني بـ`snapshot()` نفسها اللي البوابة
 * بتستخدمها (write-gate)، مش بشكل يدوي. أي اختلاف في شكل اللقطة بيمسك نفسه.
 *
 * الحرجة 4: رد المراجعة بيجيب `current` = لقطة الفاتورة بس. الدفعة وقيد الآجل
 * والسطر اللي اتكتبوا متفائلين لازم يتشالوا.
 * الحرجة 6: الرفض من غير `current` بيرجّع الفاتورة من اللقطة بأعمدة `touched`،
 * و`rev` كان برّاها فبتفضل في حلقة sale_rev_conflict.
 */
import { describe, expect, it } from 'vitest';
import { reconcileOp } from '../../src/data/ops/reconcile';
import { snapshot } from '../../src/data/write-gate';
import type { PendingOp } from '../../src/data/repos/pending-ops';
import type { OpTarget } from '../../src/data/ops/types';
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

describe('مصالحة الإتمام بعد رد المراجعة (حرج-4)', () => {
  it('بترجّع الفاتورة من current وتشيل الدفعة وقيد الآجل المتفائلين', async () => {
    const store: Record<string, Record<string, unknown>[]> = {
      sales: [{ id: 's1', status: 'open', rev: 2, total: 0, paid_cash: 0 }],
    };
    const tx = fakeTx(store);
    const targets: OpTarget[] = [
      { table: 'sales', id: 's1' },
      { table: 'sale_payments', id: 'pay1' },
      { table: 'customer_ledger', id: 'led1' },
    ];
    // اللقطة الحقيقية: مفتاح لكل target، والصفوف اللي مش موجودة = مصفوفة فاضية.
    const before = await snapshot(tx, targets);

    // بعدين الكتابة المتفائلة (زي ما البوابة بتعمل).
    store.sales = [{ id: 's1', status: 'final', rev: 3, total: 12500, paid_cash: 12500 }];
    store.sale_payments = [{ id: 'pay1', sale_id: 's1', amount: 12500 }];
    store.customer_ledger = [{ id: 'led1', ref_id: 's1', amount: 2500 }];

    const pending = op({
      kind: 'finalize_sale',
      payload: { sale_id: 's1', payment_id: 'pay1', ledger_entry_id: 'led1' },
      before,
      targets,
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
    const store: Record<string, Record<string, unknown>[]> = {
      sales: [{ id: 's1', status: 'open', rev: 1, total: 0 }],
    };
    const tx = fakeTx(store);
    const targets: OpTarget[] = [
      { table: 'sale_lines', id: 'l1' },
      { table: 'sales', id: 's1' },
    ];
    const before = await snapshot(tx, targets);

    store.sales = [{ id: 's1', status: 'open', rev: 2, total: 12500 }];
    store.sale_lines = [{ id: 'l1', sale_id: 's1', line_total: 12500 }];

    await reconcileOp(
      tx,
      op({ kind: 'add_sale_line', payload: { sale_id: 's1' }, before, targets }),
      {
        id: 's1',
        status: 'open',
        rev: 1,
        total: 0,
      },
    );

    expect(store.sale_lines).toEqual([]);
    expect(store.sales[0]).toMatchObject({ rev: 1, total: 0 });
  });
});

describe('مصالحة الرفض من غير current (حرج-6)', () => {
  it('rev بيرجع من اللقطة زي باقي أعمدة الفاتورة', async () => {
    const store: Record<string, Record<string, unknown>[]> = {
      sales: [{ id: 's1', status: 'open', rev: 8, total: 12500, paid_cash: 0 }],
    };
    const tx = fakeTx(store);
    const targets: OpTarget[] = [{ table: 'sales', id: 's1' }];
    const before = await snapshot(tx, targets);

    // الكتابة المتفائلة بعد اللقطة.
    store.sales = [{ id: 's1', status: 'final', rev: 9, total: 99000, paid_cash: 99000 }];

    await reconcileOp(
      tx,
      op({ kind: 'finalize_sale', payload: { sale_id: 's1' }, before, targets }),
      null,
    );

    expect(store.sales[0]).toMatchObject({
      status: 'open',
      rev: 8,
      total: 12500,
      paid_cash: 0,
    });
  });
});

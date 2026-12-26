import { describe, expect, it } from 'vitest';
import { localMatches } from '../../src/data/ops/reconcile';
import type { QueueTx } from '../../src/data/repos/pending-ops';

/**
 * مسار المصالحة بلا لقطة (مراجعة ميوز، جولة 4 عالي-5):
 * بطاقة `member_inactive` بتتخزن بـbefore_snapshot=null، وحمولة العملية مالهاش
 * `tables`. الرجوع بـtrue كان بيخلي `reconcileOp` يكتب `before_json` فوق قيمة
 * أحدث نزلت بالمزامنة، فالأمان إننا ما نطابقش.
 */

function tx(): QueueTx {
  return {
    async execute() {
      return { rowsAffected: 0 };
    },
    async getAll<T>() {
      return [] as T[];
    },
    async getOptional<T>() {
      return null as T | null;
    },
  } as unknown as QueueTx;
}

describe('مصالحة بلا مرجع', () => {
  it('تعديل من غير لقطة فاتورة ما بيطابقش', async () => {
    const ok = await localMatches(tx(), 'void_sale', [{ table: 'sales', id: 's1' }], {
      kind: 'void_sale',
      op_id: 'op-1',
    });
    expect(ok).toBe(false);
  });

  it('تعديل بلقطة فيها صف الفاتورة بيطابق لما مفيش صف محلي', async () => {
    const ok = await localMatches(tx(), 'void_sale', [{ table: 'sales', id: 's1' }], {
      kind: 'void_sale',
      tables: { sales: [{ id: 's1', total: 1000, paid_cash: 1000, on_credit: 0 }] },
    });
    expect(ok).toBe(true);
  });
});

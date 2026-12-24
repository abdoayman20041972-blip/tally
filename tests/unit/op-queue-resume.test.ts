import { beforeEach, describe, expect, it } from 'vitest';
import { submitOp } from '../../src/data/write-gate';
import { requestDrain } from '../../src/data/ops-upload';
import { resumePendingOps } from '../../src/data/ops-nudge';
import { countQueued } from '../../src/data/repos/pending-ops';
import { fakeDb, products, type FakeStore } from './fake-queue-db';

/**
 * استئناف الطابور (المرحلة 2، بند 2 — مراجعة ميوز جولة 1).
 *
 * الإشارة بعد العملية لوحدها مش كفاية: عملية بحمولة بس مالهاش `CrudEntry`، فلو
 * اتكتبت أوفلاين مفيش حاجة بتنادي الرفع لما النت يرجع أو التطبيق يتقفل ويتفتح.
 * وكمان التفريغ كان بياخد 50 عملية في النداء الواحد والباقي يستنى كتابة تانية.
 */

function store(): FakeStore {
  return { products: products.map((row) => ({ ...row })) };
}

function recorder() {
  const calls: Record<string, unknown>[] = [];
  return {
    calls,
    call: async (payload: Record<string, unknown>) => {
      calls.push(payload);
      return { data: { status: 'applied', op_id: String(payload.op_id) }, status: 200 };
    },
  };
}

describe('استئناف الطابور', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('علامة الطابور مشحونة = تفريغ فوري، ومش مشحونة = مفيش نداء', () => {
    let nudges = 0;
    const nudge = () => {
      nudges += 1;
    };

    resumePendingOps({ dirty: () => false, nudge });
    expect(nudges).toBe(0);

    resumePendingOps({ dirty: () => true, nudge });
    expect(nudges).toBe(1);
  });

  it('عملية بحمولة بس اتكتبت أوفلاين بتترفع لما الطابور يستأنف', async () => {
    const db = fakeDb(store());
    const rpc = recorder();
    // أوفلاين: الإشارة بتتخطى (نفس سلوك الإنتاج)، والعملية بتفضل في الطابور.
    await submitOp('create_customer', { name: 'عم رجب' }, { db, nudge: () => undefined });
    expect(await countQueued(db)).toBe(1);

    // رجوع الشبكة أو فتح التطبيق.
    resumePendingOps({
      dirty: () => true,
      nudge: () => {
        void requestDrain({ db, call: rpc.call });
      },
    });

    await expect.poll(() => rpc.calls.length).toBe(1);
    expect(rpc.calls[0]?.kind).toBe('create_customer');
    expect(rpc.calls[0]?.name).toBe('عم رجب');
    await expect.poll(() => countQueued(db)).toBe(0);
  });
});

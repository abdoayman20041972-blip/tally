import { beforeEach, describe, expect, it } from 'vitest';
import { submitOp } from '../../src/data/write-gate';
import { requestDrain } from '../../src/data/ops-upload';
import { resumePendingOps } from '../../src/data/ops-nudge';
import { clearQueueDirty, countQueued, queueDirty } from '../../src/data/repos/pending-ops';
import { fakeDb, products, type FakeStore } from './fake-queue-db';

/**
 * استئناف الطابور (المرحلة 2، بند 2 — مراجعة ميوز جولة 1، ومراجعة جيمناي
 * المتكيف 24 ديسمبر).
 *
 * الإشارة بعد العملية لوحدها مش كفاية: عملية بحمولة بس مالهاش `CrudEntry`، فلو
 * اتكتبت أوفلاين مفيش حاجة بتنادي الرفع لما النت يرجع أو التطبيق يتقفل ويتفتح.
 *
 * والمصدر بقى `pending_ops` نفسها مش علامة `queueDirty`: العلامة في
 * localStorage، وضياعها كان بيخلي الصفوف الموجودة في القاعدة ما ترفعش خالص.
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

  it('القاعدة فيها شغل = تفريغ حتى لو العلامة ضايعة، ومفيش شغل = مفيش نداء', async () => {
    let nudges = 0;
    const nudge = () => {
      nudges += 1;
    };

    await resumePendingOps({ count: async () => 0, nudge });
    expect(nudges).toBe(0);

    // العلامة ضايعة (التخزين اتمسح) والصفوف موجودة في القاعدة.
    clearQueueDirty();
    expect(queueDirty()).toBe(false);

    await resumePendingOps({ count: async () => 3, nudge });
    expect(nudges).toBe(1);
    // العلامة اتعادت كتابتها كاختصار للـconnector، مش كمصدر.
    expect(queueDirty()).toBe(true);
  });

  it('قاعدة مش مقروءة = العلامة هي اللي بتحكم', async () => {
    let nudges = 0;
    const nudge = () => {
      nudges += 1;
    };
    const broken = async () => {
      throw new Error('no-db');
    };

    await resumePendingOps({ count: broken, dirty: () => false, nudge });
    expect(nudges).toBe(0);

    await resumePendingOps({ count: broken, dirty: () => true, nudge });
    expect(nudges).toBe(1);
  });

  it('عملية بحمولة بس اتكتبت أوفلاين بتترفع لما الطابور يستأنف ولو العلامة ضاعت', async () => {
    const db = fakeDb(store());
    const rpc = recorder();
    // أوفلاين: الإشارة بتتخطى (نفس سلوك الإنتاج)، والعملية بتفضل في الطابور.
    await submitOp('create_customer', { name: 'عم رجب' }, { db, nudge: () => undefined });
    expect(await countQueued(db)).toBe(1);

    // فتح التطبيق بعد ما التخزين المحلي اتمسح: العلامة مش موجودة خالص.
    clearQueueDirty();
    expect(queueDirty()).toBe(false);

    await resumePendingOps({
      count: () => countQueued(db),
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

import { beforeEach, describe, expect, it } from 'vitest';
import { submitOp } from '../../src/data/write-gate';
import { requestDrain } from '../../src/data/ops-upload';
import { countQueued } from '../../src/data/repos/pending-ops';
import { fakeDb, products, type FakeStore } from './fake-queue-db';

/**
 * تفريغ طابور أكبر من الصفحة (المرحلة 2، بند 2 — مراجعة ميوز جولة 1).
 *
 * `listQueued` بياخد 50 عملية في المرة، والنداء الواحد كان بيوقف بعد أول صفحة
 * واللي فاضل يستنى كتابة تانية أو إعادة فتح التطبيق. النداء بقى بيكمّل لحد ما
 * الطابور يفضى (بسقف جولات)، والعدادات بتتجمع.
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

describe('تفريغ طابور أكبر من صفحة واحدة', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('60 عملية بتترفع كلها في نداء واحد، والعدادات بتتجمع', async () => {
    const db = fakeDb(store());
    const rpc = recorder();
    for (let index = 0; index < 60; index += 1) {
      await submitOp(
        'create_product',
        { name: `صنف ${index}`, unit: 'kg' },
        { db, nudge: () => undefined },
      );
    }
    expect(await countQueued(db)).toBe(60);

    const result = await requestDrain({ db, call: rpc.call });

    expect(rpc.calls).toHaveLength(60);
    expect(result.applied).toBe(60);
    expect(result.remaining).toBe(0);
    expect(await countQueued(db)).toBe(0);
  });
});

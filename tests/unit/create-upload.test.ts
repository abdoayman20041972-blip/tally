import { beforeEach, describe, expect, it } from 'vitest';
import { submitOp } from '../../src/data/write-gate';
import { requestDrain } from '../../src/data/ops-upload';
import { shouldNudge } from '../../src/data/ops-nudge';
import { countQueued } from '../../src/data/repos/pending-ops';
import { fakeDb, products, type FakeStore } from './fake-queue-db';

/**
 * دَين «الإنشاء مش متفائل محليًا» (DEBT.md): نوع إنشاء مالهوش صف محلي ولا
 * `CrudEntry`، فدورة رفع PowerSync ما بتتنادى عليه، والحمولة كانت بتستنى أول
 * كتابة تانية أو إعادة فتح التطبيق. الاختبارات هنا بتثبت إن الإنشاء بيترفع
 * لوحده بعد العملية، من غير أي كتابة تانية.
 */

function store(): FakeStore {
  return { products: products.map((row) => ({ ...row })) };
}

/** نداء `apply_operation` وهمي بيرد `applied` ويسجل الحمولات. */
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

describe('رفع الإنشاء من غير كتابة تانية', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('create_product بيترفع لوحده: نداء واحد، والطابور بيفضى، ومفيش صف محلي', async () => {
    const db = fakeDb(store());
    const rpc = recorder();
    // ده نفس مسار الإنتاج: البوابة بتنادي الإشارة، والإشارة بتفرّغ بنفس دالة
    // الرفع اللي الـconnector بيستخدمها.
    const nudge = () => {
      void requestDrain({ db, call: rpc.call });
    };

    await submitOp('create_product', { name: 'لحمة', unit: 'head', price: 45000 }, { db, nudge });

    await expect.poll(() => rpc.calls.length).toBe(1);
    const payload = rpc.calls[0] as Record<string, unknown>;
    expect(payload.kind).toBe('create_product');
    expect(payload.name).toBe('لحمة');
    expect(payload.unit).toBe('head');
    expect(payload.price).toBe(45000);
    expect(typeof payload.op_id).toBe('string');
    // اترفع من غير أي كتابة تانية على جدول متزامن.
    await expect.poll(() => countQueued(db)).toBe(0);
    // ومفيش صف متفائل: الصنف هييجي بالمزامنة.
    expect(db.store.products).toHaveLength(products.length);
  });

  it('كل نوع إنشاء بحمولة بس بيترفع لوحده', async () => {
    const db = fakeDb(store());
    const rpc = recorder();
    const nudge = () => {
      void requestDrain({ db, call: rpc.call });
    };

    await submitOp('reorder_products', { items: [{ product_id: 'p1', sort: 20 }] }, { db, nudge });
    await submitOp('record_opening_balance', { customer_id: 'c1', amount: 2500 }, { db, nudge });

    await expect.poll(() => rpc.calls.length).toBe(2);
    expect(rpc.calls.map((call) => call.kind)).toEqual([
      'reorder_products',
      'record_opening_balance',
    ]);
  });

  it('البوابة بتنادي الإشارة بعد كل عملية، ونوع بدون صفوف بينادي برضه', async () => {
    const db = fakeDb(store());
    let nudges = 0;
    const nudge = () => {
      nudges += 1;
    };

    await submitOp('create_product', { name: 'بط', unit: 'kg' }, { db, nudge });
    await submitOp(
      'set_prices',
      { items: [{ product_id: 'p1', price: 13000, base_price: 12000 }] },
      { db, nudge },
    );

    expect(nudges).toBe(2);
  });

  it('تفريغ واحد بس في المرة: نداءين متزامنين بيتشاركوا نفس الـpromise', async () => {
    const db = fakeDb(store());
    const rpc = recorder();
    await submitOp('create_product', { name: 'فراخ', unit: 'kg' }, { db, nudge: () => undefined });

    const first = requestDrain({ db, call: rpc.call });
    const second = requestDrain({ db, call: rpc.call });

    expect(second).toBe(first);
    await first;
    expect(rpc.calls).toHaveLength(1);
  });

  it('الإشارة ما بتشتغلش أوفلاين ولا من غير إعدادات', () => {
    expect(shouldNudge(true, true)).toBe(true);
    expect(shouldNudge(true, false)).toBe(false);
    expect(shouldNudge(false, true)).toBe(false);
  });
});

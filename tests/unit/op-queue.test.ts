import { beforeEach, describe, expect, it, vi } from 'vitest';
import { submitOp } from '../../src/data/write-gate';
import { drainPendingOps } from '../../src/data/ops-upload';
import { fakeDb, products, type FakeStore } from './fake-queue-db';
import { listFailedUploads } from '../../src/data/failed-uploads';
import { clearQueueDirty, queueDirty } from '../../src/data/repos/pending-ops';

/**
 * طابور المرحلة 2 (بند 2): عملية واحدة = صف واحد = نداء واحد، والدفعة كلها
 * بترجع لو واحدة فيها اترفضت، والقيمة الكاذبة ما تفضلش على الجهاز.
 */

function store(): FakeStore {
  return { products: products.map((row) => ({ ...row })) };
}

describe('بوابة الكتابة', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('دفعة أسعار = عملية واحدة بحمولة كاملة وكتابة متفائلة', async () => {
    const db = fakeDb(store());
    const result = await submitOp(
      'set_prices',
      {
        items: [
          { product_id: 'p1', price: 13000, base_price: 12000 },
          { product_id: 'p2', price: 16000, base_price: 15000 },
        ],
      },
      { db },
    );

    const queue = db.store.pending_ops ?? [];
    expect(queue).toHaveLength(1);
    const op = queue[0] as Record<string, unknown>;
    expect(op.op_id).toBe(result.opId);
    expect(op.status).toBe('queued');
    expect(op.targets).toBe(
      JSON.stringify([
        { table: 'products', id: 'p1' },
        { table: 'products', id: 'p2' },
      ]),
    );
    const payload = JSON.parse(String(op.payload)) as Record<string, unknown>;
    expect(payload.kind).toBe('set_prices');
    expect(payload.op_id).toBe(result.opId);
    expect(typeof payload.performed_at).toBe('string');
    // القيمة المتفائلة اتكتبت، واللقطة قبلها محفوظة.
    expect(db.store.products?.map((row) => row.price)).toEqual([13000, 16000]);
    const before = JSON.parse(String(op.before_json)) as Record<string, { price: number }[]>;
    expect(before.products?.map((row) => row.price)).toEqual([12000, 15000]);
    expect(queueDirty()).toBe(true);
  });

  it('نوع مش معروف أو حمولة ناقصة بيترفض قبل أي كتابة', async () => {
    const db = fakeDb(store());
    await expect(submitOp('no_such_kind', {}, { db })).rejects.toThrow('unknown-kind');
    await expect(submitOp('set_prices', { items: [] }, { db })).rejects.toThrow('bad-values');
    expect(db.store.pending_ops ?? []).toHaveLength(0);
  });
});

describe('رفع الطابور', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  async function queuedBatch(db: ReturnType<typeof fakeDb>) {
    await submitOp(
      'set_prices',
      {
        items: [
          { product_id: 'p1', price: 13000, base_price: 12000 },
          { product_id: 'p2', price: 16000, base_price: 15000 },
        ],
      },
      { db },
    );
    return db.store.pending_ops?.[0] as Record<string, unknown>;
  }

  it('applied: العملية خلصت والشارة رجعت طبيعية', async () => {
    const db = fakeDb(store());
    await queuedBatch(db);
    const call = vi.fn(async () => ({ data: { status: 'applied', op_id: 'x', rows: 2 } }));
    const result = await drainPendingOps({ db, call });

    expect(result.applied).toBe(1);
    expect(call).toHaveBeenCalledTimes(1);
    expect(db.store.pending_ops?.[0]?.status).toBe('done');
    expect(db.store.products?.map((row) => row.price)).toEqual([13000, 16000]);
    expect(listFailedUploads()).toHaveLength(0);
    expect(queueDirty()).toBe(false);
  });

  it('rejected: كل الدفعة بترجع من before_json ومفيش سعر كاذب', async () => {
    const db = fakeDb(store());
    await queuedBatch(db);
    const result = await drainPendingOps({
      db,
      call: async () => ({ data: { status: 'rejected', reason: 'bad_price' } }),
    });

    expect(result.rejected).toBe(1);
    expect(db.store.products?.map((row) => row.price)).toEqual([12000, 15000]);
    expect(db.store.pending_ops?.[0]?.status).toBe('rejected');
    const failed = listFailedUploads();
    expect(failed).toHaveLength(1);
    expect(failed[0]?.message).toBe('bad_price');
    expect(failed[0]?.op).toBe('OP');
  });

  it('review: القيمة بترجع من current بتاع السيرفر، والحقل بيفضل مقفول', async () => {
    const db = fakeDb(store());
    await queuedBatch(db);
    const result = await drainPendingOps({
      db,
      call: async () => ({
        data: {
          status: 'review',
          reason: 'price_conflict',
          current: {
            items: [
              { product_id: 'p1', price: 12500 },
              { product_id: 'p2', price: 15500 },
            ],
          },
        },
      }),
    });

    expect(result.review).toBe(1);
    // مش before_json: القيمة اللي السيرفر شايفها هي الحقيقة.
    expect(db.store.products?.map((row) => row.price)).toEqual([12500, 15500]);
    expect(db.store.pending_ops?.[0]?.status).toBe('review');
    expect(listFailedUploads()).toHaveLength(0);
  });

  it('إعادة المحاولة بنفس op_id: الحمولة ما بتتغيرش (مفيش تنفيذ مزدوج)', async () => {
    const db = fakeDb(store());
    const op = await queuedBatch(db);
    const first = JSON.parse(String(op.payload)) as Record<string, unknown>;

    await expect(
      drainPendingOps({
        db,
        call: async () => {
          throw new TypeError('Failed to fetch');
        },
      }),
    ).rejects.toBeTruthy();

    const after = db.store.pending_ops?.[0] as Record<string, unknown>;
    expect(after.status).toBe('queued');
    expect(JSON.parse(String(after.payload))).toEqual(first);

    // ورجوع النت: نفس العملية بتتبعت تاني بنفس المعرّف.
    const sent: Record<string, unknown>[] = [];
    const call = vi.fn(async (payload: Record<string, unknown>) => {
      sent.push(payload);
      return { data: { status: 'applied' } };
    });
    await drainPendingOps({ db, call });
    expect(sent[0]?.op_id).toBe(first.op_id);
  });

  it('حد المحاولات: العملية بتروح «فشل رفعه» بدل ما تعلّق الطابور', async () => {
    const db = fakeDb(store());
    const op = await queuedBatch(db);
    op.attempts = 5;

    const call = vi.fn(async () => ({ data: { status: 'applied' } }));
    const result = await drainPendingOps({ db, call });

    expect(call).not.toHaveBeenCalled();
    expect(result.failed).toBe(1);
    expect(db.store.pending_ops?.[0]?.status).toBe('failed');
    expect(listFailedUploads()).toHaveLength(1);
    clearQueueDirty();
  });

  it('الفشل النهائي بيرجّع القيمة المتفائلة زي الرفض (مراجعة ميوز ١، حرج-١)', async () => {
    const db = fakeDb(store());
    // البوابة بتكتب 13000 على p1 متفائلًا، واللقطة بتسجّل 12000.
    const op = await queuedBatch(db);
    expect(db.store.products?.find((row) => row.id === 'p1')?.price).toBe(13000);
    op.attempts = 5;

    const call = vi.fn(async () => ({ data: { status: 'applied' } }));
    await drainPendingOps({ db, call });

    // العملية فشلت نهائيًا: السعر الكاذب ما يفضلش حقيقة على الجهاز.
    expect(db.store.pending_ops?.[0]?.status).toBe('failed');
    expect(db.store.products?.find((row) => row.id === 'p1')?.price).toBe(12000);
    clearQueueDirty();
  });

  it('خطأ دائم من السيرفر بيرجّع القيمة برضه', async () => {
    const db = fakeDb(store());
    await queuedBatch(db);

    const call = vi.fn(async () => ({
      // 23514 = خطأ تحقق دائم (مش مؤقت ولا محسوب بمحاولات).
      error: { message: 'bad payload', code: '23514' },
      status: 400,
    }));
    const result = await drainPendingOps({ db, call });

    expect(result.failed).toBe(1);
    expect(db.store.pending_ops?.[0]?.status).toBe('failed');
    expect(db.store.products?.find((row) => row.id === 'p1')?.price).toBe(12000);
    clearQueueDirty();
  });
});

import { beforeEach, describe, expect, it } from 'vitest';
import { settleReviewDecisions } from '../../src/data/repos/review-queue';
import type { QueueDb, QueueTx } from '../../src/data/repos/pending-ops';
import { listFailedUploads } from '../../src/data/failed-uploads';

/**
 * قفل عملية الجهاز بعد قرار المالك (بند 9):
 * - موافقة → العملية `done` والقيمة بتنزل من السيرفر.
 * - رفض → الصفوف بترجع من اللقطة، والسبب اللي كتبه المالك في «فشل رفعته».
 * - لسه معلّقة أو الصف ما نزلش → مفيش تغيير.
 */

interface Store {
  pending_ops: Record<string, unknown>[];
  review_queue: Record<string, unknown>[];
  products: Record<string, unknown>[];
}

function reviewOp(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: 'op-1',
    op_id: 'op-1',
    kind: 'set_prices',
    performed_at: '2026-12-24T08:00:00.000Z',
    payload: JSON.stringify({ kind: 'set_prices', op_id: 'op-1' }),
    before_json: JSON.stringify({
      products: [{ id: 'p1', name: 'فراخ', unit: 'kg', price: 12000 }],
    }),
    targets: JSON.stringify([{ table: 'products', id: 'p1' }]),
    status: 'review',
    attempts: 1,
    last_error: 'price_conflict',
    created_at: '2026-12-24T08:00:00.000Z',
    ...overrides,
  };
}

function fakeDb(store: Store): QueueDb {
  const tx: QueueTx = {
    async execute(sql: string, params: unknown[]) {
      const update = sql.match(/^UPDATE (\w+) SET (.+) WHERE id = \?/i);
      if (update) {
        const table = update[1] as string;
        const columns = [...(update[2] as string).matchAll(/(\w+) = \?/g)].map((m) => m[1]);
        const row = (store[table as keyof Store] ?? []).find((item) => item.id === params.at(-1));
        if (!row) return { rowsAffected: 0 };
        columns.forEach((column, index) => {
          if (column) row[column] = params[index];
        });
        return { rowsAffected: 1 };
      }
      if (/UPDATE pending_ops SET status = \?, last_error = \?/i.test(sql)) {
        const [status, error, opId] = params;
        for (const row of store.pending_ops) {
          if (row.op_id === opId) {
            row.status = status;
            row.last_error = error;
          }
        }
        return { rowsAffected: 1 };
      }
      throw new Error(`unhandled execute: ${sql}`);
    },
    async getAll<T>(sql: string): Promise<T[]> {
      if (/FROM pending_ops WHERE status IN \('review','blocked'\)/i.test(sql)) {
        return store.pending_ops.filter(
          (row) => row.status === 'review' || row.status === 'blocked',
        ) as T[];
      }
      throw new Error(`unhandled getAll: ${sql}`);
    },
    async getOptional<T>(sql: string, params: unknown[]): Promise<T | null> {
      if (/SELECT price FROM products WHERE id = \?/i.test(sql)) {
        const row = store.products.find((item) => item.id === params[0]);
        return (row ? { price: row.price } : null) as T | null;
      }
      if (/FROM review_queue WHERE op_id = \?/i.test(sql)) {
        const row = store.review_queue.find((item) => item.op_id === params[0]);
        return (row ?? null) as T | null;
      }
      throw new Error(`unhandled getOptional: ${sql}`);
    },
  };

  return {
    ...tx,
    async writeTransaction<T>(work: (inner: QueueTx) => Promise<T>): Promise<T> {
      return work(tx);
    },
  };
}

function store(): Store {
  return {
    pending_ops: [reviewOp()],
    review_queue: [
      {
        op_id: 'op-1',
        status: 'pending',
        decision_note: null,
        reason: 'price_conflict',
        before_snapshot: null,
      },
    ],
    products: [{ id: 'p1', name: 'فراخ', unit: 'kg', price: 13000 }],
  };
}

describe('قفل عمليات المراجعة بعد قرار المالك', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('الموافقة بتعلّم العملية done من غير ما تلمس الصف', async () => {
    const data = store();
    data.review_queue[0]!.status = 'approved';
    data.review_queue[0]!.decision_note = 'تمام';

    const result = await settleReviewDecisions({ db: fakeDb(data) });

    expect(result).toEqual({ approved: 1, rejected: 0 });
    expect(data.pending_ops[0]?.status).toBe('done');
    // القيمة الجديدة بتنزل من السيرفر، مش بنكتبها من هنا.
    expect(data.products[0]?.price).toBe(13000);
    expect(listFailedUploads()).toHaveLength(0);
  });

  it('الرفض بيرجّع الصف من اللقطة وبيسجّل سبب المالك في «فشل رفعته»', async () => {
    const data = store();
    data.review_queue[0]!.status = 'rejected';
    data.review_queue[0]!.decision_note = 'السعر ده مش صح، راجع معايا';

    const result = await settleReviewDecisions({ db: fakeDb(data) });

    expect(result).toEqual({ approved: 0, rejected: 1 });
    expect(data.products[0]?.price).toBe(12000);
    expect(data.pending_ops[0]?.status).toBe('rejected');
    const failed = listFailedUploads();
    expect(failed).toHaveLength(1);
    expect(failed[0]?.rowId).toBe('op-1');
    expect(failed[0]?.message).toBe('السعر ده مش صح، راجع معايا');
  });

  it('الرفض من غير ملاحظة بيسجّل كود السبب بدل ما يسيب رسالة فاضية', async () => {
    const data = store();
    data.review_queue[0]!.status = 'rejected';
    data.review_queue[0]!.reason = 'unit_locked';

    await settleReviewDecisions({ db: fakeDb(data) });

    expect(listFailedUploads()[0]?.message).toBe('unit_locked');
  });

  it('لسه معلّقة أو الصف ما نزلش: مفيش تغيير', async () => {
    const pending = store();
    expect(await settleReviewDecisions({ db: fakeDb(pending) })).toEqual({
      approved: 0,
      rejected: 0,
    });
    expect(pending.pending_ops[0]?.status).toBe('review');

    const missing = store();
    missing.review_queue = [];
    expect(await settleReviewDecisions({ db: fakeDb(missing) })).toEqual({
      approved: 0,
      rejected: 0,
    });
    expect(missing.pending_ops[0]?.status).toBe('review');
    expect(listFailedUploads()).toHaveLength(0);
  });

  it('الرفض بيرجّع حقيقة السيرفر من before_snapshot مش لقطة الجهاز القديمة', async () => {
    // السيناريو اللي رصده المراجعان: الجهاز كان 120 ج، الكاشير غيّر لـ130 أوفلاين،
    // المالك غيّر على اللابتوب لـ125، فالعملية دخلت مراجعة والسيرفر رجّع 125
    // واتصالحت بيه. رفض المالك لازم يرجّع 125 (حقيقة السيرفر) مش 120.
    const data = store();
    data.products[0]!.price = 12500;
    data.review_queue[0]!.status = 'rejected';
    data.review_queue[0]!.decision_note = 'سيبها زي ما هي';
    data.review_queue[0]!.before_snapshot = JSON.stringify({
      items: [{ product_id: 'p1', name: 'فراخ', unit: 'kg', price: 12500 }],
    });

    await settleReviewDecisions({ db: fakeDb(data) });

    expect(data.products[0]?.price).toBe(12500);
    expect(data.pending_ops[0]?.status).toBe('rejected');
  });

  it('صف مراجعة من غير لقطة سيرفر بيرجع للقطة الجهاز (السلوك القديم)', async () => {
    const data = store();
    data.review_queue[0]!.status = 'rejected';
    data.review_queue[0]!.before_snapshot = null;

    await settleReviewDecisions({ db: fakeDb(data) });

    expect(data.products[0]?.price).toBe(12000);
  });

  it('صف مستبدَل لسه معلّق ما بيتقفلش done قبل ما البديلة تتحسم', async () => {
    // قفله done هنا كان بيضيّع قرار الرفض ويحلّ قفل الفاتورة والبديلة معلّقة
    // (مراجعة ميوز، جولة 4 عالي-3).
    const data = store();
    data.review_queue[0]!.status = 'pending';
    data.review_queue[0]!.state = 'superseded';

    const result = await settleReviewDecisions({ db: fakeDb(data) });

    expect(result).toEqual({ approved: 0, rejected: 0 });
    expect(data.pending_ops[0]?.status).toBe('review');
    expect(listFailedUploads()).toHaveLength(0);
  });

  it('صف مستبدَل محسوم بالرفض بيقفل العملية بسبب مفهوم مش بمعرّف خام', async () => {
    // السيرفر بيقفل الأصلية بنوتة `superseded_by:<uuid>`؛ عرضها كما هي كان
    // بيوري للكاشير uuid في «فشل رفعه» (مراجعة ميوز، جولة 3 عالي-2).
    const data = store();
    data.review_queue[0]!.status = 'rejected';
    data.review_queue[0]!.state = 'superseded';
    data.review_queue[0]!.decision_note = 'superseded_by:9f1c2b7e-0000-4000-8000-000000000001';

    const result = await settleReviewDecisions({ db: fakeDb(data) });

    expect(result).toEqual({ approved: 0, rejected: 1 });
    expect(data.pending_ops[0]?.status).toBe('rejected');
    expect(listFailedUploads()[0]?.message).toBe('superseded');
  });

  it('صف مستبدَل محسوم بالموافقة بيقفل العملية done', async () => {
    const data = store();
    data.review_queue[0]!.status = 'approved';
    data.review_queue[0]!.state = 'superseded';

    const result = await settleReviewDecisions({ db: fakeDb(data) });

    expect(result).toEqual({ approved: 1, rejected: 0 });
    expect(data.pending_ops[0]?.status).toBe('done');
  });

  it('لقطة قديمة ما بتمسحش سعر أحدث نزل بالمزامنة بعد المراجعة', async () => {
    // المالك غيّر السعر على اللابتوب بعد ما العملية دخلت المراجعة: المحلي 130،
    // واللقطة 125. الرفض ما يرجعش 125 (مراجعة ميوز، عالي-2).
    const data = store();
    data.products[0]!.price = 13000;
    data.review_queue[0]!.status = 'rejected';
    data.review_queue[0]!.before_snapshot = JSON.stringify({
      items: [{ product_id: 'p1', name: 'فراخ', unit: 'kg', price: 12500 }],
    });

    await settleReviewDecisions({ db: fakeDb(data) });

    expect(data.products[0]?.price).toBe(13000);
    expect(data.pending_ops[0]?.status).toBe('rejected');
  });
});

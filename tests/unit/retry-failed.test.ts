import { beforeEach, describe, expect, it } from 'vitest';
import { recordFailedUpload, listFailedUploads } from '../../src/data/failed-uploads';
import { retryFailed, type RetryDb } from '../../src/data/repos/failed-uploads';
import { submitOp } from '../../src/data/write-gate';
import { drainPendingOps, requestDrain } from '../../src/data/ops-upload';
import { clearQueueDirty } from '../../src/data/repos/pending-ops';
import { fakeDb as queueDb, products, type FakeStore } from './fake-queue-db';

function fakeDb(options: { exists: boolean; rowsAffected?: number }) {
  const calls: { sql: string; params: unknown[] }[] = [];
  const db: RetryDb = {
    async writeTransaction<T>(work: Parameters<RetryDb['writeTransaction']>[0] & object) {
      return (work as unknown as (tx: unknown) => Promise<T>)({
        async getOptional() {
          return options.exists ? { id: 'row-1' } : null;
        },
        async execute(sql: string, params: unknown[]) {
          calls.push({ sql, params });
          return { rowsAffected: options.rowsAffected ?? 1 };
        },
      });
    },
  };
  return { db, calls };
}

const entry = {
  op: 'PATCH',
  table: 'poc_notes',
  rowId: 'row-1',
  data: { body: 'x' },
  message: 'boom',
  attempts: 5,
};

describe('إعادة محاولة صف فاشل', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('الصف موجود وrowsAffected صفر: بنعتبرها نجحت ونمسح الإدخال', async () => {
    recordFailedUpload(entry);
    const { db, calls } = fakeDb({ exists: true, rowsAffected: 0 });
    await retryFailed({ ...entry, key: 'poc_notes:row-1:PATCH', at: '' }, { db });
    expect(calls).toHaveLength(1);
    expect(calls[0]?.sql.startsWith('UPDATE')).toBe(true);
    expect(listFailedUploads()).toHaveLength(0);
  });

  it('الصف مش موجود مع PATCH: بترمي والإدخال بيفضل', async () => {
    recordFailedUpload(entry);
    const { db, calls } = fakeDb({ exists: false });
    await expect(
      retryFailed({ ...entry, key: 'poc_notes:row-1:PATCH', at: '' }, { db }),
    ).rejects.toThrow('retry-row-missing');
    expect(calls).toHaveLength(0);
    expect(listFailedUploads()).toHaveLength(1);
  });

  it('PUT بيبني INSERT OR REPLACE وبيتأكد إن الصف اتكتب', async () => {
    recordFailedUpload({ ...entry, op: 'PUT' });
    const { db, calls } = fakeDb({ exists: true, rowsAffected: 0 });
    await retryFailed({ ...entry, op: 'PUT', key: 'poc_notes:row-1:PUT', at: '' }, { db });
    expect(calls[0]?.sql.startsWith('INSERT OR REPLACE')).toBe(true);
    expect(listFailedUploads()).toHaveLength(0);
  });

  it('حمولة فاضية: بترمي ومفيش حذف صامت', async () => {
    recordFailedUpload({ ...entry, data: {} });
    const { db, calls } = fakeDb({ exists: true });
    await expect(
      retryFailed({ ...entry, data: {}, key: 'poc_notes:row-1:PATCH', at: '' }, { db }),
    ).rejects.toThrow('retry-empty-payload');
    expect(calls).toHaveLength(0);
    expect(listFailedUploads()).toHaveLength(1);
  });

  it('«حاول تاني» بيصفّر المحاولات فالعملية بتترفع فعلاً', async () => {
    localStorage.clear();
    const store: FakeStore = { products: products.map((row) => ({ ...row })) };
    const db = queueDb(store);
    await submitOp(
      'set_prices',
      { items: [{ product_id: 'p1', price: 13000, base_price: 12000 }] },
      { db, nudge: () => undefined },
    );
    const queued = db.store.pending_ops?.[0] as Record<string, unknown>;
    queued.attempts = 5;
    await drainPendingOps({ db, call: async () => ({ data: { status: 'applied' } }) });
    expect(db.store.pending_ops?.[0]?.status).toBe('failed');

    const entry = listFailedUploads()[0];
    const sent: Record<string, unknown>[] = [];
    await retryFailed(entry!, {
      // الطابور أوسع من واجهة إعادة المحاولة؛ الكاست هنا شكلي زي باقي الاختبارات.
      db: db as unknown as RetryDb,
      nudge: () => {
        void requestDrain({
          db,
          call: async (payload: Record<string, unknown>) => {
            sent.push(payload);
            return { data: { status: 'applied' } };
          },
        });
      },
    });

    await expect.poll(() => sent.length).toBe(1);
    expect(db.store.pending_ops?.[0]?.status).toBe('done');
    expect(db.store.pending_ops?.[0]?.attempts).toBe(0);
    clearQueueDirty();
  });
});

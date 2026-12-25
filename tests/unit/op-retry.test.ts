import { beforeEach, describe, expect, it } from 'vitest';
import { submitOp } from '../../src/data/write-gate';
import { drainPendingOps } from '../../src/data/ops-upload';
import { listFailed, retryFailed, type RetryDb } from '../../src/data/repos/failed-uploads';
import { recordFailedUpload } from '../../src/data/failed-uploads';
import { fakeDb, products, type FakeStore } from './fake-queue-db';

/**
 * «حاول تاني» بعد رفض السيرفر (مراجعة جيمناي المتكيف، 24 ديسمبر — مانع 2).
 *
 * السيرفر بيسجّل `op_id` في `applied_ops` قبل التحقق، فالرفض بيسجّله `rejected`
 * وبيرجع `already_rejected` لأي إعادة بنفس المعرّف. يعني المحاولة التانية كانت
 * بتتبعت وترجع مرفوضة من غير ما تتنفّذ أبدًا — الزرار مفيش أثر ليه.
 *
 * الإصلاح: الرفض = مفيش حاجة اتكتبت على السيرفر، فالمحاولة الجديدة بتاخد معرّف
 * جديد. والفشل اللي مش عارفين فيه نتيجة السيرفر بيفضل بمعرّفه (منع التنفيذ
 * المزدوج)، والعملية اللي خلصت ما بتترجعش خالص.
 */

function store(): FakeStore {
  return { products: products.map((row) => ({ ...row })) };
}

/** واجهة retryFailed أضيق من واجهة الطابور، والكاست هنا شكلي زي باقي الاختبارات. */
function retryDeps(db: ReturnType<typeof fakeDb>) {
  return { db: db as unknown as RetryDb, nudge: () => undefined };
}

const batch = {
  items: [
    { product_id: 'p1', price: 13000, base_price: 12000 },
    { product_id: 'p2', price: 16000, base_price: 15000 },
  ],
};

describe('إعادة محاولة عملية رفضها السيرفر', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('المحاولة التانية بتاخد op_id جديد وبتوصل السيرفر فعلًا', async () => {
    const db = fakeDb(store());
    const { opId } = await submitOp('set_prices', batch, { db, nudge: () => undefined });

    // السيرفر رفض الدفعة: الصف رجع، والإدخال بقى في «فشل رفعه» بمفتاح العملية.
    await drainPendingOps({
      db,
      call: async () => ({ data: { status: 'rejected', reason: 'bad_price' } }),
    });
    expect(db.store.pending_ops?.[0]?.status).toBe('rejected');
    const failed = listFailed();
    expect(failed).toHaveLength(1);
    expect(failed[0]?.rowId).toBe(opId);

    await retryFailed(failed[0]!, retryDeps(db));

    const rows = db.store.pending_ops ?? [];
    expect(rows).toHaveLength(1);
    const row = rows[0] as Record<string, unknown>;
    expect(row.status).toBe('queued');
    expect(row.attempts).toBe(0);
    expect(row.op_id).not.toBe(opId);
    expect(row.id).toBe(row.op_id);
    const payload = JSON.parse(String(row.payload)) as Record<string, unknown>;
    // الحمولة زي ما هي بنفس القيم، والمعرّف بس هو الجديد.
    expect(payload.op_id).toBe(row.op_id);
    expect(payload.items).toEqual(batch.items);
    expect(payload.performed_at).toBeTypeOf('string');

    // المحاولة الجديدة بتوصل السيرفر بمعرّفها الجديد — مش already_rejected.
    const calls: Record<string, unknown>[] = [];
    const result = await drainPendingOps({
      db,
      call: async (sent) => {
        calls.push(sent);
        return { data: { status: 'applied', op_id: String(sent.op_id), rows: 2 } };
      },
    });
    expect(calls).toHaveLength(1);
    expect(calls[0]?.op_id).toBe(row.op_id);
    expect(result.applied).toBe(1);
    // القيمة المحلية بترجع مع المزامنة، مش من التفريغ نفسه.
    expect(db.store.pending_ops?.[0]?.status).toBe('done');
    expect(listFailed()).toHaveLength(0);
  });

  it('فشل مش معروف النتيجة بيرجع بنفس op_id عشان مايتنفذش مرتين', async () => {
    const db = fakeDb(store());
    const { opId } = await submitOp('set_prices', batch, { db, nudge: () => undefined });

    // 400 من غير كود = رفض دائم من غير ما نعرف إذا السيرفر كتب حاجة.
    await drainPendingOps({
      db,
      call: async () => ({ error: { message: 'gateway' }, status: 400 }),
    });
    expect(db.store.pending_ops?.[0]?.status).toBe('failed');
    const failed = listFailed();
    expect(failed).toHaveLength(1);

    await retryFailed(failed[0]!, retryDeps(db));

    const row = db.store.pending_ops?.[0] as Record<string, unknown>;
    expect(row.status).toBe('queued');
    expect(row.op_id).toBe(opId);
    expect((JSON.parse(String(row.payload)) as Record<string, unknown>).op_id).toBe(opId);
  });

  it('العملية اللي خلصت ما بتترجعش: مفيش تنفيذ مزدوج', async () => {
    const db = fakeDb(store());
    const { opId } = await submitOp('set_prices', batch, { db, nudge: () => undefined });
    await drainPendingOps({
      db,
      call: async () => ({ data: { status: 'applied', op_id: opId, rows: 2 } }),
    });
    expect(db.store.pending_ops?.[0]?.status).toBe('done');

    // إدخال قديم في «فشل رفعه» لنفس العملية (مثلاً قبل ما الرفع ينجح).
    const stale = recordFailedUpload({
      op: 'OP',
      table: 'products',
      rowId: opId,
      data: { kind: 'set_prices', op_id: opId },
      message: 'قديم',
      attempts: 1,
    });
    await expect(retryFailed(stale, retryDeps(db))).rejects.toThrow('op-not-retryable');
    expect(db.store.pending_ops?.[0]?.status).toBe('done');
  });

  it('عملية اتمسحت مع التنظيف بتقول «مش موجودة» مش تنجح بصمت', async () => {
    const db = fakeDb(store());
    const missing = recordFailedUpload({
      op: 'OP',
      table: 'products',
      rowId: 'gone',
      data: { kind: 'set_prices', op_id: 'gone' },
      message: 'قديم',
      attempts: 1,
    });
    await expect(retryFailed(missing, retryDeps(db))).rejects.toThrow('op-not-found');
  });
});

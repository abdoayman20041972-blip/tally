import { beforeEach, describe, expect, it, vi } from 'vitest';
import { submitOp } from '../../src/data/write-gate';
import { drainPendingOps, requestDrain } from '../../src/data/ops-upload';
import { shouldResequence } from '../../src/data/ops/resequence';
import { fakeDb, type FakeStore } from './fake-queue-db';

/**
 * إعادة ترقيم الفاتورة عند تعارض الرقم (المرحلة 3، بند 7): الرفض
 * `receipt_conflict` / `day_seq_conflict` بياخد رقم جديد ويبعت تاني، والفاتورة
 * المفتوحة ما تتمسحش من الجهاز.
 */

function store(): FakeStore {
  return { sales: [] };
}

const OPEN = {
  sale_id: '5c1f0b0a-3f5e-4b1e-9d3c-111111111111',
  receipt_no: 'A1-261226-0001',
  day_seq: 1,
  opened_date: '2026-12-26',
  opened_at: '2026-12-26T09:00:00.000Z',
  device_code: 'A1',
  shop_id: 'shop-1',
  user_id: 'user-1',
};

async function queuedOpenSale(db: ReturnType<typeof fakeDb>) {
  const result = await submitOp('open_sale', OPEN, { db });
  return result.opId;
}

function payloadOf(db: ReturnType<typeof fakeDb>): Record<string, unknown> {
  const row = (db.store.pending_ops ?? [])[0];
  return JSON.parse(String(row?.payload)) as Record<string, unknown>;
}

describe('إعادة ترقيم الفاتورة', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('بس الفتح بيتعاد ترقيمه، ومش أي رفض تاني', () => {
    expect(shouldResequence('open_sale', 'receipt_conflict')).toBe(true);
    expect(shouldResequence('open_sale', 'day_seq_conflict')).toBe(true);
    expect(shouldResequence('open_sale', 'device_not_sale')).toBe(false);
    expect(shouldResequence('add_sale_line', 'receipt_conflict')).toBe(false);
    expect(shouldResequence('open_sale', null)).toBe(false);
  });

  it('تعارض الرقم: رقم جديد، نفس الفاتورة، والرفض ما بيمسحش الفاتورة', async () => {
    const db = fakeDb(store());
    const opId = await queuedOpenSale(db);
    const resequence = vi.fn(async () => ({
      ...payloadOf(db),
      receipt_no: 'A1-261226-0002',
      day_seq: 2,
    }));
    const call = vi
      .fn()
      .mockResolvedValueOnce({
        data: { status: 'rejected', reason: 'receipt_conflict', op_id: opId },
        status: 200,
      })
      .mockResolvedValueOnce({
        data: { status: 'applied', op_id: opId, current: null },
        status: 200,
      });

    // الجولة التانية بتبعتها بالرقم الجديد: `requestDrain` بيكمّل لحد ما الطابور يفضى.
    const result = await requestDrain({ db, call, resequence });

    expect(resequence).toHaveBeenCalledTimes(1);
    expect(result.resequenced).toBe(1);
    expect(result.rejected).toBe(0);
    expect(result.applied).toBe(1);
    // النداء التاني اتبعت بالرقم الجديد، ونفس معرّف الفاتورة.
    const second = call.mock.calls[1]?.[0] as Record<string, unknown>;
    expect(second.receipt_no).toBe('A1-261226-0002');
    expect(second.day_seq).toBe(2);
    expect(second.sale_id).toBe(OPEN.sale_id);
    // الصف المحلي فضل موجود: الفاتورة ما اتمسحتش.
    expect(db.store.sales).toHaveLength(1);
    expect((db.store.pending_ops ?? [])[0]?.status).toBe('done');
  });

  it('تعارض التسلسل اليومي بيمشي بنفس الطريق', async () => {
    const db = fakeDb(store());
    const opId = await queuedOpenSale(db);
    const resequence = vi.fn(async () => ({
      ...payloadOf(db),
      receipt_no: 'A1-261226-0003',
      day_seq: 3,
    }));
    const call = vi
      .fn()
      .mockResolvedValueOnce({
        data: { status: 'rejected', reason: 'day_seq_conflict', op_id: opId },
        status: 200,
      })
      .mockResolvedValueOnce({ data: { status: 'applied', op_id: opId }, status: 200 });

    const result = await requestDrain({ db, call, resequence });

    expect(result.resequenced).toBe(1);
    expect(result.applied).toBe(1);
    expect(db.store.sales).toHaveLength(1);
  });

  it('تعارض مستحيل الحل بيرجع للرفض العادي بدل ما يلف للأبد', async () => {
    const db = fakeDb(store());
    const opId = await queuedOpenSale(db);
    // إعادة الترقيم بتفشل (حمولة ناقصة): نفس مسار الرفض القديم.
    const resequence = vi.fn(async () => null);
    const call = vi.fn(async () => ({
      data: { status: 'rejected', reason: 'receipt_conflict', op_id: opId },
      status: 200,
    }));

    const result = await drainPendingOps({ db, call, resequence });

    expect(result.resequenced).toBe(0);
    expect(result.rejected).toBe(1);
    expect(resequence).toHaveBeenCalledTimes(1);
    expect((db.store.pending_ops ?? [])[0]?.status).toBe('rejected');
    // الرفض بيمسح الصف المتفائل زي قبل كده.
    expect(db.store.sales).toHaveLength(0);
  });

  it('محاولات إعادة الترقيم ليها سقف: بعدها العملية بتفشل نهائيًا', async () => {
    const db = fakeDb(store());
    const opId = await queuedOpenSale(db);
    let seq = 1;
    const resequence = vi.fn(async () => {
      seq += 1;
      return { ...payloadOf(db), receipt_no: `A1-261226-000${seq}`, day_seq: seq };
    });
    const call = vi.fn(async () => ({
      data: { status: 'rejected', reason: 'receipt_conflict', op_id: opId },
      status: 200,
    }));

    for (let pass = 0; pass < 6; pass += 1) {
      await drainPendingOps({ db, call, resequence });
    }

    const row = (db.store.pending_ops ?? [])[0];
    expect(row?.status).toBe('failed');
    expect(resequence.mock.calls.length).toBeLessThanOrEqual(5);
  });
});

import { beforeEach, describe, expect, it } from 'vitest';
import { drainPendingOps } from '../../src/data/ops-upload';
import { clearQueueDirty } from '../../src/data/repos/pending-ops';
import { deleteCustomer, listDeletableCustomerIds } from '../../src/data/repos/customers';
import { fakeDb, type FakeStore } from './fake-queue-db';

/**
 * حذف عميل بلا حركة (0092).
 *
 * النوع ده هو الوحيد اللي بيمسح صف نهائيًا، فالمهم هنا حاجتين: الحمولة مفتاحها
 * `customer_id` وبس، والرفض من السيرفر بيرجّع الصف زي ما كان — الحذف المحلي
 * المتفائل من غير رجوع كان هيسيب العميل غايب عن الشاشة والسيرفر لسه شايفه.
 */

function store(): FakeStore {
  return {
    customers: [
      {
        id: 'c1',
        shop_id: 's1',
        name: 'عم صابر',
        phone: '01000000000',
        note: null,
        credit_limit: null,
        active: 1,
        created_at: '2026-12-01T10:00:00.000Z',
        created_by: 'u1',
      },
      {
        id: 'c2',
        shop_id: 's1',
        name: 'عليه فاتورة',
        phone: null,
        note: null,
        credit_limit: null,
        active: 1,
      },
    ],
    sales: [{ id: 'sale1', shop_id: 's1', customer_id: 'c2' }],
    customer_ledger: [],
  };
}

function lastOp(db: ReturnType<typeof fakeDb>): Record<string, unknown> {
  const queue = db.store.pending_ops ?? [];
  expect(queue).toHaveLength(1);
  return queue[0] as Record<string, unknown>;
}

describe('حذف عميل', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('الحذف بيدخل البوابة بعملية delete_customer وبيمسح الصف محليًا', async () => {
    const db = fakeDb(store());
    const opId = await deleteCustomer('c1', { db, nudge: () => undefined });

    const op = lastOp(db);
    expect(op.kind).toBe('delete_customer');
    expect(op.op_id).toBe(opId);
    expect(JSON.parse(String(op.targets))).toEqual([{ table: 'customers', id: 'c1' }]);
    const payload = JSON.parse(String(op.payload)) as Record<string, unknown>;
    expect(payload).toEqual({
      kind: 'delete_customer',
      op_id: opId,
      performed_at: expect.any(String),
      customer_id: 'c1',
    });
    // الصف المتفائل: العميل اختفى من القاعدة المحلية في نفس المعاملة.
    expect((db.store.customers ?? []).find((row) => row.id === 'c1')).toBeUndefined();
    expect((db.store.customers ?? []).find((row) => row.id === 'c2')).toBeTruthy();
  });

  it('رفض السيرفر بيرجّع العميل بكل أعمدة اللقطة', async () => {
    const db = fakeDb(store());
    await deleteCustomer('c1', { db, nudge: () => undefined });
    expect((db.store.customers ?? []).some((row) => row.id === 'c1')).toBe(false);

    const result = await drainPendingOps({
      db,
      call: async () => ({ data: { status: 'rejected', reason: 'customer_has_activity' } }),
    });

    expect(result.rejected).toBe(1);
    const back = (db.store.customers ?? []).find((row) => row.id === 'c1');
    expect(back).toMatchObject({
      id: 'c1',
      shop_id: 's1',
      name: 'عم صابر',
      phone: '01000000000',
      active: 1,
    });
    clearQueueDirty();
  });

  it('قايمة اللي ينفع يتحذفوا بتستثني أي عميل عليه فاتورة أو قيد', async () => {
    const db = fakeDb(store());
    db.store.customer_ledger = [{ id: 'l1', shop_id: 's1', customer_id: 'c1', amount: 5000 }];
    const ids = await listDeletableCustomerIds('s1', db);
    expect(ids).toEqual([]);

    db.store.customer_ledger = [];
    db.store.sales = [];
    expect(await listDeletableCustomerIds('s1', db)).toEqual(['c1', 'c2']);
  });
});

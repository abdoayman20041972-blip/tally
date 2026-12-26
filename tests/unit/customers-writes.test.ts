import { beforeEach, describe, expect, it } from 'vitest';
import { fakeDb, type FakeStore } from './fake-queue-db';
import {
  createCustomer,
  setCreditLimit,
  setCustomerActive,
  updateCustomer,
} from '../../src/data/repos/customers';
import { cancelOpeningBalance, recordOpeningBalance } from '../../src/data/repos/customer-opening';

/**
 * كتابات شاشة العملاء (بند 8) كلها من البوابة: عملية واحدة لكل فعل، والحمولة
 * بمفاتيح عقد 0031 بالحرف. `null` و`0` في حد الدين بيتحفظوا مختلفين، والقيد
 * الافتتاحي بيقبل السالب (له) ويرفض الصفر.
 */

function store(): FakeStore {
  return {
    customers: [
      { id: 'c1', name: 'عم صابر', phone: null, note: null, credit_limit: null, active: 1 },
    ],
  };
}

function lastOp(db: ReturnType<typeof fakeDb>): Record<string, unknown> {
  const queue = db.store.pending_ops ?? [];
  expect(queue).toHaveLength(1);
  return queue[0] as Record<string, unknown>;
}

function payloadOf(op: Record<string, unknown>): Record<string, unknown> {
  return JSON.parse(String(op.payload)) as Record<string, unknown>;
}

describe('كتابات العملاء', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('إضافة عميل: صف محلي بمعرّف العملية، ومن غير credit_limit في الحمولة', async () => {
    const db = fakeDb(store());
    const customerId = await createCustomer(
      { name: 'حسن', phone: '01001234567', note: 'الشارع' },
      { db, nudge: () => undefined },
    );
    const op = lastOp(db);
    expect(op.kind).toBe('create_customer');
    expect(op.op_id).toBe(customerId);
    // العميل بمعرّف العملية: الصف المتفائل هو نفسه اللي بينزل من المزامنة (0074).
    expect(JSON.parse(String(op.targets))).toEqual([{ table: 'customers', id: customerId }]);
    const local = (db.store.customers ?? []).find((row) => row.id === customerId);
    expect(local).toMatchObject({ name: 'حسن', phone: '01001234567', active: 1 });
    const payload = payloadOf(op);
    expect(payload).toEqual({
      kind: 'create_customer',
      op_id: customerId,
      performed_at: expect.any(String),
      name: 'حسن',
      phone: '01001234567',
      note: 'الشارع',
    });
    expect('credit_limit' in payload).toBe(false);
  });

  it('تعديل عميل: المفتاح اللي قيمته null معناه «امسحها» وبيتبعت', async () => {
    const db = fakeDb(store());
    await updateCustomer('c1', { name: 'حسن', phone: null }, { db, nudge: () => undefined });
    const payload = payloadOf(lastOp(db));
    expect(payload.customer_id).toBe('c1');
    expect(payload.name).toBe('حسن');
    expect('phone' in payload).toBe(true);
    expect(payload.phone).toBeNull();
    expect('note' in payload).toBe(false);
  });

  it('حد الدين: null و0 بيتحفظوا مختلفين مع base_credit_limit', async () => {
    const db = fakeDb(store());
    await setCreditLimit('c1', null, 0, { db, nudge: () => undefined });
    const payload = payloadOf(lastOp(db));
    expect(payload.credit_limit).toBeNull();
    expect(payload.base_credit_limit).toBe(0);
    expect('credit_limit' in payload).toBe(true);
  });

  it('حد الدين: الكتابة المتفائلة بتحط الرقم محليًا', async () => {
    const db = fakeDb(store());
    await setCreditLimit('c1', 50000, null, { db, nudge: () => undefined });
    expect(db.store.customers?.[0]?.credit_limit).toBe(50000);
    const op = lastOp(db);
    expect(JSON.parse(String(op.before_json))).toHaveProperty('customers');
  });

  it('إيقاف العميل: set_customer_active بقيمة منطقية', async () => {
    const db = fakeDb(store());
    await setCustomerActive('c1', false, { db, nudge: () => undefined });
    const payload = payloadOf(lastOp(db));
    expect(payload.kind).toBe('set_customer_active');
    expect(payload.active).toBe(false);
    expect(db.store.customers?.[0]?.active).toBe(0);
  });

  it('رصيد افتتاحي: السالب (له) مقبول والصفر مرفوض قبل أي كتابة', async () => {
    const db = fakeDb(store());
    await recordOpeningBalance(
      { customerId: 'c1', amount: -25000, businessDate: '2026-12-24' },
      { db, nudge: () => undefined },
    );
    const payload = payloadOf(lastOp(db));
    expect(payload.amount).toBe(-25000);
    expect(payload.business_date).toBe('2026-12-24');

    const empty = fakeDb(store());
    await expect(
      recordOpeningBalance(
        { customerId: 'c1', amount: 0, businessDate: '2026-12-24' },
        { db: empty, nudge: () => undefined },
      ),
    ).rejects.toThrow('bad-values');
    expect(empty.store.pending_ops ?? []).toHaveLength(0);
  });

  it('تعديل عميل بـcredit_limit بيترفض في البوابة (النوع ليه عملية لوحده)', async () => {
    const db = fakeDb(store());
    await expect(
      updateCustomer('c1', { credit_limit: 1000 } as unknown as { name?: string }, {
        db,
        nudge: () => undefined,
      }),
    ).rejects.toThrow('bad-values');
    expect(db.store.pending_ops ?? []).toHaveLength(0);
  });
});

describe('إلغاء الرصيد الافتتاحي', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('حمولة بس: customer_id من غير صف محلي ولا لمس للدفتر', async () => {
    const db = fakeDb({
      ...store(),
      customer_ledger: [
        { id: 'l1', shop_id: 's1', customer_id: 'c1', amount: 25000, reason: 'opening_balance' },
      ],
    });
    const opId = await cancelOpeningBalance(
      { customerId: 'c1', ledgerId: 'l1' },
      { db, nudge: () => undefined },
    );

    const op = lastOp(db);
    expect(op.kind).toBe('cancel_opening_balance');
    expect(op.op_id).toBe(opId);
    // مفيش قيمة متفائلة: القيد بيتشال على السيرفر وبينزل بالحذف مع المزامنة.
    expect(op.targets).toBe('[]');
    expect(op.before_json).toBe('{}');
    // مفاتيح العقد بالحرف: `customer_id` وبس زيادة على المفاتيح الثلاثة العامة.
    expect(Object.keys(payloadOf(op)).sort()).toEqual([
      'customer_id',
      'kind',
      'ledger_id',
      'op_id',
      'performed_at',
    ]);
    expect(payloadOf(op).customer_id).toBe('c1');
    // القيد اللي المالك شافه بعينه، مش «أي قيد افتتاحي موجود وقت الرفع».
    expect(payloadOf(op).ledger_id).toBe('l1');
    // الدفتر المحلي زي ما هو لحد ما السيرفر ينفّذ.
    expect(db.store.customer_ledger).toHaveLength(1);
  });

  it('بدون معرّف عميل العملية ما بتتسجلش أصلاً', async () => {
    const db = fakeDb(store());
    await expect(
      cancelOpeningBalance({ customerId: '', ledgerId: 'l1' }, { db, nudge: () => undefined }),
    ).rejects.toThrow(/bad-values:cancel_opening_balance/);
    await expect(
      cancelOpeningBalance({ customerId: 'c1', ledgerId: '' }, { db, nudge: () => undefined }),
    ).rejects.toThrow(/bad-values:cancel_opening_balance/);
    expect(db.store.pending_ops ?? []).toHaveLength(0);
  });
});

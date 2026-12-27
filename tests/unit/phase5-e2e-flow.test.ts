import { beforeEach, describe, expect, it } from 'vitest';
import { submitOp } from '../../src/data/write-gate';
import { drainPendingOps } from '../../src/data/ops-upload';
import { countQueued } from '../../src/data/repos/pending-ops';
import { failedUploadCount, clearFailedUploads } from '../../src/data/failed-uploads';
import { fakeDb } from './fake-queue-db';

/**
 * مصفوفة اختبارات المرحلة 5، صف e2e (بند 4):
 * «مورد جديد ← شراء ← دفعة أوفلاين ثم رفع؛ رفض شراء وإرجاع القيم».
 *
 * الرحلة بتتمسك على مستوى بيانات التطبيق كله — البوابة الواحدة والطابور
 * والمصالحة — لأن ده اللي بيشتغل أوفلاين فعلًا. الشاشات بتقرأ من نفس الصفوف.
 */

const SUPPLIER_ID = 'c1000000-0000-4000-8000-0000000000aa';
const PURCHASE_ID = 'c2000000-0000-4000-8000-0000000000bb';
const PAYMENT_ID = 'c3000000-0000-4000-8000-0000000000cc';
const SHOP_ID = 'a5555555-5555-4555-8555-555555555555';

function purchase() {
  return {
    purchase_id: PURCHASE_ID,
    supplier_id: SUPPLIER_ID,
    business_date: '2026-12-24',
    heads: null,
    net_grams: null,
    price_per_kg: null,
    total: 171900,
    paid: 0,
    payment_id: null,
    note: null,
  };
}

function payment() {
  return {
    payment_id: PAYMENT_ID,
    supplier_id: SUPPLIER_ID,
    purchase_id: PURCHASE_ID,
    amount: 71900,
    business_date: '2026-12-24',
    note: null,
  };
}

describe('الرحلة كاملة أوفلاين ثم رفع', () => {
  beforeEach(() => {
    localStorage.clear();
    clearFailedUploads();
  });

  it('مورد ← شراء ← دفعة: تلاتتهم بيستنوا أوفلاين، وبعدين بيترفعوا بالترتيب', async () => {
    const db = fakeDb({ suppliers: [] });

    await submitOp(
      'create_supplier',
      { supplier_id: SUPPLIER_ID, shop_id: SHOP_ID, name: 'الجزار', phone: null, note: null },
      { db, nudge: () => undefined },
    );
    await submitOp('record_purchase', purchase(), { db, nudge: () => undefined });
    await submitOp('record_supplier_payment', payment(), { db, nudge: () => undefined });

    // الشبكة وقعت: التفريغ بيرمي استثناء مؤقت ويسيب التلاتة في الطابور.
    await expect(
      drainPendingOps({
        db,
        call: async () => {
          throw new Error('offline');
        },
      }),
    ).rejects.toThrow();
    expect(await countQueued(db)).toBe(3);

    // رجع النت: نفس الترتيب اللي اتكتبوا بيه، وكلهم applied.
    const order: string[] = [];
    const result = await drainPendingOps({
      db,
      call: async (payload) => {
        order.push(String(payload.kind));
        return { data: { status: 'applied', op_id: String(payload.op_id) }, status: 200 };
      },
    });

    expect(result.applied).toBe(3);
    expect(result.pendingParent).toBe(0);
    expect(order).toEqual(['create_supplier', 'record_purchase', 'record_supplier_payment']);
    expect(await countQueued(db)).toBe(0);
  });

  it('الدفعة اللي بتوصل قبل شرائها بتستنى، والشراء لما ينزل بترفع بعده', async () => {
    const db = fakeDb({});
    await submitOp('record_supplier_payment', payment(), { db, nudge: () => undefined });

    // أول محاولة: السيرفر لسه ما شافش الشراء.
    const first = await drainPendingOps({
      db,
      call: async () => ({ data: { status: 'rejected', reason: 'not_found' }, status: 200 }),
    });
    expect(first.pendingParent).toBe(1);
    expect(await countQueued(db)).toBe(1);
    expect(failedUploadCount()).toBe(0);

    // الشراء نزل، والدفعة اترفعت في الدورة اللي بعدها.
    const second = await drainPendingOps({
      db,
      call: async (payload) => ({
        data: { status: 'applied', op_id: String(payload.op_id) },
        status: 200,
      }),
    });
    expect(second.applied).toBe(1);
    expect(await countQueued(db)).toBe(0);
  });

  it('رفض الشراء: العملية بتتقفل، القيم المحلية ما بتفضلش، والسبب بيظهر', async () => {
    const db = fakeDb({ purchases: [] });
    await submitOp('record_purchase', purchase(), { db, nudge: () => undefined });

    const result = await drainPendingOps({
      db,
      call: async () => ({ data: { status: 'rejected', reason: 'bad_amount' }, status: 200 }),
    });

    expect(result.rejected).toBe(1);
    expect(await countQueued(db)).toBe(0);
    // مفيش صف شراء محلي فضل بعد الرفض (المصالحة شالت اللي اتكتب).
    expect(db.store.purchases ?? []).toHaveLength(0);
    // والسبب مسجّل عشان يظهر في «فشل رفعه».
    expect(failedUploadCount()).toBe(1);
  });
});

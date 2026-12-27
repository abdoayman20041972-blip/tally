import { beforeEach, describe, expect, it } from 'vitest';
import { submitOp } from '../../src/data/write-gate';
import { drainPendingOps } from '../../src/data/ops-upload';
import { countQueued, listQueued } from '../../src/data/repos/pending-ops';
import {
  isPendingParent,
  parentFields,
  pendingParentExpired,
  PENDING_PARENT_TTL_MS,
} from '../../src/data/ops/pending-parent';
import { failedUploadCount, listFailedUploads } from '../../src/data/failed-uploads';
import { fakeDb } from './fake-queue-db';

/**
 * بند 2: الدفعة اللي بتوصل قبل الشراء بتاعها.
 *
 * السيرفر بيرد `not_found` لأن الأب لسه في الطابور. الرفض ده ما بيحوّلش الدفعة
 * لفشل ولا بيرجّع الصف المحلي: العملية بتفضل مستنية، وبتتحاول تاني بعد ما الأب
 * ينزل. وبعد 24 ساعة بتظهر في «فشل رفعه» بدل ما تفضل مستنية في صمت.
 */

const PURCHASE_ID = 'a2000000-0000-4000-8000-0000000000aa';
const SUPPLIER_ID = 'a1000000-0000-4000-8000-0000000000bb';
const PAYMENT_ID = 'a3000000-0000-4000-8000-0000000000cc';

describe('الحقول اللي بتشاور على الأب', () => {
  it('الدفعة المرتبطة بشراء بتعدّد الشراء والمورد', () => {
    const payload = { purchase_id: PURCHASE_ID, supplier_id: SUPPLIER_ID, amount: 500 };
    expect(parentFields('record_supplier_payment', payload)).toEqual([
      'purchase_id',
      'supplier_id',
    ]);
  });

  it('القيمة null مش أب', () => {
    expect(
      parentFields('record_supplier_payment', { purchase_id: null, supplier_id: SUPPLIER_ID }),
    ).toEqual(['supplier_id']);
  });

  it('نوع مالوش أب في الخريطة ما بيتعلّقش', () => {
    expect(parentFields('record_expense', { purchase_id: PURCHASE_ID })).toEqual([]);
    expect(isPendingParent('record_expense', { purchase_id: PURCHASE_ID }, 'not_found')).toBe(
      false,
    );
  });

  it('سبب تاني غير not_found مش تعليق', () => {
    const payload = { supplier_id: SUPPLIER_ID };
    expect(isPendingParent('record_purchase', payload, 'rev_conflict')).toBe(false);
    expect(isPendingParent('record_purchase', payload, 'not_found')).toBe(true);
  });

  it('المهلة 24 ساعة، والتاريخ المش مفهوم بيعتبر منتهي', () => {
    const created = '2026-12-24T10:00:00.000Z';
    const createdMs = Date.parse(created);
    expect(pendingParentExpired(created, createdMs + PENDING_PARENT_TTL_MS - 1)).toBe(false);
    expect(pendingParentExpired(created, createdMs + PENDING_PARENT_TTL_MS)).toBe(true);
    expect(pendingParentExpired('مش تاريخ', createdMs)).toBe(true);
  });
});

describe('الطابور: دفعة قبل شرائها', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  async function queuePayment(db: ReturnType<typeof fakeDb>): Promise<void> {
    await submitOp(
      'record_supplier_payment',
      {
        payment_id: PAYMENT_ID,
        supplier_id: SUPPLIER_ID,
        purchase_id: PURCHASE_ID,
        amount: 71900,
        business_date: '2026-12-24',
        note: null,
      },
      { db, nudge: () => undefined },
    );
  }

  it('not_found على دفعة ليها شراء: بتفضل في الطابور معلّقة، مش مرفوضة', async () => {
    const db = fakeDb({});
    await queuePayment(db);

    const result = await drainPendingOps({
      db,
      call: async (payload) => ({
        data: { status: 'rejected', reason: 'not_found', op_id: String(payload.op_id) },
        status: 200,
      }),
    });

    expect(result.pendingParent).toBe(1);
    expect(result.rejected).toBe(0);
    expect(result.failed).toBe(0);
    // لسه في الطابور، وعلامتها واضحة.
    expect(await countQueued(db)).toBe(1);
    const [op] = await listQueued(db);
    expect(op?.status).toBe('queued');
    expect(op?.lastError).toBe('pending_parent');
    // ولا صف «فشل رفعه» اتكتب: دي مش مشكلة مستخدم.
    expect(failedUploadCount()).toBe(0);
  });

  it('بعد ما الأب ينزل، نفس العملية بتترفع بنفس op_id', async () => {
    const db = fakeDb({});
    await queuePayment(db);

    const sent: string[] = [];
    await drainPendingOps({
      db,
      call: async (payload) => {
        sent.push(String(payload.op_id));
        return { data: { status: 'rejected', reason: 'not_found' }, status: 200 };
      },
    });
    expect(sent).toHaveLength(1);

    const result = await drainPendingOps({
      db,
      call: async (payload) => {
        sent.push(String(payload.op_id));
        return { data: { status: 'applied', op_id: String(payload.op_id) }, status: 200 };
      },
    });

    expect(result.applied).toBe(1);
    expect(result.pendingParent).toBe(0);
    expect(await countQueued(db)).toBe(0);
    // نفس `op_id` في المحاولتين — السيرفر بيمنع التنفيذ المزدوج بيه.
    expect(sent).toHaveLength(2);
    expect(sent[0]).toBe(sent[1]);
    expect(failedUploadCount()).toBe(0);
  });

  it('رفض بسبب تاني (rev_conflict) بيتعامل كرفض عادي', async () => {
    const db = fakeDb({});
    await queuePayment(db);

    const result = await drainPendingOps({
      db,
      call: async () => ({ data: { status: 'rejected', reason: 'rev_conflict' }, status: 200 }),
    });

    expect(result.rejected).toBe(1);
    expect(result.pendingParent).toBe(0);
    expect(await countQueued(db)).toBe(0);
  });

  it('عملية قديمة عدّت 24 ساعة: بترجع رفض وتظهر في «فشل رفعه»', async () => {
    const db = fakeDb({});
    await queuePayment(db);
    // بنقدّم تاريخ الإنشاء بدل ما نستنى يوم.
    for (const row of db.store.pending_ops ?? []) {
      row.created_at = new Date(Date.now() - PENDING_PARENT_TTL_MS - 1000).toISOString();
    }

    const result = await drainPendingOps({
      db,
      call: async () => ({ data: { status: 'rejected', reason: 'not_found' }, status: 200 }),
    });

    expect(result.rejected).toBe(1);
    expect(result.pendingParent).toBe(0);
    expect(await countQueued(db)).toBe(0);
    // التنبيه: العملية بقت في «فشل رفعه» بسبب not_found.
    expect(failedUploadCount()).toBeGreaterThan(0);
    expect(listFailedUploads()[0]?.message).toBe('pending_parent_expired');
  });
});

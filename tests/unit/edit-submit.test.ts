import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SaleBaseSnapshotWire } from '../../src/domain/edit';

/**
 * حمولة التعديل (بند 1 و2): التسوية بتتبني من الفائض الفعلي قبل الإرسال.
 *
 * الباج اللي الاختبارات دي بتحرسه: حوار التعديل بيخفي حقل الرد لما الفائض
 * يبقى صفر، لكن `settle`/`refundText` بيفضلوا في حالة الشاشة. تعديل سليم بعد
 * كده كان بيتبعت بـ`settle='refund'` ومبلغ رد قديم، والسيرفر يرفضه كله
 * `refund_exceeds_surplus` — رفض لعملية مفيهاش رد أصلًا.
 */

const { submitOp } = vi.hoisted(() => ({ submitOp: vi.fn(async () => ({ status: 'applied' })) }));

vi.mock('../../src/data/write-gate', () => ({ submitOp }));

import { submitEdit } from '../../src/features/sale/edit-submit';

const snapshot: SaleBaseSnapshotWire = {
  rev: 3,
  total: 12000,
  paid_cash: 8000,
  on_credit: 4000,
  customer_id: 'c1',
  lines_digest: 'e0c8e7726f6eb41a8c24e5f2b05348a9',
};

function base(overrides: Partial<Parameters<typeof submitEdit>[0]> = {}) {
  return {
    saleId: 's1',
    snapshot,
    customerOnly: false,
    lines: [
      {
        lineId: 'l1',
        productId: 'p1',
        qty: 1000,
        price: 12000,
        originalPrice: 12000,
        unit: 'kg' as const,
        removed: false,
      },
    ],
    total: 12000,
    paidCash: 8000,
    onCredit: 4000,
    customerId: 'c1',
    settle: 'credit' as const,
    refundText: '',
    surplus: 0,
    ...overrides,
  };
}

function lastPayload(): Record<string, unknown> {
  expect(submitOp).toHaveBeenCalledTimes(1);
  const call = submitOp.mock.calls[0] as unknown as [string, Record<string, unknown>];
  return call[1];
}

describe('حمولة التعديل والتسوية', () => {
  beforeEach(() => {
    submitOp.mockClear();
  });

  it('فائض صفر + اختيار refund قديم ⇒ credit وبلا رد', async () => {
    await submitEdit(base({ settle: 'refund', refundText: '40', surplus: 0 }));
    const payload = lastPayload();
    expect(payload.settle).toBe('credit');
    expect(payload.refundAmount).toBe(0);
  });

  it('فائض 40 ورد 40 ⇒ refund كامل', async () => {
    await submitEdit(base({ settle: 'refund', refundText: '40', surplus: 4000 }));
    const payload = lastPayload();
    expect(payload.settle).toBe('refund');
    expect(payload.refundAmount).toBe(4000);
  });

  it('رد أكبر من الفائض ⇒ رفض محلي قبل الإرسال، ومفيش عملية', async () => {
    await expect(
      submitEdit(base({ settle: 'refund', refundText: '90', surplus: 4000 })),
    ).rejects.toThrow('refund_exceeds_surplus');
    expect(submitOp).not.toHaveBeenCalled();
  });

  it('refund بلا مبلغ ⇒ رفض محلي، مش bad_payload من السيرفر', async () => {
    await expect(
      submitEdit(base({ settle: 'refund', refundText: '', surplus: 4000 })),
    ).rejects.toThrow('refund_required');
    expect(submitOp).not.toHaveBeenCalled();
  });

  it('change_customer بيمشي بنفس الحارس', async () => {
    await submitEdit(
      base({
        customerOnly: true,
        customerId: 'c2',
        settle: 'refund',
        refundText: '40',
        surplus: 0,
      }),
    );
    expect(submitOp).toHaveBeenCalledTimes(1);
    const call = submitOp.mock.calls[0] as unknown as [string, Record<string, unknown>];
    expect(call[0]).toBe('change_customer');
    expect(call[1].settle).toBe('credit');
    expect(call[1].refundAmount).toBe(0);
  });
});

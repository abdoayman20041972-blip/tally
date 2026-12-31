/** حمولة التسوية على السلك (القسم 2 من الخطة، بند 1). اتفرزت من `edit.ts`
 * عشان سقف الـ300 سطر (tests/unit/rules.test.ts). */
import type { Settle } from './edit';

/** مشكلة تسوية محلية: الحمولة ما تتبعتش، والرسالة بتتعرض قبل الإرسال. */
export type SettleProblem = 'refund_required' | 'refund_exceeds_surplus';

export interface SettleWire {
  settle: Settle;
  /** المبلغ اللي بيتبعت في `refund_amount`. */
  refund: number;
  problem?: SettleProblem;
}

/**
 * حمولة التسوية النهائية (القسم 2، بند 1): السيرفر بيفحص إن الفائض مش صفر
 * وإن `refund_amount` موجب وما يعديش الفائض (0076). الحارس ده بيمنع إرسال
 * اختيار قديم من الشاشة بعد ما الفائض يختفي: حوار التعديل بيخفي حقل الرد لما
 * الفائض يبقى صفر، لكن الحالة (`settle`/`refundText`) بتفضل زي ما هي — فكان
 * تعديل سليم بيتبعت بـ`settle='refund'` وبيترفض `refund_exceeds_surplus`.
 */
export function settleWire(settle: Settle, refundAmount: number, surplus: number): SettleWire {
  const cap = Math.max(0, surplus);
  if (cap === 0) return { settle: 'credit', refund: 0 };
  if (settle !== 'refund') return { settle: 'credit', refund: 0 };
  if (!Number.isFinite(refundAmount) || refundAmount <= 0) {
    return { settle: 'refund', refund: 0, problem: 'refund_required' };
  }
  if (refundAmount > cap) {
    return { settle: 'refund', refund: 0, problem: 'refund_exceeds_surplus' };
  }
  return { settle: 'refund', refund: refundAmount };
}

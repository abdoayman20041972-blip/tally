/**
 * مصير العملية اللي السيرفر رفضها — مقسومة من `ops-upload` عشان الملف يفضل
 * تحت حد الـ300 سطر.
 *
 * تلات مخرجات، بالترتيب:
 * - `pending_parent`: الأب (شراء/مورد) لسه ما اترفعش — العملية بتفضل في الطابور
 *   ومحاولة تانية بعد ما الأب ينزل، وبعد 24 ساعة بترجع رفض عادي بكود
 *   `pending_parent_expired` بدل `not_found`.
 * - `resequenced`: تعارض رقم فاتورة — رقم جديد ونفس العملية بدل ما تتمسح محليًا.
 * - `rejected`: رفض نهائي، ومعاه لقطة أسطر السيرفر لو الرفض `lines_diverged`.
 */
import type { PendingOp, QueueDb } from '../repos/pending-ops';
import { markOp } from '../repos/pending-ops';
import { PENDING_PARENT_REASON, isPendingParent, pendingParentExpired } from './pending-parent';
import { resequenceInQueue } from './resequence';
import { settle } from './settle';
import type { ApplyReply } from './types';

export interface RejectResult {
  outcome: 'pending_parent' | 'resequenced' | 'rejected';
  /** الكود اللي بيتسجل: `pending_parent_expired` لو الأب عدّى 24 ساعة. */
  reason: string;
}

export interface RejectDeps {
  db: QueueDb;
  resequence?: (op: PendingOp) => Promise<Record<string, unknown> | null>;
}

export async function rejectOp(
  deps: RejectDeps,
  op: PendingOp,
  reply: { data?: unknown },
  reason: string,
  now: number = Date.now(),
): Promise<RejectResult> {
  const pendingParent = isPendingParent(op.kind, op.payload, reason);
  if (pendingParent && !pendingParentExpired(op.createdAt, now)) {
    await markOp(deps.db, op.opId, 'queued', 'pending_parent');
    return { outcome: 'pending_parent', reason: 'pending_parent' };
  }
  const expiredParent = pendingParent && pendingParentExpired(op.createdAt, now);
  // بعد 24 ساعة الكود بيبقى `pending_parent_expired` مش `not_found`: الشاشة
  // بتعرض القرارين اللي الخطة بتطلبهم (دفعة غير مربوطة، أو ربط بشراء).
  const settledReason = expiredParent ? PENDING_PARENT_REASON : reason;

  if (deps.resequence && (await resequenceInQueue(deps.db, op, settledReason, deps.resequence))) {
    return { outcome: 'resequenced', reason: settledReason };
  }

  // رفض `lines_diverged` بيرجّع لقطة أسطر السيرفر — بتتطبق على الجهاز.
  const rejectedReply = (reply.data ?? {}) as ApplyReply;
  await settle(
    deps.db,
    op,
    'rejected',
    settledReason,
    rejectedReply.current ?? null,
    rejectedReply.lines ?? null,
  );
  return { outcome: 'rejected', reason: settledReason };
}

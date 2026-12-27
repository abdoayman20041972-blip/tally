/**
 * نتيجة العملية الواحدة في الطابور: صف «فشل رفعه» ومصالحة الصفوف في معاملة
 * واحدة. مقسومة من `ops-upload` عشان الملف يفضل تحت حد الـ300 سطر.
 */
import { recordFailedUpload } from '../failed-uploads';
import { markUploadProblem } from '../sync-signal';
import { recordSyncIssue } from '../sync-errors';
import { reconcileOp } from './reconcile';
import { markOp, type PendingOp, type QueueDb, type QueueTx } from '../repos/pending-ops';
import type { ApplyReply } from './types';

/** صف «فشل رفعه» للعملية: مفتاحه `op_id`، والسبب كود الرفض. */
export function recordOpFailure(op: PendingOp, message: string, attempts: number): void {
  const first = op.targets[0];
  recordFailedUpload({
    op: 'OP',
    table: first?.table ?? 'pending_ops',
    rowId: op.opId,
    data: { kind: op.kind, op_id: op.opId },
    message,
    attempts,
  });
  recordSyncIssue(`${op.kind} ${op.opId}: ${message}`);
  markUploadProblem();
}

/** المصالحة وحالة العملية في معاملة واحدة: مفيش صف رجع من غير ما يتعلم. */
export async function settle(
  db: QueueDb,
  op: PendingOp,
  status: 'done' | 'rejected' | 'review' | 'failed',
  reason: string,
  current: Record<string, unknown> | null,
  lines: ApplyReply['lines'] = null,
): Promise<void> {
  await db.writeTransaction(async (tx: QueueTx) => {
    if (status !== 'done') await reconcileOp(tx, op, current, lines);
    await markOp(tx, op.opId, status, reason || null);
  });
}

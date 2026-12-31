/**
 * إعادة ترقيم الفاتورة المفتوحة عند تعارض الرقم (المرحلة 3، بند 7).
 *
 * الفاتورة بتاخد رقمها وقت الفتح من عداد الجهاز، وده محلي بحت: جهازين على نفس
 * المحل، أو جهاز اتمسح تخزينه، بيوصلوا لنفس (كود الجهاز، التاريخ، التسلسل).
 * السيرفر بيرفض التاني بـ`receipt_conflict` أو `day_seq_conflict`.
 *
 * قبل كده الرفض كان بيمسح الفاتورة المفتوحة محليًا وبيحجز سطورها — يعني الكاشير
 * بيكتب فاتورة كاملة ويضيعها. دلوقتي بناخد رقم جديد من العداد ونبعت نفس العملية
 * بنفس `sale_id` (السيرفر بيمنع التنفيذ المزدوج بـ`op_id`، فالفاتورة واحدة).
 *
 * حد المحاولات هو حد المحاولات العام (`MAX_OP_ATTEMPTS`): كل إعادة ترقيم بتزيد
 * المحاولة، فتعارض مستحيل الحل (فاتورة موجودة على السيرفر بنفس `sale_id` من غير
 * سجل `applied_ops`) بيرجع لمسار الرفض العادي بدل ما يلف للأبد.
 */

import { bumpAttempt, updateOpPayload, type PendingOp, type QueueDb } from '../repos/pending-ops';

/** أسباب الرفض اللي ليها حل بإعادة الترقيم. */
export const RESEQUENCE_REASONS: ReadonlySet<string> = new Set([
  'receipt_conflict',
  'day_seq_conflict',
]);

/** العملية دي تتعاد ترقيمها بدل ما تترفض؟ */
export function shouldResequence(kind: string, reason: string | null): boolean {
  return kind === 'open_sale' && reason !== null && RESEQUENCE_REASONS.has(reason);
}

/**
 * تعارض رقم فاتورة: بياخد رقم جديد، بيحفظ الحمولة الجديدة في الطابور، وبيرجّع
 * `true` — العملية تفضل `queued` والجولة الجاية بتبعتها بالأرقام الجديدة.
 */
export async function resequenceInQueue(
  db: QueueDb,
  op: PendingOp,
  reason: string,
  resequence: (op: PendingOp) => Promise<Record<string, unknown> | null>,
): Promise<boolean> {
  if (!shouldResequence(op.kind, reason)) return false;
  const payload = await resequence(op);
  if (!payload) return false;
  await updateOpPayload(db, op.opId, payload);
  // محاولة من المحاولات العامة: تعارض مستحيل الحل بيرجع للرفض العادي، مش لفة أبدية.
  await bumpAttempt(db, op.opId, reason);
  return true;
}

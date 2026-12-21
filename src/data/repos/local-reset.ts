/**
 * تصفير قاعدة الجهاز بعد تغيير المخطط (بند 2 من المرحلة 1، خطة 5.3).
 * - بيعدّ صفوف الطابور غير المرفوع في `ps_crud` قبل أي تصفير.
 * - ما بيصفّرش لو فيه صفوف معلّقة أو العدد مش معروف.
 * - بيتأكد **بالقياس** إن `ps_crud` فضل فاضي بعد التصفير — مش بيفترض.
 */
import { getDb } from '../db';
import {
  decideLocalReset,
  type LocalResetDecision,
  type PendingCount,
} from '../../domain/local-reset';
import { clearSyncLocalState } from '../sync';

/** عدد صفوف الطابور غير المرفوع، أو 'unknown' لو القراءة نفسها فشلت. */
export async function countPendingUploads(): Promise<PendingCount> {
  try {
    const row = await getDb().get<{ n: number }>('select count(*) as n from ps_crud');
    return row?.n ?? 0;
  } catch {
    return 'unknown';
  }
}

export type LocalResetResult =
  | { status: 'done'; pendingBefore: number; pendingAfter: number }
  | { status: 'refused'; decision: Extract<LocalResetDecision, { allowed: false }> }
  | { status: 'verify_failed'; pendingBefore: number; pendingAfter: number };

/**
 * بيصفّر قاعدة الجهاز وبيرجع نتيجة متحققة.
 * الترتيب: عدّ الطابور → القرار → فصل ومسح كامل → مسح حالة المزامنة في localStorage → إعادة عدّ.
 */
export async function resetLocalDatabase(): Promise<LocalResetResult> {
  const before = await countPendingUploads();
  const decision = decideLocalReset(before);
  if (!decision.allowed) return { status: 'refused', decision };

  const pendingBefore = before as number;
  const db = getDb();
  await db.disconnectAndClear({ clearLocal: true });
  clearSyncLocalState();

  const after = await countPendingUploads();
  const pendingAfter = after === 'unknown' ? -1 : after;
  if (pendingAfter !== 0) return { status: 'verify_failed', pendingBefore, pendingAfter };
  return { status: 'done', pendingBefore, pendingAfter };
}

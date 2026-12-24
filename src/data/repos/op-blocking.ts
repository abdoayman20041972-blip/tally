/**
 * حجز العمليات على مستوى الفاتورة (المرحلة 3، بند 5).
 *
 * العملية اللي ورا عملية في المراجعة بتتحول `blocked` لحد ما القرار يوصل،
 * والقرار بيرجّعها `queued` بـ`base_rev` من `rev_after`. الأدوات هنا بتشتغل
 * على نفس جدول `pending_ops` (الملف ده مقسوم من `pending-ops.ts` عشان قاعدة
 * الـ300 سطر، مش جدول تاني).
 */
import { parseJson, parseOp, type PendingOp, type QueueTx } from './pending-ops';

interface OpRow {
  op_id: string;
  kind: string;
  performed_at: string;
  payload: string;
  before_json: string;
  targets: string;
  status: string;
  attempts: number | null;
  last_error: string | null;
  blocked_by: string | null;
  blocked_at: string | null;
  created_at: string;
}

/** حجز عملية ورا عملية تانية على نفس الفاتورة (بند 5). */
export async function markBlocked(db: QueueTx, opId: string, blockedBy: string): Promise<void> {
  await db.execute(
    `UPDATE pending_ops SET status = 'blocked', blocked_by = ?, blocked_at = ? WHERE op_id = ?`,
    [blockedBy, new Date().toISOString(), opId],
  );
}

/** فك الحجز: العملية ترجع queued (بعد قرار المالك). */
export async function releaseBlocked(db: QueueTx, opId: string): Promise<void> {
  await db.execute(
    `UPDATE pending_ops SET status = 'queued', blocked_by = NULL, blocked_at = NULL WHERE op_id = ?`,
    [opId],
  );
}

/** عمليات الفاتورة الواحدة كلها بترتيب الإنشاء. */
export async function listOpsForSale(db: QueueTx, saleId: string): Promise<PendingOp[]> {
  const rows = await db.getAll<OpRow>(
    `SELECT * FROM pending_ops WHERE payload LIKE ? ORDER BY created_at, op_id`,
    [`%"sale_id":"${saleId}"%`],
  );
  return rows.map(parseOp).filter((op) => op.payload.sale_id === saleId);
}

/** بيعدّل حمولة عملية لسه ما اترفعتش (إعادة تأسيس base_rev بعد القرار). */
export async function patchPayload(
  db: QueueTx,
  opId: string,
  patch: Record<string, unknown>,
): Promise<void> {
  const row = await db.getOptional<OpRow>('SELECT * FROM pending_ops WHERE op_id = ?', [opId]);
  if (!row) return;
  const payload = { ...parseJson<Record<string, unknown>>(row.payload, {}), ...patch };
  await db.execute('UPDATE pending_ops SET payload = ? WHERE op_id = ?', [
    JSON.stringify(payload),
    opId,
  ]);
}

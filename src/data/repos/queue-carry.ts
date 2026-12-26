/**
 * ترحيل طابور العمليات عبر تبديل الحساب (خطة المرحلة 3، بند 5).
 *
 * تبديل الحساب بيمسح قاعدة الجهاز كلها — بما فيها `pending_ops`. الصفوف هنا
 * بتتشال قبل المسح وبترجع بعده، فالشغل اللي لسه ما اترفعش ما بيضيعش لما حد تاني
 * يسجّل على نفس الجهاز. الرفع بيفلتر بـ`user_id`، فكل عملية بتترفع بحساب
 * صاحبها بس.
 */
import { getDb } from '../db';

export interface QueueCarryRow {
  id: string;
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
  user_id: string | null;
  created_at: string;
}

export async function readQueueRows(): Promise<QueueCarryRow[]> {
  try {
    return await getDb().getAll<QueueCarryRow>('SELECT * FROM pending_ops', []);
  } catch (error) {
    const message = String((error as Error)?.message ?? error).toLowerCase();
    // جدول مش موجود = مخطط أقدم من المرحلة 2، فمفيش طابور يتنقل.
    // أي خطأ تاني (قاعدة مقفولة، قراءة فشلت) بيتطلع للفوق: ابتلاعه كان بيخلي
    // المسح يمشي على طابور «فاضي» ويتلف صفوف مش مرفوعة (مراجعة ميوز جولة 11).
    if (message.includes('no such table') || message.includes('does not exist')) return [];
    throw error;
  }
}

export async function restoreQueueRows(rows: QueueCarryRow[]): Promise<void> {
  if (rows.length === 0) return;
  const db = getDb();
  // الرجوع في معاملة واحدة: انقطاع في النص كان بيسيب طابور ناقص، والشغل اللي
  // اتشال قبل المسح خلاص ما بقاش موجود في أي مكان (جولة 11).
  await db.writeTransaction(async (tx) => {
    for (const row of rows) {
      await tx.execute(
        `INSERT OR IGNORE INTO pending_ops
         (id, op_id, kind, performed_at, payload, before_json, targets, status, attempts,
          last_error, blocked_by, blocked_at, user_id, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          row.id,
          row.op_id,
          row.kind,
          row.performed_at,
          row.payload,
          row.before_json,
          row.targets,
          row.status,
          row.attempts ?? 0,
          row.last_error,
          row.blocked_by,
          row.blocked_at,
          row.user_id ?? null,
          row.created_at,
        ],
      );
    }
  });
}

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
  } catch {
    // مخطط أقدم من المرحلة 2: مفيش طابور أصلًا، فمفيش حاجة تتنقل.
    return [];
  }
}

export async function restoreQueueRows(rows: QueueCarryRow[]): Promise<void> {
  if (rows.length === 0) return;
  const db = getDb();
  for (const row of rows) {
    await db.execute(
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
}

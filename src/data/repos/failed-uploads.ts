/**
 * «حاول تاني» و«تجاهل» للصفوف اللي فشل رفعها (مراجعة ميوز — حرج-2).
 * المحاولة التانية بتعيد كتابة الصف محلياً، فبتولّد عملية رفع جديدة في الطابور.
 */
import { getDb } from '../db';
import { listFailedUploads, removeFailedUpload, type FailedUpload } from '../failed-uploads';
import { POC_TABLE } from '../upload-errors';
import { markQueueDirty, requeueOp, type QueueDb } from './pending-ops';
import { nudgeUpload } from '../ops-nudge';

/** أسماء الأعمدة والجداول لازم تكون معرّفات بسيطة قبل ما تدخل في SQL. */
const IDENTIFIER = /^[a-z_][a-z0-9_]*$/;

/** أقل واجهة محتاجينها من قاعدة الجهاز — بتخلي المحاولة قابلة للاختبار. */
export interface RetryTx {
  getOptional<T>(sql: string, params: unknown[]): Promise<T | null>;
  execute(sql: string, params: unknown[]): Promise<{ rowsAffected?: number }>;
}

export interface RetryDb {
  writeTransaction<T>(work: (tx: RetryTx) => Promise<T>): Promise<T>;
}

export function listFailed(): FailedUpload[] {
  return listFailedUploads();
}

export function ignoreFailed(entry: FailedUpload): void {
  removeFailedUpload(entry.key);
}

/**
 * إعادة محاولة صف فاشل.
 * - حمولة فاضية = المحاولة مش ممكنة: الإدخال بيفضل مكانه (مفيش حذف صامت).
 * - وجود الصف هو الدليل على النجاح، مش `rowsAffected` (سلوكها مع UPDATE ناجح
 *   مش مضمون في كل نسخة من SQLite/PowerSync).
 * - أي فشل بيرمي، والإدخال بيفضل في القائمة عشان المستخدم يشوفه.
 */
export async function retryFailed(
  entry: FailedUpload,
  deps: { db?: RetryDb; nudge?: () => void } = {},
): Promise<void> {
  // عملية من طابور المرحلة 2: مفيش صف نعيد كتابته — بنرجّع العملية للطابور
  // وبنشيل الإدخال، والـconnector هيبعتها في الدورة الجاية. العملية اللي
  // السيرفر رفضها بتاخد `op_id` جديد (المعرّف القديم متسجّل `rejected` عند
  // السيرفر ومستحيل يتبعت تاني)، واللي فشلت لسبب مش معروف بترجع بمعرّفها.
  if (entry.op === 'OP') {
    const queue = (deps.db ?? getDb()) as unknown as QueueDb;
    // العملية ممكن تكون اتمسحت مع التنظيف، أو تكون خلصت خلاص: لازم نقول
    // للمستخدم، مش نعدّل صفر صف.
    const result = await requeueOp(queue, entry.rowId);
    if (result.outcome === 'missing') throw new Error('op-not-found');
    if (result.outcome === 'not-retryable') throw new Error('op-not-retryable');
    markQueueDirty();
    removeFailedUpload(entry.key);
    // رفع فوري: من غير الإشارة دي العملية بتستنى أول كتابة تانية.
    (deps.nudge ?? nudgeUpload)();
    return;
  }
  if (entry.table !== POC_TABLE) throw new Error('unsupported-table');
  const columns = Object.keys(entry.data).filter(
    (column) => column !== 'id' && IDENTIFIER.test(column),
  );
  if (columns.length === 0) throw new Error('retry-empty-payload');

  // واجهة PowerSync Transaction أوسع من RetryTx، فالكاست هنا شكلي.
  const db = deps.db ?? (getDb() as unknown as RetryDb);
  const values = columns.map((column) => entry.data[column] as string | number | null);
  const rowSql = `SELECT id FROM ${POC_TABLE} WHERE id = ?`;

  await db.writeTransaction(async (tx) => {
    const existing = await tx.getOptional<{ id: string }>(rowSql, [entry.rowId]);
    if (entry.op === 'PATCH') {
      // صف مش موجود محلياً = مفيش حاجة نعدّلها، والمحاولة فشلت.
      if (!existing) throw new Error('retry-row-missing');
      const assignments = columns.map((column) => `${column} = ?`).join(', ');
      await tx.execute(`UPDATE ${POC_TABLE} SET ${assignments} WHERE id = ?`, [
        ...values,
        entry.rowId,
      ]);
      return;
    }
    const allColumns = ['id', ...columns];
    const placeholders = allColumns.map(() => '?').join(', ');
    await tx.execute(
      `INSERT OR REPLACE INTO ${POC_TABLE} (${allColumns.join(', ')}) VALUES (${placeholders})`,
      [entry.rowId, ...values],
    );
    const written = await tx.getOptional<{ id: string }>(rowSql, [entry.rowId]);
    if (!written) throw new Error('retry-write-failed');
  });

  removeFailedUpload(entry.key);
}

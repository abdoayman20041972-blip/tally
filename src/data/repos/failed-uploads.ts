/**
 * «حاول تاني» و«تجاهل» للصفوف اللي فشل رفعها (مراجعة ميوز — حرج-2).
 * المحاولة التانية بتعيد كتابة الصف محلياً، فبتولّد عملية رفع جديدة في الطابور.
 */
import { getDb } from '../db';
import { listFailedUploads, removeFailedUpload, type FailedUpload } from '../failed-uploads';
import { POC_TABLE } from '../upload-errors';

/** أسماء الأعمدة والجداول لازم تكون معرّفات بسيطة قبل ما تدخل في SQL. */
const IDENTIFIER = /^[a-z_][a-z0-9_]*$/;

export function listFailed(): FailedUpload[] {
  return listFailedUploads();
}

export function ignoreFailed(entry: FailedUpload): void {
  removeFailedUpload(entry.key);
}

export async function retryFailed(entry: FailedUpload): Promise<void> {
  if (entry.table !== POC_TABLE) throw new Error('unsupported-table');
  const columns = Object.keys(entry.data).filter(
    (column) => column !== 'id' && IDENTIFIER.test(column),
  );
  if (columns.length === 0) {
    removeFailedUpload(entry.key);
    return;
  }
  const db = getDb();
  const values = columns.map((column) => entry.data[column] as string | number | null);

  await db.writeTransaction(async (tx) => {
    if (entry.op === 'PATCH') {
      const assignments = columns.map((column) => `${column} = ?`).join(', ');
      const result = await tx.execute(`UPDATE ${POC_TABLE} SET ${assignments} WHERE id = ?`, [
        ...values,
        entry.rowId,
      ]);
      // صفر صفوف = الصف مش موجود محلياً: ما نمسحش الإدخال، ونقول إن المحاولة فشلت.
      if ((result.rowsAffected ?? 0) === 0) throw new Error('retry-no-rows');
    } else {
      const allColumns = ['id', ...columns];
      const placeholders = allColumns.map(() => '?').join(', ');
      const result = await tx.execute(
        `INSERT OR REPLACE INTO ${POC_TABLE} (${allColumns.join(', ')}) VALUES (${placeholders})`,
        [entry.rowId, ...values],
      );
      if ((result.rowsAffected ?? 0) === 0) throw new Error('retry-no-rows');
    }
  });
  removeFailedUpload(entry.key);
}

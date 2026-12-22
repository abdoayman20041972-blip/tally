/** صلاحيات الكاشير (19 مفتاح، المرحلة 1 بند 6 — خطة 7.4). الـSQL هنا بس. */
import { getDb } from '../db';

export interface PermissionRow {
  action: string;
  allowed: boolean;
}

/** القراءة من القاعدة المحلية: الاستريم بينزّل صفوف محل العضو بس. */
export async function listPermissions(): Promise<PermissionRow[]> {
  const rows = await getDb().getAll<{ action: string; allowed: number | boolean }>(
    'SELECT action, allowed FROM cashier_permissions ORDER BY action',
  );
  return rows.map((row) => ({ action: row.action, allowed: Boolean(row.allowed) }));
}

/**
 * التعديل محليًا؛ الرفع بيحوّله `apply_operation` كـ`set_cashier_permission`
 * (شوف `admin-ops.ts`). مفيش كتابة مباشرة من الكلاينت على الجدول.
 */
export async function setPermission(action: string, allowed: boolean): Promise<void> {
  await getDb().execute(
    'UPDATE cashier_permissions SET allowed = ?, updated_at = ? WHERE action = ?',
    [allowed ? 1 : 0, new Date().toISOString(), action],
  );
}

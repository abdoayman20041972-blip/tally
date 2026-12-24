/** صلاحيات الكاشير (19 مفتاح، المرحلة 1 بند 6 — خطة 7.4). الـSQL هنا بس. */
import { getDb } from '../db';
import { submitOp } from '../write-gate';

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
  // المرحلة 2، بند 2: الكتابة بقت من بوابة واحدة (عملية = RPC واحد).
  await submitOp('set_cashier_permission', { action, allowed });
}

/**
 * تغيّر في المزامنة = ممكن صلاحية اتقفلت أو اتفتحت.
 *
 * المستمع في طبقة البيانات مش في الشاشة (قاعدة 4.3: الواجهة ما بتكلمش قاعدة
 * الجهاز مباشرة)، وبيخلي إغلاق «أسعار اليوم» يخفي المدخل من غير إعادة تحميل
 * (البندان 13 و14).
 */
export function watchPermissions(listener: () => void): () => void {
  return getDb().registerListener({ statusChanged: listener });
}

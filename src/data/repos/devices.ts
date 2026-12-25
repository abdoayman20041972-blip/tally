/**
 * أجهزة المحل (المرحلة 3، بند 1): القراءة المحلية، والتسجيل من نفس جدول
 * `devices` المتزامن — الـconnector بيحوّل الـINSERT لنوع `register_device`
 * (admin-ops.ts)، فالكتابة بتمر على `apply_operation` زي أي كتابة تانية.
 */
import { getDb } from '../db';
import { currentUserId } from './identity';

export interface DeviceRow {
  id: string;
  code: string;
  name: string | null;
  created_at: string;
}

export async function listDevices(shopId: string): Promise<DeviceRow[]> {
  return getDb().getAll<DeviceRow>(
    'SELECT id, code, name, created_at FROM devices WHERE shop_id = ? ORDER BY code',
    [shopId],
  );
}

/** تسجيل جهاز بكود بيع (A1…) — الاسم افتراضي «جهاز المحل». */
export async function registerDevice(code: string, name: string): Promise<void> {
  const db = getDb();
  const userId = await currentUserId();
  await db.writeTransaction(async (tx) => {
    const shop = await tx.getOptional<{ shop_id: string }>(
      'SELECT shop_id FROM shop_members WHERE user_id = ? AND active = 1 LIMIT 1',
      [userId],
    );
    if (!shop?.shop_id) throw new Error('no_membership');
    await tx.execute(
      `INSERT INTO devices (id, shop_id, code, name, created_at, created_by)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [crypto.randomUUID(), shop.shop_id, code, name, new Date().toISOString(), userId],
    );
  });
}

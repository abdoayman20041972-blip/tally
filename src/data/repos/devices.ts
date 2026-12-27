/**
 * أجهزة المحل (المرحلة 3، بند 1): القراءة المحلية، والتسجيل من نفس جدول
 * `devices` المتزامن — الـconnector بيحوّل الـINSERT لنوع `register_device`
 * (admin-ops.ts)، فالكتابة بتمر على `apply_operation` زي أي كتابة تانية.
 */
import { getDb } from '../db';
import { currentUserId } from './identity';
import { submitOp } from '../write-gate';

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

/** تسجيل جهاز بكود بيع (A1…) — الاسم افتراضي «جهاز المحل». بيرجّع معرّف الصف. */
export async function registerDevice(code: string, name: string): Promise<string> {
  const db = getDb();
  const userId = await currentUserId();
  const deviceId = crypto.randomUUID();
  await db.writeTransaction(async (tx) => {
    const shop = await tx.getOptional<{ shop_id: string }>(
      'SELECT shop_id FROM shop_members WHERE user_id = ? AND active = 1 LIMIT 1',
      [userId],
    );
    if (!shop?.shop_id) throw new Error('no_membership');
    await tx.execute(
      `INSERT INTO devices (id, shop_id, code, name, created_at, created_by)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [deviceId, shop.shop_id, code, name, new Date().toISOString(), userId],
    );
  });
  return deviceId;
}

/**
 * استنى رد السيرفر على عملية تسجيل الجهاز: `done` أو `review` أو `rejected`.
 *
 * أوفلاين بيرجع آخر حالة معروفة بعد المهلة (غالبًا `queued`)، والشاشة بتقول
 * «مستني رد السيرفر» بدل ما تدّعي إن الجهاز اتسجل (مراجعة جيمناي هليوم، عالي-8).
 */
export async function waitForDeviceOp(deviceId: string, waitMs = 10000): Promise<string | null> {
  const deadline = Date.now() + waitMs;
  for (;;) {
    const status = await deviceOpStatus(deviceId);
    if (status === 'done' || status === 'review' || status === 'rejected') return status;
    if (Date.now() >= deadline) return status;
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
}

/** صف جهاز اترفض على السيرفر: يتشال محليًا بدل ما يفضل جهاز وهمي في القايمة. */
export async function dropLocalDevice(deviceId: string): Promise<void> {
  await getDb().execute('DELETE FROM devices WHERE id = ?', [deviceId]);
}

/** حالة أحدث عملية لمست صف الجهاز ده (`done`/`review`/`rejected`…) أو null. */
async function deviceOpStatus(deviceId: string): Promise<string | null> {
  const rows = await getDb().getAll<{ status: string; targets: string }>(
    `SELECT status, targets FROM pending_ops WHERE targets LIKE ? ORDER BY created_at DESC`,
    [`%"id":"${deviceId}"%`],
  );
  for (const row of rows) {
    try {
      const targets = JSON.parse(row.targets) as { table?: string; id?: string }[];
      if (targets.some((t) => t.table === 'devices' && t.id === deviceId)) return row.status;
    } catch {
      // صف مش JSON سليم: نكمل على اللي بعده.
    }
  }
  return null;
}

/**
 * إعادة ربط جهاز بعضو تاني (0075): المالك بس، والعضو الجديد لازم يكون نشط في
 * نفس المحل. بتشتغل حتى لو العضو القديم اتشال — دي الحالة اللي بتصلح جهازًا ميت.
 */
export async function rebindDevice(code: string, memberId: string): Promise<void> {
  await submitOp('rebind_device', { device_code: code, member_id: memberId });
}

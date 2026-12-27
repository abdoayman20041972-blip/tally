/**
 * مهلة تراجع الكاشير (بند 4): قراءة الإعداد المحلي وحفظه من البوابة.
 *
 * القيمة بتوصل بالمزامنة لكل الأجهزة (الإعداد حاكم على سلوك الكاشير)، والقراءة
 * من `settings` المحلي. الحفظ عملية `update_setting` زي أي إعداد تاني.
 */
import { getDb } from '../db';
import { currentShopId } from './op-log';
import { UNDO_MINUTES_DEFAULT, UNDO_MINUTES_MAX, UNDO_MINUTES_MIN } from '../ops/limits';
import { submitOp } from '../write-gate';

export async function readUndoMinutes(): Promise<number> {
  try {
    const db = getDb();
    // (ل-13) فلتر المحل: الجهاز ممكن يكون شايف أكتر من محل.
    const shopId = await currentShopId();
    if (!shopId) return UNDO_MINUTES_DEFAULT;
    const row = await db.getOptional<{ value: string | null }>(
      `SELECT value FROM settings WHERE shop_id = ? AND key = 'cashier_undo_minutes' LIMIT 1`,
      [shopId],
    );
    if (!row?.value) return UNDO_MINUTES_DEFAULT;
    const parsed: unknown = JSON.parse(row.value);
    const minutes =
      parsed && typeof parsed === 'object'
        ? Number((parsed as Record<string, unknown>).minutes)
        : NaN;
    if (!Number.isFinite(minutes)) return UNDO_MINUTES_DEFAULT;
    return Math.min(Math.max(Math.trunc(minutes), UNDO_MINUTES_MIN), UNDO_MINUTES_MAX);
  } catch {
    return UNDO_MINUTES_DEFAULT;
  }
}

export async function saveUndoMinutes(minutes: number): Promise<{ ok: boolean }> {
  if (!Number.isInteger(minutes) || minutes < UNDO_MINUTES_MIN || minutes > UNDO_MINUTES_MAX) {
    return { ok: false };
  }
  try {
    await submitOp('update_setting', {
      key: 'cashier_undo_minutes',
      value: { minutes },
    });
    return { ok: true };
  } catch {
    return { ok: false };
  }
}

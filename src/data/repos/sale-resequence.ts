/**
 * إعادة ترقيم فاتورة مفتوحة اتصل رقمها على السيرفر (المرحلة 3، بند 7).
 *
 * بيتنفذ جوّه دورة الرفع، فبياخد التسلسل من نفس عدّاد الجهاز اللي الفتح بياخد
 * منه (`nextSeqFor`)، وبيكتب الرقم الجديد على صف الفاتورة المحلي في نفس اللحظة —
 * الشاشة بتقرا من الصف ده، فلازم تشوف الرقم اللي اتبعت فعلًا.
 *
 * بيرجع الحمولة الجديدة (اللي بتتحفظ في `pending_ops` قبل إعادة الإرسال) أو
 * `null` لو الحمولة ناقصة، وساعتها الرفض بيمشي بمساره العادي.
 */
import { getDb } from '../db';
import { receiptNo } from '../../domain/receipt';
import { nextSeqFor } from './receipt-counter';
import type { PendingOp } from './pending-ops';

function field(payload: Record<string, unknown>, key: string): string {
  const value = payload[key];
  return typeof value === 'string' ? value : '';
}

export async function resequenceOpenSale(op: PendingOp): Promise<Record<string, unknown> | null> {
  const deviceCode = field(op.payload, 'device_code');
  const openedDate = field(op.payload, 'opened_date');
  const saleId = field(op.payload, 'sale_id');
  const shopId = field(op.payload, 'shop_id');
  if (!deviceCode || !openedDate || !saleId) return null;
  const seq = await nextSeqFor(deviceCode, openedDate, shopId || undefined);
  const receipt = receiptNo(deviceCode, openedDate, seq);
  await getDb().execute('UPDATE sales SET receipt_no = ?, day_seq = ? WHERE id = ?', [
    receipt,
    seq,
    saleId,
  ]);
  return { ...op.payload, receipt_no: receipt, day_seq: seq };
}

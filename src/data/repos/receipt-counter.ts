/**
 * عداد الفواتير المحلي (خطة 8.5، المرحلة 3 بند 7): بيفضل بعد
 * disconnectAndClear({ clearLocal: false }).
 *
 * المفتاح بقى (كود الجهاز + تاريخ الفتح) مش الجهاز لوحده: التسلسل يومي، وفتح
 * فاتورة بكرة لازم يبدأ من 1 مش يكمّل على رقم النهاردة.
 */
import { getDb } from '../db';
import { maxDaySeq } from './sales';
import { nextSeq } from '../../domain/receipt';

/** آخر تسلسل محفوظ للجهاز في اليوم ده (0 لو مفيش). */
export async function readCounter(deviceCode: string, openedDate: string): Promise<number> {
  const rows = await getDb().getAll<{ last_seq: number }>(
    'SELECT last_seq FROM local_receipt_counter WHERE device_code = ? AND opened_date = ?',
    [deviceCode, openedDate],
  );
  return rows[0]?.last_seq ?? 0;
}

export async function setCounter(input: {
  id: string;
  deviceCode: string;
  openedDate: string;
  seq: number;
}): Promise<void> {
  const db = getDb();
  // الحذف والإدراج في معاملة واحدة: انقطاع بينهم كان بيصفّر العداد.
  await db.writeTransaction(async (tx) => {
    await tx.execute(
      'DELETE FROM local_receipt_counter WHERE device_code = ? AND opened_date = ?',
      [input.deviceCode, input.openedDate],
    );
    await tx.execute(
      'INSERT INTO local_receipt_counter (id, device_code, opened_date, last_seq) VALUES (?, ?, ?, ?)',
      [input.id, input.deviceCode, input.openedDate, input.seq],
    );
  });
}

/**
 * الرقم التالي للفاتورة (بند 7): أكبر (العداد المحفوظ، أكبر `day_seq` للجهاز
 * في نفس اليوم من الفواتير المحلية والمتزامنة) + 1. الاستعادة بعد مسح التخزين
 * بتمشي من هنا، فمفيش رقم بيتكرر.
 */
export async function nextSeqFor(
  deviceCode: string,
  openedDate: string,
  shopId?: string,
): Promise<number> {
  const [stored, maxSeen] = await Promise.all([
    readCounter(deviceCode, openedDate),
    maxDaySeq(deviceCode, openedDate, shopId),
  ]);
  return nextSeq(Math.max(stored, maxSeen));
}

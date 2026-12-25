/**
 * عداد الفواتير المحلي (خطة 8.5، المرحلة 3 بند 7): بيفضل بعد
 * disconnectAndClear({ clearLocal: false }).
 *
 * المفتاح بقى (كود الجهاز + تاريخ الفتح) مش الجهاز لوحده: التسلسل يومي، وفتح
 * فاتورة بكرة لازم يبدأ من 1 مش يكمّل على رقم النهاردة.
 */
import { getDb } from '../db';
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
/** الرقم اللي الفاتورة الجاية هتاخده — قراءة بس، من غير حجز (للعرض). */
export async function peekSeq(
  deviceCode: string,
  openedDate: string,
  shopId?: string,
): Promise<number> {
  const db = getDb();
  const stored = await db.getOptional<{ last_seq: number }>(
    'SELECT last_seq FROM local_receipt_counter WHERE device_code = ? AND opened_date = ?',
    [deviceCode, openedDate],
  );
  const seen = await db.getOptional<{ max_seq: number | null }>(
    shopId
      ? `SELECT max(day_seq) AS max_seq FROM sales
         WHERE shop_id = ? AND owner_device_code = ? AND opened_date = ?`
      : `SELECT max(day_seq) AS max_seq FROM sales
         WHERE owner_device_code = ? AND opened_date = ?`,
    shopId ? [shopId, deviceCode, openedDate] : [deviceCode, openedDate],
  );
  return nextSeq(Math.max(stored?.last_seq ?? 0, seen?.max_seq ?? 0));
}

export async function nextSeqFor(
  deviceCode: string,
  openedDate: string,
  shopId?: string,
): Promise<number> {
  const db = getDb();
  // الحجز في معاملة واحدة: قراءة ثم إرسال ثم `setCounter` بخطوة منفصلة كانت
  // بتسمح لفتحتين متزامنتين ياخدوا نفس الرقم (مراجعة ميوز، ع-20).
  //
  // الرقم المحجوز بيتحرق لو الفتح فشل، وده مقصود: رقمين لنفس الفاتورة شيء
  // ما يتشرحش لعميل ولا لمفتش، وفجوة في الترقيم فاتورة ما حصلتش. الفجوة
  // بتظهر في ملخص اليوم بدل ما تكون صامتة.
  let reserved = 0;
  await db.writeTransaction(async (tx) => {
    const stored = await tx.getOptional<{ last_seq: number }>(
      'SELECT last_seq FROM local_receipt_counter WHERE device_code = ? AND opened_date = ?',
      [deviceCode, openedDate],
    );
    const seen = await tx.getOptional<{ max_seq: number | null }>(
      shopId
        ? `SELECT max(day_seq) AS max_seq FROM sales
           WHERE shop_id = ? AND owner_device_code = ? AND opened_date = ?`
        : `SELECT max(day_seq) AS max_seq FROM sales
           WHERE owner_device_code = ? AND opened_date = ?`,
      shopId ? [shopId, deviceCode, openedDate] : [deviceCode, openedDate],
    );
    const seq = nextSeq(Math.max(stored?.last_seq ?? 0, seen?.max_seq ?? 0));
    await tx.execute(
      'DELETE FROM local_receipt_counter WHERE device_code = ? AND opened_date = ?',
      [deviceCode, openedDate],
    );
    await tx.execute(
      'INSERT INTO local_receipt_counter (id, device_code, opened_date, last_seq) VALUES (?, ?, ?, ?)',
      [crypto.randomUUID(), deviceCode, openedDate, seq],
    );
    reserved = seq;
  });
  return reserved;
}

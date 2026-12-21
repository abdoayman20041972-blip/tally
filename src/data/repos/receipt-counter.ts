/**
 * عداد الفواتير المحلي (خطة 8.5): بيفضل بعد disconnectAndClear({ clearLocal: false }).
 */
import { getDb } from '../db';

export async function readCounter(deviceCode: string): Promise<number> {
  const rows = await getDb().getAll<{ last_seq: number }>(
    'SELECT last_seq FROM local_receipt_counter WHERE device_code = ?',
    [deviceCode],
  );
  return rows[0]?.last_seq ?? 0;
}

export async function setCounter(input: {
  id: string;
  deviceCode: string;
  businessDate: string;
  seq: number;
}): Promise<void> {
  const db = getDb();
  // الحذف والإدراج في معاملة واحدة: انقطاع بينهم كان بيصفّر العداد.
  await db.writeTransaction(async (tx) => {
    await tx.execute('DELETE FROM local_receipt_counter WHERE device_code = ?', [input.deviceCode]);
    await tx.execute(
      'INSERT INTO local_receipt_counter (id, device_code, business_date, last_seq) VALUES (?, ?, ?, ?)',
      [input.id, input.deviceCode, input.businessDate, input.seq],
    );
  });
}

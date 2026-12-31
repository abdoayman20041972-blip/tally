/**
 * تصفير قاعدة الجهاز بعد تغيير المخطط (بند 2 من المرحلة 1، خطة 5.3).
 * - بيعدّ صفوف الطابور غير المرفوع في `ps_crud` قبل أي تصفير.
 * - ما بيصفّرش لو فيه صفوف معلّقة أو العدد مش معروف.
 * - بيتأكد **بالقياس** إن `ps_crud` فضل فاضي بعد التصفير — مش بيفترض.
 */
import { getDb } from '../db';
import { readDeviceCode, saveDeviceCode } from './device';
import {
  decideLocalReset,
  type LocalResetDecision,
  type PendingCount,
} from '../../domain/local-reset';
import { clearSyncLocalState } from '../sync';
import { countPendingWork } from './sync-status';
import { pendingOpCountOrMissing } from './op-queries';

/**
 * عدد صفوف الطابور غير المرفوع من الطابورين، أو 'unknown' لو القراءة فشلت.
 *
 * `ps_crud` لوحده مش كفاية: عمليات المرحلة 2 (إنشاء صنف/عميل، ترتيب، رصيد
 * افتتاحي) مالهاش صف هناك، فالتصفير كان بيعدّي والطابور مليان (مراجعة جيمناي
 * هليوم، حرج-1).
 */
export async function countPendingUploads(): Promise<PendingCount> {
  const total = await countPendingWork({
    crud: async () => {
      const row = await getDb().get<{ n: number }>('select count(*) as n from ps_crud');
      return row?.n ?? 0;
    },
    ops: pendingOpCountOrMissing,
  });
  return total === null ? 'unknown' : total;
}

export type LocalResetResult =
  | { status: 'done'; pendingBefore: number; pendingAfter: number; counterRows: number }
  | { status: 'counter_lost'; counterRows: number }
  | { status: 'refused'; decision: Extract<LocalResetDecision, { allowed: false }> }
  | { status: 'verify_failed'; pendingBefore: number; pendingAfter: number };

/**
 * بيصفّر قاعدة الجهاز وبيرجع نتيجة متحققة.
 * **كود الجهاز وعداد الفواتير بيتاخدوا نسخة قبل المسح ويترجعوا بعده** — التصفير
 * بيمسح كل حاجة محليًا، وضياعهم معناه عداد يبدأ من 1 وكود جهاز جديد، والـUNIQUE
 * على (shop_id, receipt_no) هيرفض أول فواتير بعد التحديث.
 * الترتيب: عدّ الطابور → القرار → نسخة من العداد والكود → فصل ومسح كامل →
 * رجوع العداد والكود → مسح حالة المزامنة في localStorage → إعادة عدّ.
 */
interface CounterRow {
  id: string;
  device_code: string;
  opened_date: string;
  last_seq: number;
}

/** عداد الفواتير المحلي بالشكل الجديد، ومعاه رجوع للشكل القديم وقت الترقية. */
async function readCounterRows(db: ReturnType<typeof getDb>): Promise<CounterRow[]> {
  try {
    return await db.getAll<CounterRow>(
      'select id, device_code, opened_date, last_seq from local_receipt_counter',
    );
  } catch {
    const old = await db.getAll<{
      id: string;
      device_code: string;
      business_date: string;
      last_seq: number;
    }>('select id, device_code, business_date, last_seq from local_receipt_counter');
    return old.map((row) => ({
      id: row.id,
      device_code: row.device_code,
      opened_date: row.business_date,
      last_seq: row.last_seq,
    }));
  }
}

export async function resetLocalDatabase(): Promise<LocalResetResult> {
  const before = await countPendingUploads();
  const decision = decideLocalReset(before);
  if (!decision.allowed) return { status: 'refused', decision };

  const pendingBefore = before as number;
  const db = getDb();
  // العمود اتغيّر من `business_date` لـ`opened_date` في المرحلة 3، والمسار ده
  // بيشتغل بالظبط على جهاز مخططه قديم — فبنقرا الشكلين بدل ما ننهار بـ
  // no such column على أي ترقية من المرحلة 2 (مراجعة هليوم، حرج-3).
  const counter = await readCounterRows(db);
  const deviceCode = readDeviceCode();

  await db.disconnectAndClear({ clearLocal: true });

  // رجوع العداد وكود الجهاز بعد المسح — قبل أي حاجة تانية.
  for (const row of counter) {
    await db.execute(
      'insert into local_receipt_counter (id, device_code, opened_date, last_seq) values (?, ?, ?, ?)',
      [row.id, row.device_code, row.opened_date, row.last_seq],
    );
  }
  clearSyncLocalState();
  saveDeviceCode(deviceCode);

  // العداد لازم يرجع زي ما كان: بنقيسه مش بنفترضه.
  const restored = await db.getAll<{ id: string }>('select id from local_receipt_counter');
  if (restored.length !== counter.length) {
    return { status: 'counter_lost', counterRows: 0 };
  }

  const after = await countPendingUploads();
  const pendingAfter = after === 'unknown' ? -1 : after;
  if (pendingAfter !== 0) return { status: 'verify_failed', pendingBefore, pendingAfter };
  return { status: 'done', pendingBefore, pendingAfter, counterRows: restored.length };
}

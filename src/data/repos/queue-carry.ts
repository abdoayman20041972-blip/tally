/**
 * ترحيل طابور العمليات عبر تبديل الحساب (خطة المرحلة 3، بند 5).
 *
 * تبديل الحساب بيمسح قاعدة الجهاز كلها — بما فيها `pending_ops`. الصفوف هنا
 * بتتشال قبل المسح وبترجع بعده، فالشغل اللي لسه ما اترفعش ما بيضيعش لما حد تاني
 * يسجّل على نفس الجهاز. الرفع بيفلتر بـ`user_id`، فكل عملية بتترفع بحساب
 * صاحبها بس.
 */
import { getDb } from '../db';

export interface QueueCarryRow {
  id: string;
  op_id: string;
  kind: string;
  performed_at: string;
  payload: string;
  before_json: string;
  targets: string;
  status: string;
  attempts: number | null;
  last_error: string | null;
  blocked_by: string | null;
  blocked_at: string | null;
  user_id: string | null;
  created_at: string;
}

export async function readQueueRows(): Promise<QueueCarryRow[]> {
  try {
    // اللي لسه له شغل بس: المنتهي والمرفوض والفاشل مالهم لازمة في التبديل،
    // وحملهم كان بيكبّر المجلة لحد ما تعدّي السقف (مراجعة ميوز جولة 14).
    return await getDb().getAll<QueueCarryRow>(
      `SELECT * FROM pending_ops WHERE status IN ('queued', 'review', 'blocked')`,
      [],
    );
  } catch (error) {
    const message = String((error as Error)?.message ?? error).toLowerCase();
    // جدول مش موجود = مخطط أقدم من المرحلة 2، فمفيش طابور يتنقل.
    // أي خطأ تاني (قاعدة مقفولة، قراءة فشلت) بيتطلع للفوق: ابتلاعه كان بيخلي
    // المسح يمشي على طابور «فاضي» ويتلف صفوف مش مرفوعة (مراجعة ميوز جولة 11).
    if (message.includes('no such table') || message.includes('does not exist')) return [];
    throw error;
  }
}

export async function restoreQueueRows(rows: QueueCarryRow[]): Promise<void> {
  if (rows.length === 0) return;
  const db = getDb();
  // الرجوع في معاملة واحدة: انقطاع في النص كان بيسيب طابور ناقص، والشغل اللي
  // اتشال قبل المسح خلاص ما بقاش موجود في أي مكان (جولة 11).
  await db.writeTransaction(async (tx) => {
    for (const row of rows) {
      await tx.execute(
        `INSERT OR IGNORE INTO pending_ops
         (id, op_id, kind, performed_at, payload, before_json, targets, status, attempts,
          last_error, blocked_by, blocked_at, user_id, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          row.id,
          row.op_id,
          row.kind,
          row.performed_at,
          row.payload,
          row.before_json,
          row.targets,
          row.status,
          row.attempts ?? 0,
          row.last_error,
          row.blocked_by,
          row.blocked_at,
          row.user_id ?? null,
          row.created_at,
        ],
      );
    }
  });
}

/**
 * مجلة الطابور: نسخة على `localStorage` بين المسح والرجوع.
 *
 * الرجوع من الذاكرة وحده كان بيضيع الطابور كله لو التطبيق اتقفل في النص (مسح
 * تم، رجوع ما تمّش). `localStorage` مش بتتمسح مع القاعدة المحلية، فبنتكتب قبل
 * المسح ونقرا عند أول تشغيل بعده (مراجعة ميوز جولة 12).
 *
 * سقف الحجم: التخزين المحلي محدود (حوالي 5 ميجا)، والحمولة الواحدة 32KB. لو
 * الطابور أكبر من السقف بنكتبش المجلة، وساعتها الرجوع من الذاكرة هو المسار
 * الوحيد — بنقولها صريحة بدل ما نكتب نصف طابور.
 */
const JOURNAL_KEY = 'tally.queue_carry.v1';
const JOURNAL_MAX_BYTES = 2_000_000;

function byteLength(text: string): number {
  return new TextEncoder().encode(text).length;
}

/**
 * بترجّع `true` لو الطابور اتحفظ. لو ما اتحفظش، **المسح ما ينفعش يكمل**:
 * استدعينا هنا بيرمي، فتبديل الحساب بيتأجل بدل ما يمسح شغل مش محفوظ
 * (مراجعة ميوز جولة 13). السقف بالبايت مش بالحرف — نص عربي بيكبّر بالضعف.
 */
export function journalQueue(rows: QueueCarryRow[]): boolean {
  if (rows.length === 0) {
    try {
      localStorage.removeItem(JOURNAL_KEY);
    } catch {
      /* مفيش حاجة تتحفظ */
    }
    return true;
  }
  const payload = JSON.stringify(rows);
  if (byteLength(payload) > JOURNAL_MAX_BYTES) return false;
  try {
    localStorage.setItem(JOURNAL_KEY, payload);
    return true;
  } catch {
    return false;
  }
}

export function readQueueJournal(): QueueCarryRow[] {
  try {
    const raw = localStorage.getItem(JOURNAL_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    // فحص شكل بسيط: صف بلا `op_id` أو بلا `payload` مش صف طابور، وكتابته في
    // القاعدة بترمي في النص وتسيب الطابور نصف مرجّع.
    return parsed.filter(
      (row): row is QueueCarryRow =>
        !!row &&
        typeof (row as QueueCarryRow).op_id === 'string' &&
        typeof (row as QueueCarryRow).payload === 'string' &&
        typeof (row as QueueCarryRow).kind === 'string',
    );
  } catch {
    return [];
  }
}

export function clearQueueJournal(): void {
  try {
    localStorage.removeItem(JOURNAL_KEY);
  } catch {
    /* التخزين ممنوع */
  }
}

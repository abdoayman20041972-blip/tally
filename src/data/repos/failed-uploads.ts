/**
 * «حاول تاني» و«تجاهل» للصفوف اللي فشل رفعها (مراجعة ميوز — حرج-2).
 * المحاولة التانية بتعيد كتابة الصف محلياً، فبتولّد عملية رفع جديدة في الطابور.
 */
import { getDb } from '../db';
import { listFailedUploads, removeFailedUpload, type FailedUpload } from '../failed-uploads';
import { POC_TABLE } from '../upload-errors';
import { markQueueDirty, type QueueDb, type QueueTx } from './pending-ops';
import { nudgeUpload } from '../ops-nudge';
import { submitOp } from '../write-gate';

/** أسماء الأعمدة والجداول لازم تكون معرّفات بسيطة قبل ما تدخل في SQL. */
const IDENTIFIER = /^[a-z_][a-z0-9_]*$/;

/** أقل واجهة محتاجينها من قاعدة الجهاز — بتخلي المحاولة قابلة للاختبار. */
export interface RetryTx {
  getOptional<T>(sql: string, params: unknown[]): Promise<T | null>;
  execute(sql: string, params: unknown[]): Promise<{ rowsAffected?: number }>;
}

export interface RetryDb {
  writeTransaction<T>(work: (tx: RetryTx) => Promise<T>): Promise<T>;
}

export function listFailed(): FailedUpload[] {
  return listFailedUploads();
}

export function ignoreFailed(entry: FailedUpload): void {
  removeFailedUpload(entry.key);
}

/** نتيجة إعادة المحاولة: المعرّف اللي هتتبعت بيه، أو السبب اللي منعها. */
export type RequeueOutcome = 'reissued' | 'requeued' | 'missing' | 'not-retryable';

export interface RequeueResult {
  outcome: RequeueOutcome;
  /** المعرّف اللي هتتبعت بيه المحاولة الجاية (جديد لو الأصلية اترفضت). */
  opId: string;
}

interface QueueRow {
  id: string;
  op_id: string;
  payload: string | null;
  status: string;
}

function payloadOf(raw: string | null): Record<string, unknown> {
  if (!raw) return {};
  try {
    const parsed: unknown = JSON.parse(raw);
    return (parsed ?? {}) as Record<string, unknown>;
  } catch {
    return {};
  }
}

/**
 * إعادة محاولة عملية من «حاول تاني».
 *
 * عدّاد المحاولات لازم يتصفّر: من غيره العملية بترجع `queued` و`attempts` لسه
 * 5، فالدورة الجاية بترجّعها `failed` فورًا من غير ما تتبعت — «حاول تاني» كان
 * مفيش أثر ليه (مراجعة ميوز 1، عالي-4).
 *
 * و`op_id` كمان (مراجعة جيمناي المتكيف، 24 ديسمبر): السيرفر بيسجّل المعرّف في
 * `applied_ops` **قبل** التحقق، فالرفض بيسجّله `rejected` وبيرجع `already_rejected`
 * لأي إعادة بنفس المعرّف — أي إن العملية المرفوضة كانت مستحيل تتبعت تاني.
 * الرفض معناه إن مفيش حاجة اتكتبت على السيرفر، فمعرّف جديد آمن ومش تنفيذ مزدوج.
 *
 * الحالة `failed` (استنفدت المحاولات والشبكة قطعت الرد) مختلفة: مش عارفين
 * السيرفر نفّذ ولا لأ، فبترجع **بنفس** المعرّف والسيرفر هو اللي يمنع التكرار.
 * العملية اللي خلصت (`done`) أو المستنية موافقة (`review`) ما بتترجعش خالص.
 */
export async function requeueOp(db: QueueTx, opId: string): Promise<RequeueResult> {
  const row = await db.getOptional<QueueRow>(`SELECT * FROM pending_ops WHERE id = ?`, [opId]);
  if (!row) return { outcome: 'missing', opId };

  const status = row.status ?? 'queued';
  if (status === 'queued') return { outcome: 'requeued', opId };
  // `done`/`review`: مفيش محاولة جديدة. معرّف جديد لعملية اتنفّذت = تنفيذ مزدوج.
  if (status !== 'rejected' && status !== 'failed') return { outcome: 'not-retryable', opId };

  const fresh = status === 'rejected';
  const nextId = fresh ? crypto.randomUUID() : opId;
  const payload = payloadOf(row.payload);
  if (fresh) payload.op_id = nextId;

  if (fresh) {
    await db.execute(
      `UPDATE pending_ops
          SET id = ?, op_id = ?, payload = ?, status = 'queued', last_error = NULL, attempts = 0
        WHERE op_id = ?`,
      [nextId, nextId, JSON.stringify(payload), opId],
    );
  } else {
    await db.execute(
      `UPDATE pending_ops SET status = 'queued', last_error = NULL, attempts = 0 WHERE op_id = ?`,
      [opId],
    );
  }
  return { outcome: fresh ? 'reissued' : 'requeued', opId: nextId };
}

/**
 * إعادة محاولة صف فاشل.
 * - حمولة فاضية = المحاولة مش ممكنة: الإدخال بيفضل مكانه (مفيش حذف صامت).
 * - وجود الصف هو الدليل على النجاح، مش `rowsAffected` (سلوكها مع UPDATE ناجح
 *   مش مضمون في كل نسخة من SQLite/PowerSync).
 * - أي فشل بيرمي، والإدخال بيفضل في القائمة عشان المستخدم يشوفه.
 */
export async function retryFailed(
  entry: FailedUpload,
  deps: { db?: RetryDb; nudge?: () => void } = {},
): Promise<void> {
  // عملية من طابور المرحلة 2: مفيش صف نعيد كتابته — بنرجّع العملية للطابور
  // وبنشيل الإدخال، والـconnector هيبعتها في الدورة الجاية. العملية اللي
  // السيرفر رفضها بتاخد `op_id` جديد (المعرّف القديم متسجّل `rejected` عند
  // السيرفر ومستحيل يتبعت تاني)، واللي فشلت لسبب مش معروف بترجع بمعرّفها.
  if (entry.op === 'OP') {
    const queue = (deps.db ?? getDb()) as unknown as QueueDb;
    // العملية ممكن تكون اتمسحت مع التنظيف، أو تكون خلصت خلاص: لازم نقول
    // للمستخدم، مش نعدّل صفر صف.
    const result = await requeueOp(queue, entry.rowId);
    if (result.outcome === 'missing') throw new Error('op-not-found');
    if (result.outcome === 'not-retryable') throw new Error('op-not-retryable');
    markQueueDirty();
    removeFailedUpload(entry.key);
    // رفع فوري: من غير الإشارة دي العملية بتستنى أول كتابة تانية.
    (deps.nudge ?? nudgeUpload)();
    return;
  }
  if (entry.table !== POC_TABLE) throw new Error('unsupported-table');
  const columns = Object.keys(entry.data).filter(
    (column) => column !== 'id' && IDENTIFIER.test(column),
  );
  if (columns.length === 0) throw new Error('retry-empty-payload');

  // واجهة PowerSync Transaction أوسع من RetryTx، فالكاست هنا شكلي.
  const db = deps.db ?? (getDb() as unknown as RetryDb);
  const values = columns.map((column) => entry.data[column] as string | number | null);
  const rowSql = `SELECT id FROM ${POC_TABLE} WHERE id = ?`;

  await db.writeTransaction(async (tx) => {
    const existing = await tx.getOptional<{ id: string }>(rowSql, [entry.rowId]);
    if (entry.op === 'PATCH') {
      // صف مش موجود محلياً = مفيش حاجة نعدّلها، والمحاولة فشلت.
      if (!existing) throw new Error('retry-row-missing');
      const assignments = columns.map((column) => `${column} = ?`).join(', ');
      await tx.execute(`UPDATE ${POC_TABLE} SET ${assignments} WHERE id = ?`, [
        ...values,
        entry.rowId,
      ]);
      return;
    }
    const allColumns = ['id', ...columns];
    const placeholders = allColumns.map(() => '?').join(', ');
    await tx.execute(
      `INSERT OR REPLACE INTO ${POC_TABLE} (${allColumns.join(', ')}) VALUES (${placeholders})`,
      [entry.rowId, ...values],
    );
    const written = await tx.getOptional<{ id: string }>(rowSql, [entry.rowId]);
    if (!written) throw new Error('retry-write-failed');
  });

  removeFailedUpload(entry.key);
}

/**
 * دفعة اتعلّقت أكتر من 24 ساعة على شراء ما وصلش (بند 2): القرار الأول اللي
 * الخطة بتطلبه — تتسجل دفعة غير مربوطة (`purchase_id = null`) بسبب في
 * `op_log`. العملية القديمة بتفضل في `pending_ops` بحالة `rejected` كسجل،
 * والجديدة بتاخد معرّف جديد (البوابة بتعتبر `op_id` القديم منتهي).
 */
export async function refileUnlinkedPayment(opId: string): Promise<boolean> {
  const row = await getDb().getOptional<{ payload: string | null; status: string }>(
    'SELECT payload, status FROM pending_ops WHERE op_id = ?',
    [opId],
  );
  const payload = payloadOf(row?.payload ?? null);
  // النوع والحالة بيتفحصوا هنا: أي عملية ليها أب (تعديل دين، شراء، إلغاء) كانت
  // هتتحول لدفعة نقدية جديدة لو اتسابت من غير فحص (جولة موس، عالي-3).
  if (payload.kind !== 'record_supplier_payment') return false;
  if (row?.status !== 'rejected') return false;
  const supplierId = typeof payload.supplier_id === 'string' ? payload.supplier_id : null;
  const amount = typeof payload.amount === 'number' ? payload.amount : null;
  const businessDate = typeof payload.business_date === 'string' ? payload.business_date : null;
  if (!supplierId || amount === null || !businessDate) return false;
  const note = typeof payload.note === 'string' ? payload.note : null;
  await submitOp('record_supplier_payment', {
    payment_id: crypto.randomUUID(),
    supplier_id: supplierId,
    purchase_id: null,
    amount,
    business_date: businessDate,
    note,
  });
  nudgeUpload();
  return true;
}

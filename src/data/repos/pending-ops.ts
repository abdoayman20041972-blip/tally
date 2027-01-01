/**
 * طابور العمليات على الجهاز (المرحلة 2، بند 2).
 *
 * `pending_ops` محلي بس (مش متزامن): العملية الواحدة صف واحد، وهو اللي بيتحوّل
 * لـ`apply_operation` مرة واحدة. الصفوف المتزامنة اللي اتكتبت مع العملية هي
 * القيمة المتفائلة بس، والـconnector بيسيبها (شوف `connector.ts`).
 *
 * العلامة `queueDirty` في localStorage بتخلي الـconnector يعرف إن فيه شغل مستني
 * من غير ما يقرا القاعدة في كل دورة رفع — وقاعدة الجهاز نفسها هي المصدر،
 * فالعلامة مجرد اختصار (لو ضاعت، أول دورة رفع بتلاقي الصفوف).
 */

import { getDb } from '../db';

const FLAG_KEY = 'tally.pending_ops.v1';

/**
 * الحالات: queued → (done | rejected | review | failed)، ومعاها `blocked`
 * (المرحلة 3، بند 5): عملية مستنية عملية تانية على نفس الفاتورة (مراجعة أو
 * رفع جاري). `blocked` بترجع `queued` لما القرار يوصل.
 */
export type OpStatus = 'queued' | 'done' | 'rejected' | 'review' | 'failed' | 'blocked';

export interface PendingOp {
  opId: string;
  kind: string;
  performedAt: string;
  payload: Record<string, unknown>;
  before: Record<string, Record<string, unknown>[]>;
  targets: { table: string; id: string }[];
  status: OpStatus;
  attempts: number;
  lastError: string | null;
  /** العملية اللي بتحجز دي (بند 5). */
  blockedBy: string | null;
  blockedAt: string | null;
  createdAt: string;
}

/** أقل واجهة محتاجينها من قاعدة الجهاز. */
export interface QueueTx {
  execute(sql: string, params: unknown[]): Promise<unknown>;
  getAll<T>(sql: string, params: unknown[]): Promise<T[]>;
  getOptional<T>(sql: string, params: unknown[]): Promise<T | null>;
}

export interface QueueDb extends QueueTx {
  writeTransaction<T>(work: (tx: QueueTx) => Promise<T>): Promise<T>;
}

export interface OpRow {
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
  created_at: string;
}

export function parseJson<T>(raw: string | null, fallback: T): T {
  if (!raw) return fallback;
  try {
    const parsed: unknown = JSON.parse(raw);
    return (parsed ?? fallback) as T;
  } catch {
    return fallback;
  }
}

export function parseOp(row: OpRow): PendingOp {
  return {
    opId: row.op_id,
    kind: row.kind,
    performedAt: row.performed_at,
    payload: parseJson<Record<string, unknown>>(row.payload, {}),
    before: parseJson<Record<string, Record<string, unknown>[]>>(row.before_json, {}),
    targets: parseJson<{ table: string; id: string }[]>(row.targets, []),
    status: (row.status as OpStatus) ?? 'queued',
    attempts: row.attempts ?? 0,
    lastError: row.last_error,
    blockedBy: row.blocked_by ?? null,
    blockedAt: row.blocked_at ?? null,
    createdAt: row.created_at,
  };
}

/** العلامة: فيه شغل في الطابور. */
export function queueDirty(): boolean {
  try {
    return localStorage.getItem(FLAG_KEY) === '1';
  } catch {
    // التخزين ممنوع: بنرجع true عشان الطابور ما يعلّقش، والقراءة من القاعدة بتحكم.
    return true;
  }
}

export function markQueueDirty(): void {
  try {
    localStorage.setItem(FLAG_KEY, '1');
  } catch {
    /* التخزين ممكن يكون ممنوع — القراءة من القاعدة بتحكم */
  }
}

export function clearQueueDirty(): void {
  try {
    localStorage.removeItem(FLAG_KEY);
  } catch {
    /* ignore */
  }
}

/** بيتنادى في أي كتابة جديدة داخل نفس معاملة العملية. */
export async function insertOp(
  tx: QueueTx,
  op: {
    opId: string;
    kind: string;
    performedAt: string;
    payload: Record<string, unknown>;
    before: Record<string, Record<string, unknown>[]>;
    targets: { table: string; id: string }[];
    userId?: string | null;
  },
): Promise<void> {
  // ختم زمني متزايد بالبناء: عمليتان في نفس الميلي ثانية كان ترتيبهما بيقع على
  // `op_id` العشوائي (UUID v4)، والجداول WITHOUT ROWID فمفيش rowid. بنبص على
  // آخر ختم ونزوّد عليه ميلي واحد، فترتيب الإدخال محفوظ دايمًا.
  //
  // **انحراف مقصود (بموافقة صاحب المشروع):** `created_at` هنا ختم ترتيب، مش
  // وقت إنشاء صادق — ممكن يكون متقدّم عن الساعة الحقيقية بميلي أو أكتر لو
  // الساعة رجعت لورا. ممنوع يُستخدم كوقت حقيقي في أي عرض أو تقرير؛ الوقت
  // الحقيقي هو `performed_at`. البديل النظيف عمود `seq` تصاعدي مع ترحيل مخطط
  // الجهاز، مؤجل بقرار: مخاطرة ترحيل خاطئ على طابور فيه عمليات مش مرسلة أكبر.
  const last = await tx.getOptional<{ last: string | null }>(
    'SELECT max(created_at) AS last FROM pending_ops',
    [],
  );
  const nowMs = Date.now();
  const lastMs = last?.last ? Date.parse(last.last) : Number.NaN;
  const createdAt = new Date(
    Number.isFinite(lastMs) && lastMs >= nowMs ? lastMs + 1 : nowMs,
  ).toISOString();
  await tx.execute(
    `INSERT OR IGNORE INTO pending_ops
       (id, op_id, kind, performed_at, payload, before_json, targets, status, attempts,
        last_error, user_id, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'queued', 0, NULL, ?, ?)`,
    [
      op.opId,
      op.opId,
      op.kind,
      op.performedAt,
      JSON.stringify(op.payload),
      JSON.stringify(op.before),
      JSON.stringify(op.targets),
      op.userId ?? null,
      createdAt,
    ],
  );
}

export async function listQueued(
  db: QueueTx,
  limit = 50,
  userId: string | null = null,
): Promise<PendingOp[]> {
  // الترتيب بـ`op_id` مش بـ`rowid`: جداول PowerSync المحلية بتتعمل `WITHOUT
  // ROWID`، فـ`rowid` مش موجود والاستعلام بيرمي «no such column: rowid».
  // `created_at` بقى متزايد بالبناء في `insertOp` (ميلي واحد على الأقل بين كل
  // عمليتين)، فـ`op_id` فاصل تعادل نظري بس مش عملي.
  const rows = await db.getAll<OpRow>(
    `SELECT * FROM pending_ops WHERE status = 'queued'
       AND (user_id = ? OR (? IS NULL AND user_id IS NULL))
     ORDER BY created_at, op_id LIMIT ?`,
    [userId, userId, limit],
  );
  return rows.map(parseOp);
}

export async function countQueued(db: QueueTx, userId: string | null = null): Promise<number> {
  const row = await db.getOptional<{ n: number }>(
    `SELECT count(*) AS n FROM pending_ops WHERE status = 'queued'
       AND (user_id = ? OR (? IS NULL AND user_id IS NULL))`,
    [userId, userId],
  );
  return row?.n ?? 0;
}

/**
 * شغل لسه مستني: اللي في الطابور + اللي محجوز ورا عملية في المراجعة.
 *
 * عدّاد الخروج لازم يشوف `blocked` كمان: العملية المحجوزة مالهاش مخرج لوحدها،
 * ولو مسحنا القاعدة أو خرجنا وهي محجوزة بتضيع بصمت (مراجعة ميوز، ع-19).
 */
export async function countPending(db: QueueTx, userId: string | null = null): Promise<number> {
  const row = await db.getOptional<{ n: number }>(
    `SELECT count(*) AS n FROM pending_ops WHERE status IN ('queued', 'blocked')
       AND (user_id = ? OR (? IS NULL AND user_id IS NULL))`,
    [userId, userId],
  );
  return row?.n ?? 0;
}

/**
 * تحديث حمولة العملية وهي لسه في الطابور (إعادة ترقيم الفاتورة): الحمولة
 * الجديدة بتتحفظ قبل إعادة الإرسال، فإعادة التشغيل بتكمّل بالرقم الجديد.
 */
export async function updateOpPayload(
  db: QueueTx,
  opId: string,
  payload: Record<string, unknown>,
): Promise<void> {
  await db.execute('UPDATE pending_ops SET payload = ? WHERE op_id = ?', [
    JSON.stringify(payload),
    opId,
  ]);
}

export async function markOp(
  db: QueueTx,
  opId: string,
  status: OpStatus,
  error: string | null = null,
): Promise<void> {
  await db.execute(`UPDATE pending_ops SET status = ?, last_error = ? WHERE op_id = ?`, [
    status,
    error,
    opId,
  ]);
}

export async function bumpAttempt(
  db: QueueTx,
  opId: string,
  error: string | null,
): Promise<number> {
  await db.execute(
    `UPDATE pending_ops SET attempts = coalesce(attempts, 0) + 1, last_error = ? WHERE op_id = ?`,
    [error, opId],
  );
  const row = await db.getOptional<{ attempts: number }>(
    `SELECT coalesce(attempts, 0) AS attempts FROM pending_ops WHERE op_id = ?`,
    [opId],
  );
  return row?.attempts ?? 0;
}

export { hasOpForTarget, listOpsByKind, listReviewOps, listReviewTargets } from './queue-review';

/**
 * آخر رفض على الفاتورة دي (`last_error` لأحدث عملية مرفوضة).
 *
 * الشاشة كانت بتسكت لما السيرفر يرفض `add_sale_line`: الصف المحلي بيترجع
 * بـ`reconcileOp` والسطر بيختفي من غير كلمة، فالمستخدم يحس إن التطبيق «مش
 * شغال». الاستعلام ده بيرجّع سبب الرفض عشان يظهر له بنص واضح.
 */
export async function lastRejectReason(saleId: string): Promise<string | null> {
  const rows = await getDb().getAll<{ last_error: string | null }>(
    `SELECT last_error FROM pending_ops
     WHERE status = 'rejected' AND json_extract(payload, '$.sale_id') = ?
     ORDER BY performed_at DESC LIMIT 1`,
    [saleId],
  );
  return rows[0]?.last_error ?? null;
}

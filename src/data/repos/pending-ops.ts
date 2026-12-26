import { getDb } from '../db';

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

interface OpRow {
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
       (id, op_id, kind, performed_at, payload, before_json, targets, status, attempts, last_error, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'queued', 0, NULL, ?)`,
    [
      op.opId,
      op.opId,
      op.kind,
      op.performedAt,
      JSON.stringify(op.payload),
      JSON.stringify(op.before),
      JSON.stringify(op.targets),
      createdAt,
    ],
  );
}

function defaultDb(): QueueDb {
  return getDb() as unknown as QueueDb;
}

export async function listQueued(db: QueueTx, limit = 50): Promise<PendingOp[]> {
  // الترتيب بـ`op_id` مش بـ`rowid`: جداول PowerSync المحلية بتتعمل `WITHOUT
  // ROWID`، فـ`rowid` مش موجود والاستعلام بيرمي «no such column: rowid».
  // `created_at` بقى متزايد بالبناء في `insertOp` (ميلي واحد على الأقل بين كل
  // عمليتين)، فـ`op_id` فاصل تعادل نظري بس مش عملي.
  const rows = await db.getAll<OpRow>(
    `SELECT * FROM pending_ops WHERE status = 'queued' ORDER BY created_at, op_id LIMIT ?`,
    [limit],
  );
  return rows.map(parseOp);
}

export async function countQueued(db: QueueTx): Promise<number> {
  const row = await db.getOptional<{ n: number }>(
    `SELECT count(*) AS n FROM pending_ops WHERE status = 'queued'`,
    [],
  );
  return row?.n ?? 0;
}

/**
 * شغل لسه مستني: اللي في الطابور + اللي محجوز ورا عملية في المراجعة.
 *
 * عدّاد الخروج لازم يشوف `blocked` كمان: العملية المحجوزة مالهاش مخرج لوحدها،
 * ولو مسحنا القاعدة أو خرجنا وهي محجوزة بتضيع بصمت (مراجعة ميوز، ع-19).
 */
export async function countPending(db: QueueTx): Promise<number> {
  const row = await db.getOptional<{ n: number }>(
    `SELECT count(*) AS n FROM pending_ops WHERE status IN ('queued', 'blocked')`,
    [],
  );
  return row?.n ?? 0;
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

/** فيه عملية (بأي حالة) لمست الصف ده؟ ده اللي بيميز صدى الكتابة عن صف قديم. */
export async function hasOpForTarget(db: QueueTx, table: string, id: string): Promise<boolean> {
  const row = await db.getOptional<{ n: number }>(
    `SELECT count(*) AS n FROM pending_ops WHERE targets LIKE ?`,
    [`%"id":"${id}"%`],
  );
  if (!row?.n) return false;
  // تأكيد الجدول كمان: نفس المعرّف ممكن يكون في جدول تاني.
  const rows = await db.getAll<{ targets: string }>(
    `SELECT targets FROM pending_ops WHERE targets LIKE ?`,
    [`%"id":"${id}"%`],
  );
  return rows.some((item) =>
    parseJson<{ table: string; id: string }[]>(item.targets, []).some(
      (target) => target.table === table && target.id === id,
    ),
  );
}

/** العمليات المستنية موافقة المالك — الشاشات بتقفل الحقل اللي بيتحكم فيه. */
/** حالة أحدث عملية لمست صفًا معيّنًا (`done`/`review`/`rejected`…) أو null. */
export async function opStatusForTarget(
  db: QueueTx,
  table: string,
  id: string,
): Promise<OpStatus | null> {
  const rows = await db.getAll<{ status: string; targets: string }>(
    `SELECT status, targets FROM pending_ops WHERE targets LIKE ? ORDER BY created_at DESC`,
    [`%"id":"${id}"%`],
  );
  const match = rows.find((row) =>
    parseJson<{ table: string; id: string }[]>(row.targets, []).some(
      (target) => target.table === table && target.id === id,
    ),
  );
  return (match?.status as OpStatus) ?? null;
}

export async function listReviewOps(
  db: QueueTx,
  options: { includeBlocked?: boolean } = {},
): Promise<PendingOp[]> {
  // `blocked` عمليات مستنية قرار برضه (اتقفلت لأن اللي قبلها في المراجعة).
  // حسم القرار لازم يشملها، وإلا تفضل عالقة للأبد (مراجعة هليوم، حرج-2).
  const statuses = options.includeBlocked ? `('review','blocked')` : `('review')`;
  const rows = await db.getAll<OpRow>(
    `SELECT * FROM pending_ops WHERE status IN ${statuses} ORDER BY created_at`,
    [],
  );
  return rows.map(parseOp);
}

/**
 * عمليات من نوع معيّن في حالة معيّنة — شاشات الإنشاء بتعرض منها كارت
 * «مستني الرفع» لأن نوع الإنشاء مالوش صف محلي.
 */
export async function listOpsByKind(
  kind: string,
  status: OpStatus = 'queued',
  db: QueueTx = defaultDb(),
): Promise<PendingOp[]> {
  const rows = await db.getAll<OpRow>(
    'SELECT * FROM pending_ops WHERE status = ? AND kind = ? ORDER BY created_at',
    [status, kind],
  );
  return rows.map(parseOp);
}

/** معرّفات الصفوف اللي عليها عملية مستنية موافقة المالك (الحقول دي مقفولة). */
export async function listReviewTargets(
  table: string,
  db: QueueTx = defaultDb(),
): Promise<string[]> {
  const ops = await listReviewOps(db);
  const ids = new Set<string>();
  for (const op of ops) {
    for (const target of op.targets) {
      if (target.table === table) ids.add(target.id);
    }
  }
  return [...ids];
}

/**
 * قراءات الطابور اللي بتخص صفوف المراجعة والقفل (مفصولة عن `pending-ops` عند
 * حد الـ300 سطر، والمنطق زي ما هو).
 */
import { getDb } from '../db';
import type { OpRow, OpStatus, PendingOp, QueueTx } from './pending-ops';
import { parseJson, parseOp } from './pending-ops';

export interface ReviewOp {
  opId: string;
  kind: string;
  payload: Record<string, unknown>;
  targets: { table: string; id: string }[];
  createdAt: string;
}

function defaultDb(): QueueTx {
  return getDb() as unknown as QueueTx;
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

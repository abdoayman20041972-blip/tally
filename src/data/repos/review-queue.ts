/**
 * طابور المراجعة على الجهاز (المرحلة 2، بند 9).
 *
 * المصدر هو `review_queue` المتزامنة: السيرفر بيكتب صف لما العملية تروح
 * `review`، والمالك بيشوف كل صفوف المحل والكاشير بيشوف صفوفه هو (سياسة 0029
 * والاستريم). الشاشة بتقرا المعلّق بس، والقرار بيروح `decide_review` على
 * السيرفر — القرار مش بيتاخد على الجهاز.
 *
 * لما القرار يرجع بالمزامنة، `settleReviewDecisions` بتقفل عملية الجهاز اللي
 * كانت مستنية: الموافقة بتخلي العملية `done` (القيمة بتنزل من السيرفر)،
 * والرفض بيرجّع الصفوف من اللقطة ويسجّل السبب في «فشل رفعه» — عشان صاحب
 * المحاولة يشوف ليه اترفضت.
 */
import { getDb } from '../db';
import { supabase } from '../supabase';
import { logError } from '../../infra/logger';
import { recordFailedUpload } from '../failed-uploads';
import { markUploadProblem } from '../sync-signal';
import { reconcileOp } from '../ops/reconcile';
import { opSpec } from '../ops/specs';
import { listReviewOps, markOp, type PendingOp, type QueueDb, type QueueTx } from './pending-ops';
import type { ReviewItem } from '../../domain/review-ops';

interface ReviewRow {
  op_id: string;
  kind: string;
  payload: string | null;
  before_snapshot: string | null;
  by: string | null;
  by_name: string | null;
  performed_at: string | null;
  reason: string | null;
  status: string;
  decision_note: string | null;
}

function parseJson(raw: string | null): Record<string, unknown> | null {
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

function toItem(row: ReviewRow): ReviewItem {
  return {
    opId: row.op_id,
    kind: row.kind,
    reason: row.reason ?? '',
    byName: row.by_name,
    performedAt: row.performed_at ?? '',
    note: row.decision_note,
    payload: parseJson(row.payload) ?? {},
    before: parseJson(row.before_snapshot),
  };
}

/**
 * العمليات المستنية قرار المالك في المحل، الأقدم الأول.
 * الاسم من `shop_members` بنفس طريقة سجل العمليات (0028).
 */
export async function listPendingReviewItems(shopId: string): Promise<ReviewItem[]> {
  const rows = await getDb().getAll<ReviewRow>(
    `SELECT r.op_id, r.kind, r.payload, r.before_snapshot, r."by", r.performed_at,
            r.reason, r.status, r.decision_note, m.display_name AS by_name
       FROM review_queue r
       LEFT JOIN shop_members m ON m.user_id = r."by" AND m.shop_id = r.shop_id
      WHERE r.shop_id = ? AND r.status = 'pending'
      ORDER BY r.performed_at`,
    [shopId],
  );
  return rows.map(toItem);
}

export type ReviewDecision = 'approve' | 'reject';

export interface DecisionReply {
  ok: boolean;
  /** كود السبب من السيرفر (`note_required`، `already_decided`، `owner_only` …). */
  reason: string;
}

/**
 * قرار المالك على السيرفر. مفيش قرار محلي: `decide_review` هي اللي بتقفل
 * الصف وبتنفّذ العملية (0031)، والجهاز بيستقبل النتيجة بالمزامنة.
 */
export async function decideReview(
  opId: string,
  decision: ReviewDecision,
  note: string | null,
): Promise<DecisionReply> {
  if (!supabase) return { ok: false, reason: 'no_client' };
  try {
    const { data, error, status } = await supabase.rpc('decide_review', {
      p_op_id: opId,
      p_decision: decision,
      p_note: note,
    });
    if (error) {
      logError('review.decide', error);
      return {
        ok: false,
        reason: status === 0 || status === undefined ? 'offline' : 'request_failed',
      };
    }
    const reply = (data ?? null) as { status?: string; reason?: string } | null;
    if (reply?.status === 'decided') return { ok: true, reason: '' };
    return { ok: false, reason: reply?.reason ?? 'unknown' };
  } catch (error) {
    logError('review.decide', error);
    return { ok: false, reason: navigator.onLine ? 'request_failed' : 'offline' };
  }
}

/**
 * الصف المحلي لسه على القيمة اللي اللقطة شافتها؟
 *
 * `true` = مفيش حد غيّرها من وقت المراجعة، فإرجاع اللقطة آمن. `false` = فيه قيمة
 * أحدث نزلت بالمزامنة، فمنرجعش لورا. الأنواع اللي مفيهاش مقارنة = `true`
 * (سلوك الرفض القديم).
 */
async function localStillMatches(
  db: QueueTx,
  op: PendingOp,
  snapshot: Record<string, unknown>,
): Promise<boolean> {
  try {
    if (op.kind === 'set_prices') {
      const items = Array.isArray(snapshot.items)
        ? (snapshot.items as Record<string, unknown>[])
        : [];
      for (const item of items) {
        const id = item.product_id;
        const price = item.price;
        if (typeof id !== 'string' || typeof price !== 'number') continue;
        const row = await db.getOptional<{ price: number | null }>(
          'SELECT price FROM products WHERE id = ?',
          [id],
        );
        if (!row) continue;
        if (Number(row.price ?? 0) !== Number(price)) return false;
      }
      return true;
    }
    if (op.kind === 'set_credit_limit' && 'credit_limit' in snapshot) {
      const target = op.targets[0];
      if (!target) return true;
      const row = await db.getOptional<{ credit_limit: number | null }>(
        'SELECT credit_limit FROM customers WHERE id = ?',
        [target.id],
      );
      if (!row) return true;
      const local = row.credit_limit === null ? null : Number(row.credit_limit);
      const snap = snapshot.credit_limit === null ? null : Number(snapshot.credit_limit);
      return local === snap;
    }
    return true;
  } catch (error) {
    logError('review.settle.compare', error);
    // مش عارفين: الأمان إننا ما نكتبش فوق الصف المحلي.
    return false;
  }
}

interface DecisionRow {
  status: string;
  decision_note: string | null;
  reason: string | null;
  before_snapshot: string | null;
}

const DECISION_SQL = `SELECT status, decision_note, reason, before_snapshot FROM review_queue WHERE op_id = ?`;

export interface SettleResult {
  approved: number;
  rejected: number;
}

/**
 * قفل عمليات الجهاز اللي كانت `review` بعد ما القرار يرجع.
 *
 * - `approved`: العملية اتنفّذت على السيرفر — الصفوف بتنزل بالمزامنة، فبنسيبها
 *   ونعلّم العملية `done` عشان الحقل يتفتح.
 * - `rejected`: الصفوف بترجع للحقيقة، والسبب اللي كتبه المالك بيتسجل في «فشل
 *   رفعه» عشان صاحب المحاولة يشوفه. الحقيقة دي هي `before_snapshot` بتاع صف
 *   المراجعة (لقطة السيرفر وقت التعارض) لو النوع بيعرف يقراها، مش `before_json`
 *   بتاع العملية: العملية كانت اتصالحت خلاص بـ`current` وقت ما دخلت المراجعة،
 *   والرجوع لـ`before_json` القديم بيكتب قيمة كاذبة فوق حقيقة السيرفر
 *   (مراجعة جيمناي هليوم حرج-3، وGLM عالي-2).
 * - `pending` أو صف لسه ما نزلش: مفيش حاجة نعملها.
 */
export async function settleReviewDecisions(deps: { db?: QueueDb } = {}): Promise<SettleResult> {
  const db = deps.db ?? (getDb() as unknown as QueueDb);
  const result: SettleResult = { approved: 0, rejected: 0 };
  const ops = await listReviewOps(db);

  for (const op of ops) {
    let decision: DecisionRow | null;
    try {
      decision = await db.getOptional<DecisionRow>(DECISION_SQL, [op.opId]);
    } catch (error) {
      logError('review.settle', error);
      return result;
    }
    if (!decision || decision.status === 'pending') continue;

    if (decision.status === 'approved') {
      await db.writeTransaction(async (tx: QueueTx) => {
        await markOp(tx, op.opId, 'done', null);
      });
      result.approved += 1;
      continue;
    }

    const reason = decision.decision_note ?? decision.reason ?? 'rejected';
    // لقطة السيرفر حقيقة وقت التعارض، مش وقت القرار: لو حد غيّر القيمة تاني
    // (جهاز تاني) بعد ما العملية دخلت المراجعة، الصف المحلي بقى أحدث من اللقطة،
    // وإرجاع اللقطة بيمسح التغيير الجديد (مراجعة ميوز، عالي-2).

    // لقطة السيرفر وقت التعارض، وبنفس شكل `current` اللي النوع بيفهمه. الأنواع
    // اللي مالهاش `restoreCurrent` (أو صف مراجعة من غير لقطة) بترجع لـ`before_json`.
    const snapshot = parseJson(decision.before_snapshot);
    const hasSnapshot = Boolean(snapshot && opSpec(op.kind)?.restoreCurrent);
    const usable =
      snapshot !== null && hasSnapshot && (await localStillMatches(db, op, snapshot));
    await db.writeTransaction(async (tx: QueueTx) => {
      // لقطة موجودة لكن الصف المحلي اتحرك بعدها: منلمسش الصف خالص. الرجوع
      // لـbefore_json هنا كان هيكتب قيمة أقدم من الاتنين.
      if (!hasSnapshot || usable) await reconcileOp(tx, op, usable && snapshot ? snapshot : null);
      await markOp(tx, op.opId, 'rejected', reason);
    });
    recordFailedUpload({
      op: 'OP',
      table: op.targets[0]?.table ?? 'pending_ops',
      rowId: op.opId,
      data: { kind: op.kind, op_id: op.opId },
      message: reason,
      attempts: op.attempts,
    });
    markUploadProblem();
    result.rejected += 1;
  }

  return result;
}

/**
 * تغيّر في المزامنة = احتمال وصول قرار أو صف مراجعة جديد.
 * الشاشة والمسار اللي بيقفل عمليات الجهاز بيقروا من هنا.
 */
/** عدد صفوف المراجعة المعلّقة على الجهاز — بما فيها اللي جاية من جهاز تاني. */
export async function countPendingReviewItems(): Promise<number> {
  const row = await getDb().getOptional<{ n: number }>(
    `SELECT count(*) AS n FROM review_queue WHERE status = 'pending'`,
    [],
  );
  return row?.n ?? 0;
}

export function watchReviewQueue(listener: () => void): () => void {
  return getDb().registerListener({ statusChanged: listener });
}

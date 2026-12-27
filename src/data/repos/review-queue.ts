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
import { localMatches, reconcileOp } from '../ops/reconcile';
import { opSpec } from '../ops/specs';
import { listReviewOps, markOp, type QueueDb, type QueueTx } from './pending-ops';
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
  state: string | null;
  decided_at: string | null;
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
    state: row.state ?? 'open',
    decidedAt: row.decided_at ?? null,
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
  return listReviewItems(shopId, 'pending');
}

/**
 * بطاقات المراجعة بحالتها (بند 7): «مستنية» = status pending (سواء state
 * open أو stale)، و«محسومة» = approved/rejected.
 */
export async function listReviewItems(
  shopId: string,
  filter: 'pending' | 'decided',
): Promise<ReviewItem[]> {
  // البطاقة المستبدَلة (superseded) مش شغل مفتوح: بعد إعادة تأسيس الأساس بتظهر
  // بطاقة جديدة، والقديمة كانت بتظهر جنبها وتفضل معلقة (مراجعة ميوز، عالي-14).
  // (م-17) `state` ممكن يكون null في صفوف قديمة، و`<> 'superseded'` على null
  // بيرجّع null فيسقط الصف.
  const where =
    filter === 'pending'
      ? "r.status = 'pending' AND coalesce(r.state, 'open') <> 'superseded'"
      : "r.status <> 'pending' OR coalesce(r.state, '') = 'superseded'";
  const rows = await getDb().getAll<ReviewRow>(
    `SELECT r.op_id, r.kind, r.payload, r.before_snapshot, r."by", r.performed_at,
            r.reason, r.status, r.state, r.decision_note, r.decided_at,
            m.display_name AS by_name
       FROM review_queue r
       LEFT JOIN shop_members m ON m.user_id = r."by" AND m.shop_id = r.shop_id
      WHERE r.shop_id = ? AND ` +
      where +
      `
      ORDER BY r.performed_at DESC`,
    [shopId],
  );
  return rows.map(toItem);
}

/**
 * «إعادة تأسيس الأساس» (بند 7): المالك بس، على بطاقة stale. السيرفر بيقرا
 * الأساس من جديد ويولّد محاولة جديدة مربوطة بالقديمة.
 */
export async function resetReviewBase(opId: string): Promise<DecisionReply> {
  if (!supabase) return { ok: false, reason: 'no_client' };
  try {
    const { data, error, status } = await supabase.rpc('reset_review_base', { p_op_id: opId });
    if (error) {
      logError('review.reset', error);
      return { ok: false, reason: status ? 'request_failed' : 'offline' };
    }
    const reply = (data ?? null) as { status?: string; reason?: string } | null;
    if (reply?.status === 'reset') return { ok: true, reason: '' };
    return { ok: false, reason: reply?.reason ?? 'unknown' };
  } catch (error) {
    logError('review.reset', error);
    return { ok: false, reason: navigator.onLine ? 'request_failed' : 'offline' };
  }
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
    // (م-17) `already_decided` بيرجع status=decided مع reason، فاعتباره نجاحًا كان
    // بيعرض توست نجاح على قرار ما اتنفّذش في النداء ده.
    if (reply?.status === 'decided' && reply.reason === 'already_decided') {
      return { ok: false, reason: 'already_decided' };
    }
    if (reply?.status === 'decided') return { ok: true, reason: '' };
    return { ok: false, reason: reply?.reason ?? 'unknown' };
  } catch (error) {
    logError('review.decide', error);
    return { ok: false, reason: navigator.onLine ? 'request_failed' : 'offline' };
  }
}

interface DecisionRow {
  status: string;
  state: string | null;
  decision_note: string | null;
  reason: string | null;
  before_snapshot: string | null;
}

const DECISION_SQL = `SELECT status, state, decision_note, reason, before_snapshot
  FROM review_queue WHERE op_id = ?`;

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
  // معاها الـblocked: قرار المالك لازم يحسمها هي كمان (مراجعة هليوم، حرج-2).
  const ops = await listReviewOps(db, { includeBlocked: true });

  for (const op of ops) {
    let decision: DecisionRow | null;
    try {
      decision = await db.getOptional<DecisionRow>(DECISION_SQL, [op.opId]);
    } catch (error) {
      logError('review.settle', error);
      return result;
    }
    if (!decision) continue;
    if (decision.status === 'pending') {
      // مستبدَلة ولسه pending معناها البديلة لسه ما اتحسمتش: قفلها `done` هنا
      // بيضيّع قرار الرفض لو البديلة اترفضت بعد كده، وبيفك قفل الفاتورة والتعديل
      // وهي معلّقة. السيرفر بيقفلها في كل مساراته، فنسيبها لحد ما يقفلها
      // (مراجعة ميوز، جولة 4 عالي-3).
      continue;
    }

    if (decision.status === 'approved') {
      await db.writeTransaction(async (tx: QueueTx) => {
        await markOp(tx, op.opId, 'done', null);
      });
      result.approved += 1;
      continue;
    }

    const rawNote = decision.decision_note ?? decision.reason ?? 'rejected';
    // ملاحظة السيرفر للصفوف المستبدَلة هي `superseded_by:<uuid>`؛ عرضها للكاشير
    // كما هي كان بيوري معرّف خام في «فشل رفعه» (مراجعة ميوز، جولة 3 عالي-2).
    const reason = rawNote.startsWith('superseded_by:') ? 'superseded' : rawNote;
    // لقطة السيرفر حقيقة وقت التعارض، مش وقت القرار: لو حد غيّر القيمة تاني
    // (جهاز تاني) بعد ما العملية دخلت المراجعة، الصف المحلي بقى أحدث من اللقطة،
    // وإرجاع اللقطة بيمسح التغيير الجديد (مراجعة ميوز، عالي-2).

    // لقطة السيرفر وقت التعارض، وبنفس شكل `current` اللي النوع بيفهمه. الأنواع
    // اللي مالهاش `restoreCurrent` (أو صف مراجعة من غير لقطة) بترجع لـ`before_json`.
    const snapshot = parseJson(decision.before_snapshot);
    const hasSnapshot = Boolean(snapshot && opSpec(op.kind)?.restoreCurrent);
    // المرجع: لقطة السيرفر لو موجودة، وإلا حمولة العملية نفسها. لو الصف المحلي
    // مش عليها، فيه قيمة أحدث نزلت بالمزامنة، فمنلمسش الصف خالص — الرجوع
    // لـbefore_json كان هيكتب قيمة أقدم من الاتنين (ميوز جولة 1 و2).
    // بنرجّع اللقطة بس لو الصف المحلي لسه عليها. لو اختلف، فيه قيمة أحدث نزلت
    // بالمزامنة (أو المصالحة ما حصلتش)، والقرار الآمن إننا منكتبش فوقه.
    // المرجع: اللقطة لو موجودة، وإلا حمولة العملية نفسها (اللي العملية كتبته).
    const stillMatches = await localMatches(
      db,
      op.kind,
      op.targets,
      hasSnapshot ? snapshot : op.payload,
    );
    await db.writeTransaction(async (tx: QueueTx) => {
      if (stillMatches) await reconcileOp(tx, op, hasSnapshot ? snapshot : null);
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
    `SELECT count(*) AS n FROM review_queue WHERE status = 'pending' AND state <> 'superseded'`,
    [],
  );
  return row?.n ?? 0;
}

export function watchReviewQueue(listener: () => void): () => void {
  return getDb().registerListener({ statusChanged: listener });
}

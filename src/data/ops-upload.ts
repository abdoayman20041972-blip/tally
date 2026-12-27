/**
 * رفع طابور العمليات (المرحلة 2، بند 2).
 *
 * العملية الواحدة بتتبعت `apply_operation` مرة واحدة. الرد بيحدد المصير:
 * - `applied` → الصف خلص، والقيمة المتفائلة بقت حقيقة.
 * - `rejected` → الصفوف بترجع فورًا (`reconcileOp`)، والسبب بيتسجل في
 *   «فشل رفعه» وفي سجل الأخطاء، والشارة بتبقى «مشكلة».
 * - `review` → القيمة الحقيقية بترجع من `current`، والعملية بتفضل `review`
 *   (شارة «مستنية موافقة المالك»، والحقل مقفول لحد الحسم)، والطابور بيكمّل.
 * - أي حاجة تانية → إعادة محاولة بنفس `op_id` (السيرفر بيمنع التنفيذ المزدوج).
 *
 * الخطأ المؤقت (شبكة/5xx/401/403/408/429) ما بيحرقش محاولات وما بيوقفش
 * العملية: بيطلع استثناء للـconnector يعيد الدورة بعد شوية.
 */
import { classifyUploadError } from './upload-errors';
import { markUploadOk, markUploadProblem } from './sync-signal';
import { recordFailedUpload } from './failed-uploads';
import { recordSyncIssue } from './sync-errors';
import { logError } from '../infra/logger';
import { reconcileOp } from './ops/reconcile';
import {
  PENDING_PARENT_REASON,
  isPendingParent,
  pendingParentExpired,
} from './ops/pending-parent';
import { readReply, type ApplyReply } from './ops/types';
import {
  bumpAttempt,
  clearQueueDirty,
  countQueued,
  listQueued,
  markOp,
  pruneOps,
  type PendingOp,
  type QueueDb,
  type QueueTx,
} from './repos/pending-ops';

const MAX_OP_ATTEMPTS = 5;

export interface OpRpcResult {
  data?: unknown;
  error?: unknown;
  status?: number;
}

export interface DrainDeps {
  db: QueueDb;
  /** نداء `apply_operation` — بيتحقن في الاختبارات. */
  call: (payload: Record<string, unknown>) => Promise<OpRpcResult>;
}

export interface DrainResult {
  applied: number;
  rejected: number;
  review: number;
  failed: number;
  /** عمليات مستنية الأب (شراء/مورد) ترفع الأول — مش فشل. */
  pendingParent: number;
  remaining: number;
}

/**
 * تفريغ واحد بس في المرة الواحدة.
 *
 * الطابور بيتملى من مسارين: دورة رفع PowerSync (صدى كتابة محلية على جدول
 * متزامن)، ونداء صريح بعد أي عملية (`nudgeUpload` في `ops-nudge.ts`) عشان
 * أنواع الإنشاء اللي مالهاش صف محلي. من غير القفل ده، إنشاء صنف بيتكتب وبعده
 * كتابة تانية = تفريغين متوازيين على نفس الصفوف.
 *
 * عملية بتتكتب والتفريغ شغال؟ بنسجل طلب دورة تانية بعده بدل ما نسيبها مستنية
 * الدورة الجاية — الطلب بيرجع نفس السلسلة، فاللي بينادي بيستنى آخر دورة.
 */
let drainChain: Promise<DrainResult> | null = null;
let rerunRequested = false;
let rerunDeps: DrainDeps | null = null;
/** سقف جولات التفريغ في النداء الواحد: 40 × 50 عملية = 2000 عملية. */
const MAX_DRAIN_PASSES = 40;

/** تفريغ الطابور بضمان إن مفيش تفريغين شغالين في نفس الوقت. */
export function requestDrain(deps: DrainDeps): Promise<DrainResult> {
  if (drainChain) {
    rerunRequested = true;
    rerunDeps = deps;
    return drainChain;
  }

  const chain = (async () => {
    let result = await drainPendingOps(deps);
    let passes = 1;
    // `remaining > 0` معناها الطابور أكبر من صفحة التفريغ (50): الجولة الجاية
    // بتكمّل بدل ما اللي فاضل يستنى أول كتابة تانية. العدادات بتتجمع، والـ
    // `remaining` من آخر جولة (هو اللي بيفضل في الطابور فعلاً).
    while ((rerunRequested || result.remaining > 0) && passes < MAX_DRAIN_PASSES) {
      rerunRequested = false;
      const next = rerunDeps ?? deps;
      rerunDeps = null;
      const pass = await drainPendingOps(next);
      result = {
        applied: result.applied + pass.applied,
        rejected: result.rejected + pass.rejected,
        review: result.review + pass.review,
        failed: result.failed + pass.failed,
        pendingParent: result.pendingParent + pass.pendingParent,
        remaining: pass.remaining,
      };
      passes += 1;
    }
    rerunRequested = false;
    rerunDeps = null;
    return result;
  })();
  drainChain = chain;
  const release = () => {
    if (drainChain === chain) drainChain = null;
  };
  void chain.then(release, release);
  return chain;
}

/** صف «فشل رفعه» للعملية: مفتاحه `op_id`، والسبب كود الرفض. */
function recordOpFailure(op: PendingOp, message: string, attempts: number): void {
  const first = op.targets[0];
  recordFailedUpload({
    op: 'OP',
    table: first?.table ?? 'pending_ops',
    rowId: op.opId,
    data: { kind: op.kind, op_id: op.opId },
    message,
    attempts,
  });
  recordSyncIssue(`${op.kind} ${op.opId}: ${message}`);
  markUploadProblem();
}

/** المصالحة وحالة العملية في معاملة واحدة: مفيش صف رجع من غير ما يتعلم. */
async function settle(
  db: QueueDb,
  op: PendingOp,
  status: 'done' | 'rejected' | 'review' | 'failed',
  reason: string,
  current: Record<string, unknown> | null,
): Promise<void> {
  await db.writeTransaction(async (tx: QueueTx) => {
    if (status !== 'done') await reconcileOp(tx, op, current);
    await markOp(tx, op.opId, status, reason || null);
  });
}

export async function drainPendingOps(deps: DrainDeps): Promise<DrainResult> {
  const result: DrainResult = {
    applied: 0,
    rejected: 0,
    review: 0,
    failed: 0,
    pendingParent: 0,
    remaining: 0,
  };
  const ops = await listQueued(deps.db);

  for (const op of ops) {
    if (op.attempts >= MAX_OP_ATTEMPTS) {
      // فشل نهائي = مصالحة زي الرفض: القيمة المتفائلة ما تفضلش حقيقة على الجهاز.
      await settle(deps.db, op, 'failed', op.lastError ?? 'max-attempts', null);
      recordOpFailure(op, op.lastError ?? 'max-attempts', op.attempts);
      result.failed += 1;
      continue;
    }

    let reply: OpRpcResult;
    try {
      reply = await deps.call(op.payload);
    } catch (error) {
      // الشبكة وقعت في نص النداء: نفس تصنيف الـconnector.
      const kind = classifyUploadError(error);
      if (kind === 'transient') throw error;
      const attempts = await bumpAttempt(deps.db, op.opId, String((error as Error).message));
      if (attempts < MAX_OP_ATTEMPTS) throw error;
      await settle(deps.db, op, 'failed', 'max-attempts', null);
      recordOpFailure(op, String((error as Error).message), attempts);
      result.failed += 1;
      continue;
    }

    if (reply.error) {
      const kind = classifyUploadError({ ...(reply.error as object), status: reply.status });
      if (kind === 'transient') {
        throw Object.assign(new Error('op-transient'), { status: reply.status });
      }
      const message = (reply.error as { message?: string }).message ?? 'op-error';
      const attempts = await bumpAttempt(deps.db, op.opId, message);
      if (kind === 'permanent' || attempts >= MAX_OP_ATTEMPTS) {
        await settle(deps.db, op, 'failed', message, null);
        recordOpFailure(op, message, attempts);
        result.failed += 1;
        continue;
      }
      throw Object.assign(new Error(message), { status: reply.status });
    }

    const { outcome, reason } = readReply((reply.data ?? null) as ApplyReply | null);
    if (outcome === 'applied') {
      await markOp(deps.db, op.opId, 'done', null);
      markUploadOk();
      result.applied += 1;
      continue;
    }
    if (outcome === 'rejected') {
      // الأب لسه ما اترفعش (شراء/مورد): العملية بتفضل في الطابور ومحاولة تانية
      // بعد ما الأب ينزل. بعد 24 ساعة بترجع رفض عادي وبتظهر في «فشل رفعه».
      if (
        isPendingParent(op.kind, op.payload, reason) &&
        !pendingParentExpired(op.createdAt, Date.now())
      ) {
        await markOp(deps.db, op.opId, 'queued', 'pending_parent');
        result.pendingParent += 1;
        continue;
      }
      const expiredParent =
        isPendingParent(op.kind, op.payload, reason) &&
        pendingParentExpired(op.createdAt, Date.now());
      // بعد 24 ساعة الكود بيبقى `pending_parent_expired` مش `not_found`: الشاشة
      // بتعرض القرارين اللي الخطة بتطلبهم (دفعة غير مربوطة، أو ربط بشراء).
      const settledReason = expiredParent ? PENDING_PARENT_REASON : reason;
      await settle(deps.db, op, 'rejected', settledReason, null);
      recordOpFailure(op, settledReason || 'rejected', op.attempts);
      result.rejected += 1;
      continue;
    }
    if (outcome === 'review') {
      const current = ((reply.data ?? {}) as ApplyReply).current ?? null;
      // إعادة إرسال عملية دخلت المراجعة خلاص بترجع `already_review` **من غير**
      // `current` (0031). المصالحة بـnull في الحالة دي بترجّع `before_json` القديم
      // فوق القيمة اللي السيرفر رجّعها أول مرة، فبنعلّم العملية `review` بس من غير
      // ما نلمس الصفوف (مراجعة جيمناي هليوم، عالي-8).
      if (current === null && reason === 'already_review') {
        await markOp(deps.db, op.opId, 'review', reason);
        markUploadOk();
        result.review += 1;
        continue;
      }
      await settle(deps.db, op, 'review', reason, current);
      // مش فشل: العملية اتحفظت للمالك، والطابور بيكمّل.
      markUploadOk();
      result.review += 1;
      continue;
    }

    // رد غير متوقع: إعادة بنفس op_id.
    logError('sync.operation', new Error(`unexpected-reply:${reason}`));
    throw Object.assign(new Error(`unexpected-reply:${reason}`), { status: 500 });
  }

  const remaining = await countQueued(deps.db);
  result.remaining = remaining;
  if (remaining === 0) clearQueueDirty();
  await pruneOps(deps.db);
  return result;
}

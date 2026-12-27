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
import { markUploadOk } from './sync-signal';
import { logError } from '../infra/logger';
import {
  applyReviewDecisions,
  blockLaterForCustomer,
  blockLaterForSale,
  cascadeRejectCustomer,
  gateBlockedOps,
  releaseAfterDone,
} from './op-gate';
import { pruneOps } from './repos/op-queries';
import { resequenceInQueue } from './ops/resequence';
import { readReply, type ApplyReply } from './ops/types';
import { recordOpFailure, settle } from './ops/settle';
import {
  bumpAttempt,
  clearQueueDirty,
  countQueued,
  listQueued,
  markOp,
  type PendingOp,
  type QueueDb,
} from './repos/pending-ops';
import { currentUserId } from './repos/identity';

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
  /** رقم جديد لفاتورة اتصل رقمها — بيتحقن في الاختبارات (بيقرا عدّاد الجهاز). */
  resequence?: (op: PendingOp) => Promise<Record<string, unknown> | null>;
}

export interface DrainResult {
  applied: number;
  rejected: number;
  review: number;
  failed: number;
  /** عمليات اتاخدلها رقم جديد بدل الرفض. */
  resequenced: number;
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
 * عملية بتتكتب والتفريغ شغال؟ بنسجل دورة تانية بعده بدل ما نسيبه مستني.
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
        resequenced: result.resequenced + pass.resequenced,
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

export async function drainPendingOps(deps: DrainDeps): Promise<DrainResult> {
  const result: DrainResult = {
    applied: 0,
    rejected: 0,
    review: 0,
    failed: 0,
    resequenced: 0,
    remaining: 0,
  };
  // (1) قرارات المراجعة اللي نزلت من السيرفر بتتستهلك الأول: الموافقة بترجّع
  // العملية المحجوزة، والرفض بيمسح سلسلة الفاتورة.
  await applyReviewDecisions(deps.db);
  // (2) حارس الترتيب: اللي ورا عملية في المراجعة بيتحجز (بند 5).
  await gateBlockedOps(deps.db);
  // طابور المستخدم الحالي بس: عملية حد تاني ما تترفعش بحسابه (بند 5).
  const userId = await currentUserId();
  const ops = await listQueued(deps.db, 50, userId);
  // الفواتير اللي دخلت المراجعة في الدورة دي: اللي بعدها اتحجز في القاعدة، لكن
  // اللقطة فوق اتعملت قبل الحجز — فبنعدّيها هنا بدل ما تترفع وراها في نفس الدورة.
  const blockedSales = new Set<string>();
  // عميل دخل المراجعة في الدورة دي: اللقطة اتعملت قبل الحجز، فبنعدّي اللي
  // بيشاور عليه هنا بدل ما يترفض `customer_not_found` نهائيًا (جولة 12).
  const blockedCustomers = new Set<string>();

  // كل نهاية غير «applied» بتحجز اللي بعدها على نفس الفاتورة: الرفض والفشل
  // النهائي والمراجعة بيسيبوا الفاتورة في حالة مش مؤكدة، واللي بعدها ما ينفعش
  // يترفع عليها في نفس الدورة.
  const blockAfter = async (targetSaleId: string | null, opId: string): Promise<void> => {
    await blockLaterForSale(deps.db, targetSaleId, opId);
    if (targetSaleId) blockedSales.add(targetSaleId);
  };

  /** عميل مرفوض أو فاشل: تابعاته بتترفض معاه، في أي مخرج من مخارج الحلقة. */
  const cascadeCustomer = async (op: PendingOp): Promise<void> => {
    if (op.kind !== 'create_customer') return;
    await cascadeRejectCustomer(deps.db, op.opId, op.opId);
    // اللقطة اتعملت قبل الرفض، فبنعدّي تابعاته هنا كمان.
    blockedCustomers.add(op.opId);
  };

  for (const op of ops) {
    const saleId = typeof op.payload.sale_id === 'string' ? op.payload.sale_id : null;
    if (saleId && blockedSales.has(saleId)) continue;
    const customerId = typeof op.payload.customer_id === 'string' ? op.payload.customer_id : null;
    if (customerId && blockedCustomers.has(customerId)) continue;
    if (op.attempts >= MAX_OP_ATTEMPTS) {
      // فشل نهائي = مصالحة زي الرفض: القيمة المتفائلة ما تفضلش حقيقة على الجهاز.
      await settle(deps.db, op, 'failed', op.lastError ?? 'max-attempts', null);
      await blockAfter(saleId, op.opId);
      await cascadeCustomer(op);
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
      await blockAfter(saleId, op.opId);
      await cascadeCustomer(op);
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
        await blockAfter(saleId, op.opId);
        await cascadeCustomer(op);
        recordOpFailure(op, message, attempts);
        result.failed += 1;
        continue;
      }
      throw Object.assign(new Error(message), { status: reply.status });
    }

    const { outcome, reason } = readReply((reply.data ?? null) as ApplyReply | null);
    if (outcome === 'applied') {
      await markOp(deps.db, op.opId, 'done', null);
      // الحجز مؤقت: اللي اترفض كان بيفضل محبوس للأبد.
      await releaseAfterDone(deps.db, op.kind, op.opId, saleId);
      markUploadOk();
      result.applied += 1;
      continue;
    }
    if (outcome === 'rejected') {
      // تعارض رقم الفاتورة: رقم جديد ونفس العملية، بدل ما الفاتورة تتمسح محليًا.
      if (deps.resequence && (await resequenceInQueue(deps.db, op, reason, deps.resequence))) {
        // اللي بعدها بيستنى: الفتح لسه ما اتبعتش برقمها الجديد (جولة 11).
        await blockAfter(saleId, op.opId);
        result.resequenced += 1;
        continue;
      }
      // رفض `lines_diverged` بيرجّع لقطة أسطر السيرفر — بتتطبق على الجهاز.
      const rejectedReply = (reply.data ?? {}) as ApplyReply;
      await settle(
        deps.db,
        op,
        'rejected',
        reason,
        rejectedReply.current ?? null,
        rejectedReply.lines ?? null,
      );
      await blockAfter(saleId, op.opId);
      // عميل مرفوض: اللي بيشاور عليه بيترفض معاه، مش يترفع ويترفض نهائيًا.
      await cascadeCustomer(op);
      recordOpFailure(op, reason || 'rejected', op.attempts);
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
        await blockAfter(saleId, op.opId);
        if (op.kind === 'create_customer') {
          await blockLaterForCustomer(deps.db, op.opId, op.opId);
          blockedCustomers.add(op.opId);
        }
        markUploadOk();
        result.review += 1;
        continue;
      }
      await settle(
        deps.db,
        op,
        'review',
        reason,
        current,
        ((reply.data ?? {}) as ApplyReply).lines ?? null,
      );
      // مش فشل: العملية اتحفظت للمالك، والطابور بيكمّل — بس مش على نفس
      // الفاتورة: اللي بعدها بيتحجز لحد القرار (بند 5).
      await blockAfter(saleId, op.opId);
      // عميل جديد دخل المراجعة: اللي بيشاور عليه بيستنى القرار، مش يترفض.
      if (op.kind === 'create_customer') {
        await blockLaterForCustomer(deps.db, op.opId, op.opId);
        blockedCustomers.add(op.opId);
      }
      markUploadOk();
      result.review += 1;
      continue;
    }

    // رد غير متوقع: إعادة بنفس op_id.
    logError('sync.operation', new Error(`unexpected-reply:${reason}`));
    throw Object.assign(new Error(`unexpected-reply:${reason}`), { status: 500 });
  }

  // عدّاد الفاضل بنفس شرط القراءة: من غير userId كان بيعدّ صفوف NULL بس،
  // فعملية معاد ترقيمها لصاحبها ما كانتش بتتحسب والتفريغ بيقف (جولة 11).
  const remaining = await countQueued(deps.db, userId);
  result.remaining = remaining;
  if (remaining === 0) clearQueueDirty();
  await pruneOps(deps.db);
  return result;
}

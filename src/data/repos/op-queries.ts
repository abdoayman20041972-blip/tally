/**
 * استعلامات الطابور للشاشات والحرّاس (المرحلة 2 و3).
 *
 * مقسومة من `pending-ops.ts` حسب المسؤولية (قاعدة الـ300 سطر): الكتابة
 * والقراءة الأساسية هناك، والاستعلامات اللي بتجاوب أسئلة الشاشات هنا.
 */
import { getDb } from '../db';
import { currentUserId } from './identity';
import {
  countQueued,
  listReviewOps,
  type PendingOp,
  type QueueDb,
  type QueueTx,
} from './pending-ops';

/**
 * حد أقصى للاحتفاظ: الصفوف المحسومة بتتشال بعد أسبوع.
 *
 * `failed` مستثناة: صاحبها لسه ما قررش («حاول تاني»/«تجاهل»)، ومسحها بيخلي
 * «حاول تاني» يعدّل صفر صف بصمت (مراجعة ميوز 1، عالي-4).
 */
export async function pruneOps(db: QueueTx): Promise<void> {
  const cutoff = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
  await db.execute(
    `DELETE FROM pending_ops WHERE status IN ('done', 'rejected') AND created_at < ?`,
    [cutoff],
  );
}

function defaultDb(): QueueDb {
  return getDb() as unknown as QueueDb;
}

/** نسخة مع قاعدة الجهاز الحقيقية — للاستخدام من الواجهة والشاشات. */
export async function listPendingReviews(): Promise<PendingOp[]> {
  return listReviewOps(defaultDb());
}

/** حقل بيتحكم فيه قرار معلّق؟ الشاشة بتقفله لحد ما المالك يحسم. */
export async function isFieldLocked(table: string, id: string): Promise<boolean> {
  const ops = await listReviewOps(defaultDb());
  return ops.some((op: PendingOp) =>
    op.targets.some(
      (target: { table: string; id: string }) => target.table === table && target.id === id,
    ),
  );
}

export async function pendingOpCount(): Promise<number> {
  return countQueued(defaultDb());
}

/**
 * عدد العمليات المستنية الرفع، مع تسامح مع مخطط أقدم من المرحلة 2.
 *
 * الجهاز اللي عليه بناء قديم (قبل `pending_ops`) مالهوش طابور عمليات أصلًا،
 * فغياب الجدول معناه صفر عمليات مش «مش عارف». أي فشل تاني بيطلع للنداء اللي
 * فوقه عشان يقرر (الخروج والتصفير بيقفلوا عند «مش عارف»).
 */
export async function pendingOpCountOrMissing(): Promise<number> {
  try {
    // الحارس (خروج/تصفير) بيعدّ كل ما لسه له تسوية على الجهاز: المستني الرفع،
    // والمستني قرار المالك (تسوية القرار بتحصل هنا)، والفاشل اللي ليه «حاول تاني»
    // (مراجعة ميوز، متوسط-1)، والمحجوز `blocked` ورا عملية في المراجعة.
    //
    // `blocked` كان ناقص هنا (مراجعة جيمناي هليوم، عالي-1): العملية المحجوزة
    // مالهاش مخرج لوحدها — بتستنى قرار، والقرار بيتحسم في `settleReviewDecisions`
    // اللي بينادي عليها التفريغ. من غير ما يتعدّ، الخروج والتصفير وملخص اليوم
    // بيشوفوا الطابور فاضي وهم مش فاضيين.
    // عزل بالمستخدم: طابور حد تاني على نفس الجهاز ما بيحبسش خروج الحالي
    // (مراجعة ميوز جولة 12). صفوف بلا صاحب بتتحسب لصاحب الجلسة لحد ما تتبنّى.
    const userId = await currentUserId();
    const row = await defaultDb().getOptional<{ n: number }>(
      `SELECT count(*) AS n FROM pending_ops ` +
        `WHERE status IN ('queued', 'review', 'failed', 'blocked') ` +
        `AND (user_id = ? OR (? IS NULL AND user_id IS NULL) OR user_id IS NULL)`,
      [userId, userId],
    );
    return row?.n ?? 0;
  } catch (error) {
    if (/no such table/i.test(String((error as { message?: string })?.message ?? ''))) return 0;
    throw error;
  }
}

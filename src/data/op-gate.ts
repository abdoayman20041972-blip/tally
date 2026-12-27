/**
 * حارس ترتيب الفاتورة وقرارات المراجعة (المرحلة 3، بند 5).
 *
 * القاعدة: الرفع بياخد أول عملية queued لكل فاتورة بس. لو العملية اللي قبلها
 * في المراجعة (أو محجوزة)، اللي بعدها بتتحول `blocked` لحد ما القرار يوصل.
 * الترتيب مضمون على مستوى الفاتورة، مش على مستوى الطابور كله.
 *
 * القرار بيوصل من `review_decisions` (متزامن):
 * - موافقة: العملية نفسها اتنفذت على السيرفر → `done`، واللي بعدها ترجع queued
 *   بـ`base_rev` من `rev_after` (مش rev محلي متوقع).
 * - رفض: العملية والمصالحة، واللي بعدها بيتشال من الطابور ويتعلم rejected
 *   بـ`cascade_of`، والصفوف المحلية بترجع لآخر حالة مؤكدة (`before_json`).
 */
import { reconcileOp } from './ops/reconcile';
import { listOpsForSale, markBlocked, patchPayload, releaseBlocked } from './repos/op-blocking';
import { markOp, parseOp, type QueueDb, type QueueTx } from './repos/pending-ops';

interface QueueRow {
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

function customerIdOf(payloadRaw: string): string | null {
  try {
    const payload = JSON.parse(payloadRaw) as { customer_id?: unknown };
    return typeof payload.customer_id === 'string' ? payload.customer_id : null;
  } catch {
    return null;
  }
}

function saleIdOf(payloadRaw: string): string | null {
  try {
    const payload = JSON.parse(payloadRaw) as { sale_id?: unknown };
    return typeof payload.sale_id === 'string' ? payload.sale_id : null;
  } catch {
    return null;
  }
}

/**
 * بيحوّل العمليات اللي ورا عملية في المراجعة إلى `blocked`.
 * بيتنادى قبل كل دورة رفع، فإعادة فتح التطبيق بترجّع نفس الترتيب.
 */
export async function gateBlockedOps(db: QueueDb): Promise<void> {
  const rows = await db.getAll<QueueRow>(
    `SELECT * FROM pending_ops WHERE status IN ('queued', 'review', 'blocked')
     ORDER BY created_at, op_id`,
    [],
  );
  const blocker = new Map<string, string>();
  for (const row of rows) {
    const saleId = saleIdOf(row.payload);
    if (!saleId) continue;
    const existing = blocker.get(saleId);
    if (existing) {
      if (row.status === 'queued') await markBlocked(db, row.op_id, existing);
      continue;
    }
    if (row.status === 'review' || row.status === 'blocked') blocker.set(saleId, row.op_id);
  }

  // عميل لسه في المراجعة: معرّفه هو `op_id` بتاع الإنشاء، فأي عملية بتشاور
  // عليه (`set_sale_customer`) بتستنى القرار. من غير كده بترفع وتترفض
  // `customer_not_found` نهائيًا والعميل يفضل معلّق (مراجعة ميوز جولة 11).
  const pendingCustomers = new Set<string>();
  for (const row of rows) {
    if (row.kind !== 'create_customer') continue;
    if (row.status === 'review' || row.status === 'blocked') pendingCustomers.add(row.op_id);
  }
  if (pendingCustomers.size > 0) {
    for (const row of rows) {
      if (row.status !== 'queued') continue;
      const customerId = customerIdOf(row.payload);
      if (customerId && pendingCustomers.has(customerId)) {
        await markBlocked(db, row.op_id, customerId);
      }
    }
  }
}

/** بعد ما عملية تدخل المراجعة: اللي بعدها على نفس الفاتورة بيتحجز. */
export async function blockLaterForSale(
  db: QueueDb,
  saleId: string | null,
  opId: string,
): Promise<void> {
  if (!saleId) return;
  const ops = await listOpsForSale(db, saleId);
  let seen = false;
  for (const op of ops) {
    if (op.opId === opId) {
      seen = true;
      continue;
    }
    if (seen && op.status === 'queued') await markBlocked(db, op.opId, opId);
  }
}

/** بعد ما `create_customer` تدخل المراجعة: كل عملية بتشاور على العميل بتتحجز. */
export async function blockLaterForCustomer(
  db: QueueDb,
  customerId: string,
  opId: string,
): Promise<void> {
  const rows = await db.getAll<QueueRow>(`SELECT * FROM pending_ops WHERE status = 'queued'`, []);
  for (const row of rows) {
    if (row.op_id === opId) continue;
    if (customerIdOf(row.payload) === customerId) await markBlocked(db, row.op_id, opId);
  }
}

/**
 * بعد ما العملية تخلص بنجاح: اللي اتحجز وراها بيرجع للطابور.
 *
 * الحجز مؤقت بطبيعته (التابع مستني نتيجة الأصل)، ومن غير التحرير ده بيفضل
 * محبوس للأبد: إعادة الترقيم كانت بتحجز تابعات الفاتورة وما بتحرّرهاش،
 * والعميل الجديد نفسه الكلام (مراجعة ميوز جولة 12).
 */
export async function releaseAfterDone(
  db: QueueDb,
  kind: string,
  opId: string,
  saleId: string | null,
): Promise<void> {
  if (saleId) {
    for (const next of await listOpsForSale(db, saleId)) {
      if (next.status === 'blocked') await releaseBlocked(db, next.opId);
    }
  }
  if (kind !== 'create_customer') return;
  const waiting = await db.getAll<QueueRow>(
    `SELECT * FROM pending_ops WHERE status = 'blocked'`,
    [],
  );
  for (const row of waiting) {
    if (customerIdOf(row.payload) === opId) await releaseBlocked(db, row.op_id);
  }
}

/**
 * رفض عميل: كل عملية بتشاور عليه بتترفض معاه.
 *
 * من غير كده بتفضل `queued` في نفس اللقطة وتترفع، فتترفض `customer_not_found`
 * نهائيًا — يعني سطر أو إتمام فاتورة بيضيع بسبب عميل اترفض (جولة 13).
 */
export async function cascadeRejectCustomer(
  db: QueueDb,
  customerId: string,
  opId: string,
): Promise<void> {
  const rows = await db.getAll<QueueRow>(
    `SELECT * FROM pending_ops WHERE status IN ('queued', 'blocked')`,
    [],
  );
  for (const row of rows) {
    if (row.op_id === opId) continue;
    if (customerIdOf(row.payload) !== customerId) continue;
    const next = parseOp(row);
    await db.writeTransaction(async (tx: QueueTx) => {
      await reconcileOp(tx, next, null);
      await markOp(tx, next.opId, 'rejected', `cascade_of:${opId}`);
    });
  }
}

export interface DecisionResult {
  approved: number;
  rejected: number;
}

/**
 * بيستهلك قرارات المراجعة اللي نزلت من السيرفر.
 * بيتنادى من دورة المزامنة ومن بداية الجلسة.
 */
export async function applyReviewDecisions(db: QueueDb): Promise<DecisionResult> {
  const result: DecisionResult = { approved: 0, rejected: 0 };
  const rows = await db.getAll<QueueRow>(
    `SELECT * FROM pending_ops WHERE status IN ('review', 'blocked') ORDER BY created_at, op_id`,
    [],
  );
  // اللي اتصالح خلاص في السلسلة ما يتصالحش تاني لما قراره هو يوصل: اللقطة فوق
  // اتعملت قبل أي حسم، فالقرار التاني كان بيرجّع `before_json` فوق حالة اترجعت
  // بالفعل ويرجّع rev وهمي (مراجعة ميوز جولة 3).
  const handled = new Set<string>();

  for (const row of rows) {
    if (handled.has(row.op_id)) continue;
    const op = parseOp(row);
    const decision = await db.getOptional<{
      decision: string;
      rev_after: number | null;
    }>('SELECT decision, rev_after FROM review_decisions WHERE op_id = ?', [op.opId]);
    if (!decision) continue;

    const saleId = typeof op.payload.sale_id === 'string' ? op.payload.sale_id : null;

    if (decision.decision === 'approved') {
      if (op.status === 'review') {
        await markOp(db, op.opId, 'done', null);
        result.approved += 1;
      }
      // اللي بعدها: ترجع queued، وأول واحدة تاخد rev_after.
      //
      // الترتيب مقصود (مراجعة ميوز جولة 13): الترقيع لازم يحصل **قبل** التحرير
      // العام، وإلا `releaseAfterDone` بتحرّر الكل والحلقة ما بتلاقيش محجوز
      // فـ`base_rev` ما بياخدش `rev_after` أبدًا — تراجع صامت في مسار الموافقة
      // في الحالة اللي الفاتورة اتغيّرت أثناء المراجعة.
      const later = saleId ? await listOpsForSale(db, saleId) : [];
      let patched = false;
      for (const next of later) {
        if (next.status !== 'blocked') continue;
        await releaseBlocked(db, next.opId);
        if (!patched && decision.rev_after !== null) {
          await patchPayload(db, next.opId, { base_rev: decision.rev_after });
          patched = true;
        }
      }
      await releaseAfterDone(db, op.kind, op.opId, saleId);
      continue;
    }

    // رفض: العملية ترجع rejected بمصالحة، واللي بعدها cascade.
    await db.writeTransaction(async (tx: QueueTx) => {
      if (!saleId) {
        // عميل مرفوض: اللي بيشاور عليه بيترفض معاه، وإلا بيفضل محجوز للأبد.
        if (op.kind === 'create_customer') {
          const waiting = await tx.getAll<QueueRow>(
            `SELECT * FROM pending_ops WHERE status IN ('queued', 'blocked')`,
            [],
          );
          for (const row of waiting) {
            if (row.op_id === op.opId) continue;
            if (customerIdOf(row.payload) !== op.opId) continue;
            const next = parseOp(row);
            await reconcileOp(tx, next, null);
            await markOp(tx, next.opId, 'rejected', `cascade_of:${op.opId}`);
            handled.add(next.opId);
          }
        }
        if (op.status === 'review') {
          await reconcileOp(tx, op, null);
          await markOp(tx, op.opId, 'rejected', 'review_rejected');
        }
        return;
      }
      const later = await listOpsForSale(tx, saleId);
      // `review` معاهم: العملية اللي بعدها ممكن تكون دخلت المراجعة هي كمان قبل
      // ما القرار ده يوصل، ولو ما اتشالتش بتفضل معلّقة على فاتورة اترفضت.
      const chain = later.filter(
        (next) =>
          next.opId !== op.opId &&
          (next.status === 'blocked' || next.status === 'queued' || next.status === 'review'),
      );
      // التابعة الأول وبالترتيب العكسي: كل مصالحة بترجّع لقطة `before_json` بتاعتها،
      // ولو الأصلية اترجعت قبلهم كانوا هيترجعوا فوق حالة مش موجودة.
      for (const next of [...chain].reverse()) {
        await reconcileOp(tx, next, null);
        await markOp(tx, next.opId, 'rejected', `cascade_of:${op.opId}`);
        handled.add(next.opId);
      }
      if (op.status === 'review') {
        await reconcileOp(tx, op, null);
        await markOp(tx, op.opId, 'rejected', 'review_rejected');
      }
    });
    result.rejected += 1;
  }

  return result;
}

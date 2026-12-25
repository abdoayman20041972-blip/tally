/**
 * الرصيد الافتتاحي للعميل (المرحلة 2، بند 8): تسجيله وإلغاؤه وقراءة حالته.
 *
 * مقسوم عن `customers.ts` عشان قاعدة الـ300 سطر، ولأن ده الملف الوحيد اللي
 * بيمسك قيد `opening_balance` في الدفتر. القراءة من القاعدة المحلية، والكتابة
 * كلها من بوابة الكتابة الواحدة (`submitOp`) بنوعي العقد في 0031 و0033.
 */
import { getDb } from '../db';
import { submitOp } from '../write-gate';
import type { QueueDb, QueueTx } from './pending-ops';
import type { CustomerDeps, CustomerReadDb } from './customers';

function readDb(db?: CustomerReadDb): CustomerReadDb {
  return db ?? (getDb() as unknown as CustomerReadDb);
}

function writeDeps(deps: CustomerDeps): { db?: QueueDb; nudge?: () => void } {
  const out: { db?: QueueDb; nudge?: () => void } = {};
  if (deps.db) out.db = deps.db;
  if (deps.nudge) out.nudge = deps.nudge;
  return out;
}

/** عملاء عندهم قيد افتتاحي خلاص — القيد التاني بيرجع `opening_balance_exists`. */
export async function listOpeningBalanceCustomerIds(
  shopId: string,
  db?: CustomerReadDb,
): Promise<string[]> {
  const rows = await readDb(db).getAll<{ customer_id: string }>(
    `SELECT DISTINCT customer_id FROM customer_ledger
      WHERE shop_id = ? AND reason = 'opening_balance'`,
    [shopId],
  );
  return rows.map((row) => row.customer_id);
}

/** معرّفات العملاء اللي عليهم عملية من نوع معيّن لسه في الطابور. */
async function pendingCustomerIdsOfKind(kind: string, db?: QueueTx): Promise<string[]> {
  const queue = db ?? (getDb() as unknown as QueueDb);
  const rows = await queue.getAll<{ payload: string }>(
    `SELECT payload FROM pending_ops
      WHERE kind = ? AND status IN ('queued', 'review')`,
    [kind],
  );
  const ids = new Set<string>();
  for (const row of rows) {
    try {
      const payload: unknown = JSON.parse(row.payload);
      const id = (payload as { customer_id?: unknown } | null)?.customer_id;
      if (typeof id === 'string') ids.add(id);
    } catch {
      /* حمولة مش JSON: مفيش معرّف نستخرجه */
    }
  }
  return [...ids];
}

/**
 * عملاء عليهم `record_opening_balance` لسه في الطابور (مستني الرفع أو قرار
 * المالك). الزرار بيتخفي زيهم زي اللي اتسجل قيدهم خلاص، وإلا المستخدم يبعت
 * قيد تاني أوفلاين ويرجع بـ`opening_balance_exists` (مراجعة جيمناي هليوم، عالي-9).
 */
export async function listPendingOpeningBalanceIds(db?: QueueTx): Promise<string[]> {
  return pendingCustomerIdsOfKind('record_opening_balance', db);
}

/**
 * عملاء إلغاؤهم مش مسموح دلوقتي لأن فيه إلغاء سابق لسه ما نزلش على الجهاز:
 *
 * - `queued` / `review` / `failed`: العملية نفسها مستنية.
 * - `rejected`: مالهاش لازمة هنا — السيرفر ما نفّذش قطعًا، والقيد لسه مكانه،
 *   وإلغاء جديد بالـ`ledger_id` آمن. حجبها كان بيخفي الزرار أسبوع (لحد
 *   `pruneOps`) ونص «مستني الرفع» بيقول حاجة غلط (مراجعة ميوز، متوسط-جديد-1).
 * - `done`: السيرفر نفّذها، بس الحذف لسه ما وصلش بالمزامنة والقيد لسه في
 *   القاعدة المحلية. من غير الحالة دي الزرار كان بيرجع يظهر في الفترة دي
 *   ودوسة تانية بتبعت إلغاء على قيد اتشال (مراجعة ميوز، جولة 5، متوسط-2).
 *   ولو اتشال بالمزامنة، العميل بيخرج من `listCancellableOpeningBalances` أصلًا.
 */
export async function listBlockedOpeningCancelCustomerIds(db?: QueueTx): Promise<string[]> {
  const queue = db ?? (getDb() as unknown as QueueDb);
  const rows = await queue.getAll<{ payload: string; status: string }>(
    `SELECT payload, status FROM pending_ops WHERE kind = 'cancel_opening_balance'`,
    [],
  );
  const blocked = new Set<string>();
  for (const row of rows) {
    let payload: { customer_id?: unknown; ledger_id?: unknown } | null = null;
    try {
      payload = JSON.parse(row.payload) as { customer_id?: unknown; ledger_id?: unknown };
    } catch {
      continue;
    }
    const customerId = payload?.customer_id;
    if (typeof customerId !== 'string') continue;
    if (row.status === 'rejected') continue;
    if (row.status !== 'done') {
      blocked.add(customerId);
      continue;
    }
    const ledgerId = payload?.ledger_id;
    if (typeof ledgerId !== 'string') continue;
    const still = await queue.getOptional<{ id: string }>(
      'SELECT id FROM customer_ledger WHERE id = ?',
      [ledgerId],
    );
    if (still) blocked.add(customerId);
  }
  return [...blocked];
}

/** عميل مسموح بإلغاء رصيده الافتتاحي، والقيد اللي هيتشال بعينه. */
export interface OpeningCancelTarget {
  customerId: string;
  /** معرّف القيد الافتتاحي على الجهاز — الحمولة بتحمله عشان السيرفر يحذف هو بالذات. */
  ledgerId: string;
}

/**
 * العملاء اللي إلغاء رصيدهم الافتتاحي مسموح دلوقتي: قيد افتتاحي واحد وبس في
 * الدفتر، ومفيش أي قيد تاني.
 *
 * ده نفس شرط السيرفر في 0033 (`opening_balance_has_entries`)، بس محسوب على
 * القاعدة المحلية عشان الزرار ما يظهرش في حالة السيرفر هيرفضها. السيرفر بيفضل
 * هو الحكم: الحالة ممكن تتغيّر بين القراءة والرفع.
 */
export async function listCancellableOpeningBalances(
  shopId: string,
  db?: CustomerReadDb,
): Promise<OpeningCancelTarget[]> {
  const rows = await readDb(db).getAll<{ customer_id: string; ledger_id: string }>(
    `SELECT l.customer_id, MIN(l.id) AS ledger_id
       FROM customer_ledger l
      WHERE l.shop_id = ?
      GROUP BY l.customer_id
     HAVING COUNT(*) = 1
        AND MAX(CASE WHEN l.reason = 'opening_balance' THEN 1 ELSE 0 END) = 1`,
    [shopId],
  );
  return rows.map((row) => ({ customerId: row.customer_id, ledgerId: row.ledger_id }));
}

export interface OpeningBalanceInput {
  customerId: string;
  /** بالقروش: موجب = عليه، سالب = له. الصفر مرفوض. */
  amount: number;
  /** YYYY-MM-DD بتوقيت القاهرة. */
  businessDate: string;
  note?: string | null;
}

/** رصيد افتتاحي (مالك بس): قيد واحد لكل عميل، ومش بيدخل مبيعات ولا نقدي. */
export async function recordOpeningBalance(
  input: OpeningBalanceInput,
  deps: CustomerDeps = {},
): Promise<string> {
  const values: Record<string, unknown> = {
    customer_id: input.customerId,
    amount: input.amount,
    business_date: input.businessDate,
  };
  if (input.note !== undefined) values.note = input.note;
  const { opId } = await submitOp('record_opening_balance', values, writeDeps(deps));
  return opId;
}

/**
 * إلغاء الرصيد الافتتاحي (مالك بس): مسح للقيد عشان يتكتب من جديد صح.
 *
 * مسموح طول ما العميل مالوش قيود تانية — والسيرفر بيرفض غير كده
 * (`opening_balance_has_entries`) لأن التصحيح بعد وجود قيود لازم يكون قيد
 * تعديل في المرحلة 3، مش مسح (قرار المالك، 24 ديسمبر).
 */
export async function cancelOpeningBalance(
  target: OpeningCancelTarget,
  deps: CustomerDeps = {},
): Promise<string> {
  const { opId } = await submitOp(
    'cancel_opening_balance',
    { customer_id: target.customerId, ledger_id: target.ledgerId },
    writeDeps(deps),
  );
  return opId;
}

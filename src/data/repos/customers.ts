/**
 * عملاء المحل (المرحلة 2، بند 8): القراءة من القاعدة المحلية، والكتابة كلها
 * من بوابة الكتابة الواحدة (`submitOp`) بأنواع عقد 0031 — مفيش كتابة مباشرة
 * على `customers` أو `customer_ledger`.
 *
 * الرصيد = Σ `customer_ledger.amount` (خطة 6.4)، ومفيش عمود رصيد على السيرفر
 * بيتكتب، فالحساب هنا في استعلام القراءة.
 */
import { getDb } from '../db';
import { submitOp } from '../write-gate';
import { listQueued, listReviewOps, type QueueDb, type QueueTx } from './pending-ops';
import type { CustomerRow } from '../../domain/customers';

/** أقل واجهة قراءة محتاجينها (بتخلي الشاشة تتختبر من غير قاعدة حقيقية). */
export interface CustomerReadDb {
  getAll<T>(sql: string, params: unknown[]): Promise<T[]>;
}

export interface CustomerDeps {
  db?: QueueDb;
  /** إشارة الرفع بعد العملية — بتتحقن في الاختبارات (الافتراضي من البوابة). */
  nudge?: () => void;
}

interface CustomerDbRow {
  id: string;
  name: string;
  phone: string | null;
  note: string | null;
  credit_limit: number | null;
  active: number | boolean;
  balance: number | null;
}

function readDb(db?: CustomerReadDb): CustomerReadDb {
  return db ?? (getDb() as unknown as CustomerReadDb);
}

/**
 * كل عملاء المحل بترتيب الاسم، ومعاهم الرصيد. الفلتر بالمحل مش زيادة: القاعدة
 * المحلية ممكن يكون فيها صفوف محل تاني من حساب سابق على نفس الجهاز.
 */
export async function listCustomers(shopId: string, db?: CustomerReadDb): Promise<CustomerRow[]> {
  const rows = await readDb(db).getAll<CustomerDbRow>(
    `SELECT c.id, c.name, c.phone, c.note, c.credit_limit, c.active,
            COALESCE((SELECT SUM(l.amount) FROM customer_ledger l
                       WHERE l.customer_id = c.id AND l.shop_id = c.shop_id), 0) AS balance
       FROM customers c
      WHERE c.shop_id = ?
      ORDER BY c.name`,
    [shopId],
  );
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    phone: row.phone,
    note: row.note,
    // null و0 بيتحفظوا زي ما هما: الحالة نوع مش رقم (بند 1).
    creditLimit:
      row.credit_limit === null || row.credit_limit === undefined ? null : Number(row.credit_limit),
    active: Boolean(row.active),
    balance: Number(row.balance ?? 0),
  }));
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
 * عملاء عليهم `cancel_opening_balance` لسه في الطابور — الزرار بيتخفي زيهم،
 * وإلا المالك يدوس تاني أوفلاين ويبعت إلغاء مكرر يترفض بعدين.
 */
export async function listPendingOpeningBalanceCancelIds(db?: QueueTx): Promise<string[]> {
  return pendingCustomerIdsOfKind('cancel_opening_balance', db);
}

/**
 * العملاء اللي إلغاء رصيدهم الافتتاحي مسموح دلوقتي: قيد افتتاحي واحد وبس في
 * الدفتر، ومفيش أي قيد تاني.
 *
 * ده نفس شرط السيرفر في 0033 (`opening_balance_has_entries`)، بس محسوب على
 * القاعدة المحلية عشان الزرار ما يظهرش في حالة السيرفر هيرفضها. السيرفر بيفضل
 * هو الحكم: الحالة ممكن تتغيّر بين القراءة والرفع.
 */
export async function listCancellableOpeningBalanceIds(
  shopId: string,
  db?: CustomerReadDb,
): Promise<string[]> {
  const rows = await readDb(db).getAll<{ customer_id: string }>(
    `SELECT l.customer_id
       FROM customer_ledger l
      WHERE l.shop_id = ?
      GROUP BY l.customer_id
     HAVING COUNT(*) = 1
        AND MAX(CASE WHEN l.reason = 'opening_balance' THEN 1 ELSE 0 END) = 1`,
    [shopId],
  );
  return rows.map((row) => row.customer_id);
}

/** عميل لسه مستني الرفع: الإنشاء مالوش صف محلي، فالكارت بيتقرا من الطابور. */
export interface PendingCustomer {
  opId: string;
  name: string;
  phone: string | null;
  note: string | null;
  performedAt: string;
}

function textOf(value: unknown): string | null {
  return typeof value === 'string' && value.trim() !== '' ? value : null;
}

export async function listPendingCustomerCreates(db?: QueueTx): Promise<PendingCustomer[]> {
  const queue = db ?? (getDb() as unknown as QueueDb);
  const ops = await listQueued(queue);
  return ops
    .filter((op) => op.kind === 'create_customer')
    .map((op) => ({
      opId: op.opId,
      name: textOf(op.payload.name) ?? '',
      phone: textOf(op.payload.phone),
      note: textOf(op.payload.note),
      performedAt: op.performedAt,
    }));
}

/** عملاء عليهم عملية مستنية موافقة المالك — الحقل بيتقفل لحد الحسم. */
export async function listLockedCustomerIds(db?: QueueTx): Promise<string[]> {
  const queue = db ?? (getDb() as unknown as QueueDb);
  const ops = await listReviewOps(queue);
  const ids = new Set<string>();
  for (const op of ops) {
    for (const target of op.targets) {
      if (target.table === 'customers') ids.add(target.id);
    }
  }
  return [...ids];
}

export interface CustomerInput {
  name: string;
  /** `null` صريح = امسح القيمة، والغياب = سيبها زي ما هي. */
  phone?: string | null;
  note?: string | null;
}

function writeDeps(deps: CustomerDeps): { db?: QueueDb; nudge?: () => void } {
  const out: { db?: QueueDb; nudge?: () => void } = {};
  if (deps.db) out.db = deps.db;
  if (deps.nudge) out.nudge = deps.nudge;
  return out;
}

/** إضافة عميل: الحمولة بس (السيرفر بيولّد `id`)، وبعدها دفعة رفع صريحة. */
export async function createCustomer(
  input: CustomerInput,
  deps: CustomerDeps = {},
): Promise<string> {
  const values: Record<string, unknown> = { name: input.name };
  if (input.phone !== undefined) values.phone = input.phone;
  if (input.note !== undefined) values.note = input.note;
  // البوابة نفسها بتعمل إشارة الرفع بعد العملية (شوف write-gate + ops-nudge):
  // الإنشاء مالوش صف محلي، فمن غير الإشارة الطابور بيستنى كتابة تانية.
  const { opId } = await submitOp('create_customer', values, writeDeps(deps));
  return opId;
}

export async function updateCustomer(
  customerId: string,
  changes: Omit<CustomerInput, 'name'> & { name?: string },
  deps: CustomerDeps = {},
): Promise<string> {
  const values: Record<string, unknown> = { customer_id: customerId };
  if (changes.name !== undefined) values.name = changes.name;
  if (changes.phone !== undefined) values.phone = changes.phone;
  if (changes.note !== undefined) values.note = changes.note;
  const { opId } = await submitOp('update_customer', values, writeDeps(deps));
  return opId;
}

/** إيقاف/تفعيل العميل — الإيقاف مش الحذف (خطة 5.1). */
export async function setCustomerActive(
  customerId: string,
  active: boolean,
  deps: CustomerDeps = {},
): Promise<string> {
  const { opId } = await submitOp(
    'set_customer_active',
    { customer_id: customerId, active },
    writeDeps(deps),
  );
  return opId;
}

/**
 * حد الدين: المفتاحين إلزاميين صراحةً — `credit_limit` (اللي بيتكتب) و
 * `base_credit_limit` (اللي الجهاز شافه). الفرق بينهم = تعارض بيروح مراجعة.
 */
export async function setCreditLimit(
  customerId: string,
  creditLimit: number | null,
  baseCreditLimit: number | null,
  deps: CustomerDeps = {},
): Promise<string> {
  const { opId } = await submitOp(
    'set_credit_limit',
    {
      customer_id: customerId,
      credit_limit: creditLimit,
      base_credit_limit: baseCreditLimit,
    },
    writeDeps(deps),
  );
  return opId;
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
  customerId: string,
  deps: CustomerDeps = {},
): Promise<string> {
  const { opId } = await submitOp(
    'cancel_opening_balance',
    { customer_id: customerId },
    writeDeps(deps),
  );
  return opId;
}

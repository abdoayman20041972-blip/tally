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
import { currentShopId } from './op-log';
import { currentUserId } from './identity';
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

/**
 * العملاء اللي ينفع يتحذفوا: مفيش عليهم أي فاتورة (بأي حالة) ولا أي قيد في
 * الدفتر. الشاشة بتعرض زرار الحذف على دول بس، والسيرفر بيفحص نفس الشرط قبل
 * الحذف (0092) — الحالتين لازم يتفقوا.
 */
export async function listDeletableCustomerIds(
  shopId: string,
  db?: CustomerReadDb,
): Promise<string[]> {
  const rows = await readDb(db).getAll<{ id: string }>(
    `SELECT c.id
       FROM customers c
      WHERE c.shop_id = ?
        AND NOT EXISTS (SELECT 1 FROM sales s WHERE s.customer_id = c.id)
        AND NOT EXISTS (SELECT 1 FROM customer_ledger l WHERE l.customer_id = c.id)`,
    [shopId],
  );
  return rows.map((row) => row.id);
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

/**
 * إضافة عميل: بترجع **معرّف العميل**، وهو `op_id` نفسه.
 *
 * السيرفر بيدرج العميل بنفس معرّف العملية، فالصف المتفائل على الجهاز بيطابق
 * اللي بينزل من المزامنة، والفاتورة الآجلة تقدر تشاور على العميل قبل ما يترفع.
 */
export async function createCustomer(
  input: CustomerInput,
  deps: CustomerDeps = {},
): Promise<string> {
  const [shopId, userId] = await Promise.all([currentShopId(), currentUserId()]);
  const values: Record<string, unknown> = {
    name: input.name,
    shop_id: shopId,
    user_id: userId,
  };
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
 * حذف عميل بلا حركة — مالك بس، والسيرفر بيرفض لو على العميل أي فاتورة أو قيد.
 *
 * «إيقاف» يفضل الطريق العادي لعميل عنده تاريخ؛ ده للحذف النهائي لصف اتعمل
 * بالغلط (0092).
 */
export async function deleteCustomer(customerId: string, deps: CustomerDeps = {}): Promise<string> {
  const { opId } = await submitOp('delete_customer', { customer_id: customerId }, writeDeps(deps));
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

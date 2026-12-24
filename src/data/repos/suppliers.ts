/**
 * موردين ومشتريات ودفعات (المرحلة 5، بند 6): القراءة من القاعدة المحلية،
 * والكتابة كلها من بوابة الكتابة الواحدة (`submitOp`) بأنواع عقد 0058–0063 —
 * مفيش كتابة مباشرة على `suppliers` أو `purchases` أو `supplier_ledger`.
 *
 * الأرصدة بتتحسب من الدفتر (Σ `supplier_ledger.amount`) وصافي المدفوع من
 * `supplier_payments` — مفيش عمود رصيد على السيرفر.
 */
import { getDb } from '../db';
import { submitOp } from '../write-gate';
import { listQueued, type QueueDb, type QueueTx } from './pending-ops';
import type { LedgerRow, PaymentRow, PurchaseRow, SupplierRow } from '../../domain/suppliers';

export interface SupplierReadDb {
  getAll<T>(sql: string, params: unknown[]): Promise<T[]>;
}

export interface SupplierDeps {
  db?: QueueDb;
  nudge?: () => void;
}

function readDb(db?: SupplierReadDb): SupplierReadDb {
  return db ?? (getDb() as unknown as SupplierReadDb);
}

function writeDeps(deps: SupplierDeps): { db?: QueueDb; nudge?: () => void } {
  const out: { db?: QueueDb; nudge?: () => void } = {};
  if (deps.db) out.db = deps.db;
  if (deps.nudge) out.nudge = deps.nudge;
  return out;
}

interface SupplierDbRow {
  id: string;
  name: string;
  phone: string | null;
  note: string | null;
  active: number | boolean;
  rev: number;
  balance: number | null;
  paid_net: number | null;
  last_activity: string | null;
}

/** كل موردي المحل بترتيب الاسم، ومعاهم المستحق وصافي المدفوع. */
export async function listSuppliers(shopId: string, db?: SupplierReadDb): Promise<SupplierRow[]> {
  const rows = await readDb(db).getAll<SupplierDbRow>(
    `SELECT s.id, s.name, s.phone, s.note, s.active, s.rev,
            COALESCE((SELECT SUM(l.amount) FROM supplier_ledger l
                       WHERE l.supplier_id = s.id AND l.shop_id = s.shop_id), 0) AS balance,
            COALESCE((SELECT SUM(CASE WHEN p.direction = 'out' THEN p.amount ELSE -p.amount END)
                        FROM supplier_payments p
                       WHERE p.supplier_id = s.id AND p.shop_id = s.shop_id), 0) AS paid_net,
            (SELECT MAX(l2.business_date) FROM supplier_ledger l2
              WHERE l2.supplier_id = s.id AND l2.shop_id = s.shop_id) AS last_activity
       FROM suppliers s
      WHERE s.shop_id = ?
      ORDER BY s.name`,
    [shopId],
  );
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    phone: row.phone,
    note: row.note,
    active: Boolean(row.active),
    rev: Number(row.rev ?? 0),
    balance: Number(row.balance ?? 0),
    paidNet: Number(row.paid_net ?? 0),
    lastActivity: row.last_activity,
  }));
}

interface PurchaseDbRow {
  id: string;
  supplier_id: string | null;
  supplier_name: string | null;
  business_date: string;
  heads: number;
  net_grams: number;
  price_per_kg: number;
  total: number;
  paid: number;
  status: string;
  rev: number;
  note: string | null;
}

export async function listPurchases(
  shopId: string,
  supplierId?: string,
  db?: SupplierReadDb,
): Promise<PurchaseRow[]> {
  const rows = await readDb(db).getAll<PurchaseDbRow>(
    `SELECT p.id, p.supplier_id, s.name AS supplier_name, p.business_date, p.heads,
            p.net_grams, p.price_per_kg, p.total, p.paid, p.status, p.rev, p.note
       FROM purchases p
       LEFT JOIN suppliers s ON s.id = p.supplier_id AND s.shop_id = p.shop_id
      WHERE p.shop_id = ?${supplierId ? ' AND p.supplier_id = ?' : ''}
      ORDER BY p.business_date DESC, p.created_at DESC`,
    supplierId ? [shopId, supplierId] : [shopId],
  );
  return rows.map((row) => ({
    id: row.id,
    supplierId: row.supplier_id,
    supplierName: row.supplier_name,
    businessDate: row.business_date,
    heads: Number(row.heads ?? 0),
    netGrams: Number(row.net_grams ?? 0),
    pricePerKg: Number(row.price_per_kg ?? 0),
    total: Number(row.total ?? 0),
    paid: Number(row.paid ?? 0),
    status: row.status === 'void' ? 'void' : 'final',
    rev: Number(row.rev ?? 0),
    note: row.note,
  }));
}

interface PaymentDbRow {
  id: string;
  supplier_id: string;
  purchase_id: string | null;
  kind: string;
  direction: string;
  amount: number;
  business_date: string;
  note: string | null;
  rev: number;
}

export async function listPayments(
  shopId: string,
  supplierId?: string,
  db?: SupplierReadDb,
): Promise<PaymentRow[]> {
  const rows = await readDb(db).getAll<PaymentDbRow>(
    `SELECT p.id, p.supplier_id, p.purchase_id, p.kind, p.direction, p.amount,
            p.business_date, p.note, p.rev
       FROM supplier_payments p
      WHERE p.shop_id = ?${supplierId ? ' AND p.supplier_id = ?' : ''}
      ORDER BY p.business_date DESC, p.created_at DESC`,
    supplierId ? [shopId, supplierId] : [shopId],
  );
  return rows.map((row) => ({
    id: row.id,
    supplierId: row.supplier_id,
    purchaseId: row.purchase_id,
    kind: row.kind as PaymentRow['kind'],
    direction: row.direction === 'in' ? 'in' : 'out',
    amount: Number(row.amount ?? 0),
    businessDate: row.business_date,
    note: row.note,
    rev: Number(row.rev ?? 0),
  }));
}

interface LedgerDbRow {
  id: string;
  amount: number;
  reason: string;
  reason_text: string | null;
  ref_id: string | null;
  business_date: string;
  note: string | null;
}

/** كشف الحساب: كل قيود الدفتر للمورد، الأحدث الأول. */
export async function listLedger(
  shopId: string,
  supplierId: string,
  db?: SupplierReadDb,
): Promise<LedgerRow[]> {
  const rows = await readDb(db).getAll<LedgerDbRow>(
    `SELECT l.id, l.amount, l.reason, l.reason_text, l.ref_id, l.business_date, l.note
       FROM supplier_ledger l
      WHERE l.shop_id = ? AND l.supplier_id = ?
      ORDER BY l.business_date DESC, l.created_at DESC`,
    [shopId, supplierId],
  );
  return rows.map((row) => ({
    id: row.id,
    amount: Number(row.amount ?? 0),
    reason: row.reason,
    reasonText: row.reason_text,
    refId: row.ref_id,
    businessDate: row.business_date,
    note: row.note,
  }));
}

/** عمليات المرحلة 5 اللي لسه في الطابور: بتظهر «مستنية الرفع». */
export async function listPendingPhase5Ops(
  db?: QueueTx,
): Promise<
  { opId: string; kind: string; performedAt: string; payload: Record<string, unknown> }[]
> {
  const queue = db ?? (getDb() as unknown as QueueDb);
  const ops = await listQueued(queue);
  return ops
    .filter((op) => op.kind.includes('supplier') || op.kind.includes('purchase'))
    .map((op) => ({
      opId: op.opId,
      kind: op.kind,
      performedAt: op.performedAt,
      payload: op.payload,
    }));
}

export async function createSupplier(
  input: { shopId: string; name: string; phone?: string | null; note?: string | null },
  deps: SupplierDeps = {},
): Promise<string> {
  const values: Record<string, unknown> = {
    supplier_id: crypto.randomUUID(),
    shop_id: input.shopId,
    name: input.name,
  };
  if (input.phone !== undefined) values.phone = input.phone;
  if (input.note !== undefined) values.note = input.note;
  const { opId } = await submitOp('create_supplier', values, writeDeps(deps));
  return opId;
}

export async function updateSupplier(
  supplierId: string,
  baseRev: number,
  changes: { name?: string; phone?: string | null; note?: string | null },
  deps: SupplierDeps = {},
): Promise<string> {
  const values: Record<string, unknown> = { supplier_id: supplierId, base_rev: baseRev };
  if (changes.name !== undefined) values.name = changes.name;
  if (changes.phone !== undefined) values.phone = changes.phone;
  if (changes.note !== undefined) values.note = changes.note;
  const { opId } = await submitOp('update_supplier', values, writeDeps(deps));
  return opId;
}

export async function setSupplierActive(
  supplierId: string,
  baseRev: number,
  active: boolean,
  deps: SupplierDeps = {},
): Promise<string> {
  const { opId } = await submitOp(
    'set_supplier_active',
    { supplier_id: supplierId, base_rev: baseRev, active },
    writeDeps(deps),
  );
  return opId;
}

export async function recordPurchase(
  input: {
    supplierId: string;
    businessDate: string;
    total: number;
    paid: number;
    heads?: number;
    netGrams?: number;
    pricePerKg?: number;
    note?: string | null;
  },
  deps: SupplierDeps = {},
): Promise<string> {
  const paymentId = input.paid > 0 ? crypto.randomUUID() : null;
  const { opId } = await submitOp(
    'record_purchase',
    {
      purchase_id: crypto.randomUUID(),
      supplier_id: input.supplierId,
      business_date: input.businessDate,
      heads: input.heads ?? 0,
      net_grams: input.netGrams ?? 0,
      price_per_kg: input.pricePerKg ?? 0,
      total: input.total,
      paid: input.paid,
      payment_id: paymentId,
      note: input.note ?? null,
    },
    writeDeps(deps),
  );
  return opId;
}

export async function voidPurchase(
  purchaseId: string,
  baseRev: number,
  settle: 'refund' | 'credit',
  deps: SupplierDeps = {},
): Promise<string> {
  const { opId } = await submitOp(
    'void_purchase',
    { purchase_id: purchaseId, base_rev: baseRev, settle },
    writeDeps(deps),
  );
  return opId;
}

export async function recordSupplierPayment(
  input: {
    supplierId: string;
    purchaseId?: string | null;
    amount: number;
    businessDate: string;
    note?: string | null;
  },
  deps: SupplierDeps = {},
): Promise<string> {
  const { opId } = await submitOp(
    'record_supplier_payment',
    {
      payment_id: crypto.randomUUID(),
      supplier_id: input.supplierId,
      purchase_id: input.purchaseId ?? null,
      amount: input.amount,
      business_date: input.businessDate,
      note: input.note ?? null,
    },
    writeDeps(deps),
  );
  return opId;
}

export async function adjustSupplierDebt(
  input: { supplierId: string; amount: number; reason: string; businessDate: string },
  deps: SupplierDeps = {},
): Promise<string> {
  const { opId } = await submitOp(
    'adjust_supplier_debt',
    {
      supplier_id: input.supplierId,
      amount: input.amount,
      reason: input.reason,
      business_date: input.businessDate,
    },
    writeDeps(deps),
  );
  return opId;
}

export async function recordSupplierOpeningBalance(
  input: { supplierId: string; amount: number; businessDate: string; note?: string | null },
  deps: SupplierDeps = {},
): Promise<string> {
  const { opId } = await submitOp(
    'record_supplier_opening_balance',
    {
      entry_id: crypto.randomUUID(),
      supplier_id: input.supplierId,
      amount: input.amount,
      business_date: input.businessDate,
      note: input.note ?? null,
    },
    writeDeps(deps),
  );
  return opId;
}

/** تعديل دفعة = رجوع القديمة + دفعة جديدة (بند 6) — مش تعديل صف. */
export async function editSupplierPayment(
  paymentId: string,
  baseRev: number,
  amount: number,
  reason: string | null,
  deps: SupplierDeps = {},
): Promise<string> {
  const { opId } = await submitOp(
    'edit_supplier_payment',
    { payment_id: paymentId, base_rev: baseRev, amount, reason },
    writeDeps(deps),
  );
  return opId;
}

/** إلغاء دفعة: صف رجوع مستقل + قيد مقابل، والرصيد يرجع. */
export async function voidSupplierPayment(
  paymentId: string,
  baseRev: number,
  reason: string | null = null,
  deps: SupplierDeps = {},
): Promise<string> {
  const { opId } = await submitOp(
    'void_supplier_payment',
    { payment_id: paymentId, base_rev: baseRev, reason },
    writeDeps(deps),
  );
  return opId;
}

export async function editPurchase(
  purchaseId: string,
  baseRev: number,
  changes: {
    supplierId?: string;
    total?: number;
    heads?: number;
    netGrams?: number;
    pricePerKg?: number;
    settle?: 'refund' | 'credit';
    refundAmount?: number;
    reason?: string | null;
  },
  deps: SupplierDeps = {},
): Promise<string> {
  const values: Record<string, unknown> = { purchase_id: purchaseId, base_rev: baseRev };
  if (changes.supplierId !== undefined) values.supplier_id = changes.supplierId;
  if (changes.total !== undefined) values.total = changes.total;
  if (changes.heads !== undefined) values.heads = changes.heads;
  if (changes.netGrams !== undefined) values.net_grams = changes.netGrams;
  if (changes.pricePerKg !== undefined) values.price_per_kg = changes.pricePerKg;
  if (changes.settle !== undefined) values.settle = changes.settle;
  if (changes.refundAmount !== undefined) values.refund_amount = changes.refundAmount;
  if (changes.reason !== undefined) values.reason = changes.reason;
  const { opId } = await submitOp('edit_purchase', values, writeDeps(deps));
  return opId;
}

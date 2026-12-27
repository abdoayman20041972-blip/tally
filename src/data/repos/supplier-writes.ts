/**
 * كتابة الموردين والمشتريات والدفعات (المرحلة 5، بند 6): كل نوع من البوابة
 * الواحدة (`submitOp`) بأنواع عقد 0058–0063 — مفيش كتابة مباشرة على أي جدول.
 */
import { submitOp } from '../write-gate';
import type { QueueDb } from './pending-ops';

export interface SupplierDeps {
  db?: QueueDb;
  nudge?: () => void;
}

function writeDeps(deps: SupplierDeps): { db?: QueueDb; nudge?: () => void } {
  const out: { db?: QueueDb; nudge?: () => void } = {};
  if (deps.db) out.db = deps.db;
  if (deps.nudge) out.nudge = deps.nudge;
  return out;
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
  reason: string,
  refundAmount?: number,
  deps: SupplierDeps = {},
): Promise<string> {
  const values: Record<string, unknown> = {
    purchase_id: purchaseId,
    base_rev: baseRev,
    settle,
    reason,
  };
  // المبلغ الصريح اختياري: السيرفر بيحسب الافتراضي من صافي المدفوع، وسقفه
  // الأقل من (المدفوع، الإجمالي). الورقة كانت بتوعد بيه والسيرفر بيدعمه وما
  // كانش بيتبعت (جولة الفحص الخارجي، منخفض-5).
  if (refundAmount !== undefined) values.refund_amount = refundAmount;
  const { opId } = await submitOp('void_purchase', values, writeDeps(deps));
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

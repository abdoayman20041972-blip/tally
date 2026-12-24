/**
 * عمليات البيع من الشاشة (المرحلة 3، بند 6–10): كل كتابة هنا بتمر من بوابة
 * الكتابة (`submitOp`)، فكل عملية = صف في `pending_ops` + نداء واحد للسيرفر.
 *
 * الترتيب اللي الشاشة بتلتزم بيه:
 *   فتح → سطور → عميل/ملاحظة → إتمام → (تحصيل/تصحيح في شاشة العميل)
 *
 * الرقم بيتحجز وقت الفتح (`open_sale`) مش وقت الإتمام، و`receipt_no` بيتولّد
 * من (كود الجهاز + تاريخ الفتح + التسلسل اليومي).
 */
import { submitOp } from '../data/write-gate';
import { readDeviceCode } from '../data/repos/device';
import { currentUserId } from '../data/repos/identity';
import { currentShopId } from '../data/repos/op-log';
import { nextSeqFor, setCounter } from '../data/repos/receipt-counter';
import { balance as ledgerBalance, openingBalance, adjustedTotal } from '../data/repos/customer-ledger';
import { getSale, listLines, listPayments } from '../data/repos/sales';
import { businessDate } from '../domain/report';
import { nextSeq, receiptNo } from '../domain/receipt';
import { linesCount, linesDigest, saleTotals, type SaleLineInput } from '../domain/sale';
import { overLimit, paymentSplit } from '../domain/payment';
import type { CustomerRow } from '../domain/customers';

export class SaleError extends Error {
  constructor(readonly code: string) {
    super(code);
    this.name = 'SaleError';
  }
}

interface Context {
  shopId: string;
  userId: string;
  deviceCode: string;
}

async function context(): Promise<Context> {
  const [shopId, userId] = await Promise.all([currentShopId(), currentUserId()]);
  if (!shopId || !userId) throw new SaleError('no_session');
  const deviceCode = readDeviceCode();
  // أجهزة POC- أجهزة مرحلة 0/1: شاشة البيع بترفضها (بند 7)، والسيرفر كمان.
  if (deviceCode.startsWith('POC-')) throw new SaleError('device_not_sale');
  return { shopId, userId, deviceCode };
}

/** فتح فاتورة جديدة: بيحجز الرقم والتسلسل ويكتب صف `open_sale`. */
export async function openNewSale(input: { note?: string } = {}): Promise<{
  saleId: string;
  receiptNo: string;
}> {
  const { shopId, userId, deviceCode } = await context();
  const today = businessDate(new Date());
  const seq = await nextSeqFor(deviceCode, today);
  const saleId = crypto.randomUUID();
  const receipt = receiptNo(deviceCode, today, seq);
  await submitOp('open_sale', {
    sale_id: saleId,
    receipt_no: receipt,
    day_seq: seq,
    opened_date: today,
    opened_at: new Date().toISOString(),
    device_code: deviceCode,
    shop_id: shopId,
    user_id: userId,
    ...(input.note ? { note: input.note } : {}),
  });
  // العداد بيتثبت بعد نجاح العملية: لو البوابة رمت، الرقم ما بيتحرقش.
  await setCounter({
    id: crypto.randomUUID(),
    deviceCode,
    openedDate: today,
    seq,
  });
  return { saleId, receiptNo: receipt };
}

/** إضافة سطر: السعر الأصلي بيتقرا من كارت الصنف (لقطة الجهاز). */
export async function addLine(input: {
  saleId: string;
  productId: string;
  name: string;
  unit: 'kg' | 'piece' | 'head';
  qty: number;
  price: number;
  originalPrice: number;
  baseRev: number;
  driftMinor?: boolean;
}): Promise<void> {
  const { shopId, userId, deviceCode } = await context();
  await submitOp('add_sale_line', {
    sale_id: input.saleId,
    line_id: crypto.randomUUID(),
    device_code: deviceCode,
    base_rev: input.baseRev,
    product_id: input.productId,
    qty: input.qty,
    unit: input.unit,
    price: input.price,
    original_price: input.originalPrice,
    shop_id: shopId,
    user_id: userId,
    name_snapshot: input.name,
    driftMinor: input.driftMinor === true,
  });
}

export async function updateLine(input: {
  saleId: string;
  lineId: string;
  baseRev: number;
  qty?: number;
  price?: number;
  removed?: boolean;
}): Promise<void> {
  const { shopId, userId, deviceCode } = await context();
  await submitOp('update_sale_line', {
    sale_id: input.saleId,
    line_id: input.lineId,
    device_code: deviceCode,
    base_rev: input.baseRev,
    shop_id: shopId,
    user_id: userId,
    ...(input.qty === undefined ? {} : { qty: input.qty }),
    ...(input.price === undefined ? {} : { price: input.price }),
    ...(input.removed === undefined ? {} : { removed: input.removed }),
  });
}

export async function setSaleCustomer(input: {
  saleId: string;
  baseRev: number;
  customerId: string | null;
}): Promise<void> {
  const { shopId, userId, deviceCode } = await context();
  await submitOp('set_sale_customer', {
    sale_id: input.saleId,
    device_code: deviceCode,
    base_rev: input.baseRev,
    customer_id: input.customerId,
    shop_id: shopId,
    user_id: userId,
  });
}

export async function setSaleNote(input: {
  saleId: string;
  baseRev: number;
  note: string | null;
}): Promise<void> {
  const { shopId, userId, deviceCode } = await context();
  await submitOp('set_sale_note', {
    sale_id: input.saleId,
    device_code: deviceCode,
    base_rev: input.baseRev,
    note: input.note,
    shop_id: shopId,
    user_id: userId,
  });
}

export async function voidOpenSale(input: {
  saleId: string;
  baseRev: number;
  reason: 'mistake' | 'abandoned';
}): Promise<void> {
  const { shopId, userId, deviceCode } = await context();
  await submitOp('void_open_sale', {
    sale_id: input.saleId,
    device_code: deviceCode,
    base_rev: input.baseRev,
    reason: input.reason,
    shop_id: shopId,
    user_id: userId,
  });
}

export async function takeOverSale(input: { saleId: string; baseRev: number }): Promise<void> {
  const { shopId, userId, deviceCode } = await context();
  await submitOp('take_over_open_sale', {
    sale_id: input.saleId,
    device_code: deviceCode,
    base_rev: input.baseRev,
    shop_id: shopId,
    user_id: userId,
  });
}

export interface FinalizeInput {
  saleId: string;
  baseRev: number;
  paidCash: number;
  customer: CustomerRow | null;
}

/**
 * الإتمام: السطور من المخزن المحلي، والبصمة والإجمالي من نفس الحالة اللي
 * السيرفر هيقراها. أي اختلاف بيرجع `lines_diverged` (مراجعة) مش إتمام غلط.
 */
export async function finalizeSale(input: FinalizeInput): Promise<{ total: number }> {
  const { shopId, userId, deviceCode } = await context();
  const sale = await getSale(input.saleId);
  if (!sale) throw new SaleError('sale_not_found');
  const rows = await listLines(input.saleId);
  const lines: SaleLineInput[] = rows.map((row) => ({
    lineId: row.id,
    unit: row.unit,
    qty: row.qty,
    price: row.price_snapshot,
    removed: row.removed_at !== null,
  }));
  const total = saleTotals(lines);
  const count = linesCount(lines);
  if (count === 0) throw new SaleError('lines_empty');
  const split = paymentSplit(total, input.paidCash);
  if (!split) throw new SaleError('payment_exceeds_total');
  if (split.onCredit > 0 && !input.customer) throw new SaleError('credit_without_customer');

  const over =
    input.customer === null
      ? false
      : overLimit(
          await ledgerBalance(input.customer.id),
          split.onCredit,
          input.customer.creditLimit,
        );

  const digest = linesDigest(lines);
  const paymentId = split.paid > 0 ? crypto.randomUUID() : null;
  const ledgerEntryId = split.onCredit > 0 ? crypto.randomUUID() : null;

  await submitOp('finalize_sale', {
    sale_id: input.saleId,
    device_code: deviceCode,
    base_rev: input.baseRev,
    total,
    lines_count: count,
    lines_digest: digest,
    paid_cash: split.paid,
    on_credit: split.onCredit,
    business_date: businessDate(new Date()),
    finalized_at: new Date().toISOString(),
    shop_id: shopId,
    user_id: userId,
    overLimit: over,
    ...(paymentId ? { payment_id: paymentId } : {}),
    ...(ledgerEntryId ? { ledger_entry_id: ledgerEntryId } : {}),
    ...(input.customer ? { customer_id: input.customer.id } : {}),
  });
  return { total };
}

/** تحصيل دين: قيد واحد بمعرّف من الجهاز (التحصيل المزدوج مقفول بالفهرس). */
export async function collectDebt(input: {
  customerId: string;
  amount: number;
  note?: string | null;
}): Promise<void> {
  const { shopId, userId } = await context();
  await submitOp('collect_debt', {
    collection_id: crypto.randomUUID(),
    customer_id: input.customerId,
    amount: input.amount,
    business_date: businessDate(new Date()),
    shop_id: shopId,
    user_id: userId,
    ...(input.note ? { note: input.note } : {}),
  });
}

/** تصحيح الرصيد الافتتاحي: المبلغ = الفرق، وفي حدود القيد الافتتاحي. */
export async function adjustBalance(input: {
  customerId: string;
  amount: number;
  reason: string;
}): Promise<void> {
  const { shopId, userId } = await context();
  const opening = await openingBalance(input.customerId);
  if (!opening) throw new SaleError('adjust_without_opening_balance');
  const adjusted = await adjustedTotal(input.customerId);
  if (Math.abs(input.amount) > Math.abs(opening.amount)) throw new SaleError('adjust_exceeds_opening');
  if (Math.abs(adjusted + input.amount) > Math.abs(opening.amount)) {
    throw new SaleError('adjust_exceeds_opening');
  }
  await submitOp('adjust_customer_balance', {
    adjustment_id: crypto.randomUUID(),
    customer_id: input.customerId,
    amount: input.amount,
    reason: input.reason.trim(),
    business_date: businessDate(new Date()),
    shop_id: shopId,
    user_id: userId,
  });
}

/** إلغاء تحصيل: قيد عكسي مربوط بـ`reversed_ref_id` (بند 10). */
export async function voidCollection(input: { entryId: string; reason: string }): Promise<void> {
  const { shopId, userId, deviceCode } = await context();
  await submitOp('void_collection', {
    collection_entry_id: input.entryId,
    reason: input.reason.trim(),
    business_date: businessDate(new Date()),
    device_code: deviceCode,
    shop_id: shopId,
    user_id: userId,
  });
}

/** آخر تسلسل معروف لليوم (لعرضه في الشاشة قبل الفتح). */
export async function peekNextSeq(): Promise<{ deviceCode: string; date: string; seq: number }> {
  const deviceCode = readDeviceCode();
  const date = businessDate(new Date());
  return { deviceCode, date, seq: nextSeq(await nextSeqFor(deviceCode, date)) };
}

export { listPayments };

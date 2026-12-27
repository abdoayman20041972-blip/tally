/**
 * دومين التعديل والإلغاء (المرحلة 4، بند 3): الحساب النقي اللي الشاشة بتعرضه
 * والسيرفر بيحسبه بنفس القواعد.
 *
 * الصيغة الوحيدة (القسم 2 من الخطة): لو الفاتورة قبل التعديل آجلها R0 ونقديها C0،
 * وبعده R1 وC1:
 * - قيد الدفتر لنفس العميل = R1 − R0 (موجب يزوّد الدين، سالب يقلله).
 * - حركة النقد = C1 − C0 (edit_extra موجب، edit_refund سالب).
 * - تغيير العميل: −R0 على القديم و+R1 على الجديد، صراحةً مش فرق.
 * - الإلغاء: −R0 على العميل، ورد نقدي −C0.
 *
 * الملف ده مش بيكتب حاجة: بيوصف الفرق والصلاحيات المطلوبة، والسيرفر هو اللي
 * بيحسم. أي رقم هنا بيتقارن بأرقام الخطة في `tests/unit/edit-domain.test.ts`.
 */
import { md5 } from './md5';
import type { PermissionKey, Role } from './permissions';

export type Unit = 'kg' | 'piece' | 'head';

/** سطر في الحالة النهائية اللي الشاشة بتبعتها (بند 1). */
export interface EditLine {
  lineId: string;
  productId: string | null;
  qty: number;
  unit: Unit;
  price: number;
  originalPrice: number;
  removed: boolean;
}

/** حالة الفاتورة اللي الفرق بيتحسب عليها. */
export interface SaleState {
  saleId: string;
  rev: number;
  total: number;
  paidCash: number;
  onCredit: number;
  customerId: string | null;
  lines: EditLine[];
}

/** شكل `base_snapshot` على السلك (بند 1): أسماء السيرفر بالحرف. */
export interface SaleBaseSnapshotWire {
  rev: number;
  total: number;
  paid_cash: number;
  on_credit: number;
  customer_id: string | null;
  lines_digest: string;
}

export interface SaleDiff {
  empty: boolean;
  linesAdded: number;
  linesRemoved: number;
  qtyChanged: boolean;
  priceChanged: boolean;
  customerChanged: boolean;
  /** النقدي اتغيّر (تغيير مستقل عن تغيير الإجمالي). */
  paymentChanged: boolean;
  totalDelta: number;
  cashDelta: number;
  creditDelta: number;
}

/**
 * إجمالي السطر: نفس صيغة `public.sale_line_total` في 0047 (المرحلة 3) بالحرف:
 * كيلو (qty بالجرام والسعر قروش/كيلو): ((qty*price + 50000) / 100000) * 100
 * قطعة/راس: ((qty*price + 50) / 100) * 100
 * قسمة صحيحة = تقريب لجنيه كامل لكل سطر، والنتيجة بالقروش. الإجمالي مجموع
 * السطور المقربة، مش تقريب المجموع.
 */
export function lineTotal(unit: Unit, qty: number, price: number): number {
  if (unit === 'kg') return Math.floor((qty * price + 50000) / 100000) * 100;
  return Math.floor((qty * price + 50) / 100) * 100;
}

export function saleTotal(lines: EditLine[]): number {
  return lines
    .filter((line) => !line.removed)
    .reduce((sum, line) => sum + lineTotal(line.unit, line.qty, line.price), 0);
}

function liveLines(lines: EditLine[]): EditLine[] {
  return lines.filter((line) => !line.removed);
}

/** مقارنة الحالة القديمة بالجديدة (بند 1: التغيير بيتحدد بالمقارنة). */
export function diffSale(before: SaleState, after: SaleState): SaleDiff {
  const beforeLive = new Map(liveLines(before.lines).map((line) => [line.lineId, line]));
  const afterLive = new Map(liveLines(after.lines).map((line) => [line.lineId, line]));
  let added = 0;
  let removed = 0;
  let qtyChanged = false;
  let priceChanged = false;

  for (const [lineId, line] of afterLive) {
    const old = beforeLive.get(lineId);
    if (!old) {
      added += 1;
      continue;
    }
    if (old.qty !== line.qty) qtyChanged = true;
    if (old.price !== line.price) priceChanged = true;
  }
  for (const lineId of beforeLive.keys()) {
    if (!afterLive.has(lineId)) removed += 1;
  }

  const totalDelta = saleTotal(after.lines) - saleTotal(before.lines);
  const cashDelta = after.paidCash - before.paidCash;
  const creditDelta = after.onCredit - before.onCredit;

  return {
    empty:
      added === 0 &&
      removed === 0 &&
      !qtyChanged &&
      !priceChanged &&
      after.customerId === before.customerId &&
      totalDelta === 0 &&
      cashDelta === 0 &&
      creditDelta === 0,
    linesAdded: added,
    linesRemoved: removed,
    qtyChanged,
    priceChanged,
    customerChanged: after.customerId !== before.customerId,
    paymentChanged: cashDelta !== 0,
    totalDelta,
    cashDelta,
    creditDelta,
  };
}

/**
 * اتحاد الصلاحيات المطلوبة (بند 1، مصفوفة 23 صف). الدفع المشتق من تغيير كمية
 * مش تغيير مستقل: لو النقدي زي ما هو، مفيش `change_customer_or_payment`.
 */
export function unionPermissions(diff: SaleDiff): PermissionKey[] {
  const required: PermissionKey[] = [];
  if (diff.qtyChanged) required.push('fix_weight');
  if (diff.priceChanged) required.push('fix_price');
  if (diff.linesAdded > 0 || diff.linesRemoved > 0) required.push('edit_saved_sale_items');
  if (diff.customerChanged) required.push('change_customer');
  if (diff.paymentChanged) required.push('change_customer_or_payment');
  return required;
}

/** مفاتيح ناقصة على الدور الحالي: الصلاحية المطلوبة مش ممنوحة. */
export function missingPermissions(
  required: PermissionKey[],
  role: Role | null,
  allowed: (permission: PermissionKey) => boolean,
): PermissionKey[] {
  if (role === 'owner') return [];
  return required.filter((permission) => !allowed(permission));
}

export type EditWindow = 'allowed' | 'late_arrival' | 'past_window';

/**
 * النافذة (قرار 2 و3): المالك بلا حد. الكاشير: `performed_at` بعد نهاية المهلة
 * = past_window رفض؛ اتعمل جوه ووصل بعدها = late_arrival مراجعة.
 */
export function canEdit(input: {
  role: Role | null;
  anchorAt: string | null;
  performedAt: string;
  receivedAt: string;
  undoMinutes: number;
}): EditWindow {
  if (input.role === 'owner') return 'allowed';
  if (!input.anchorAt) return 'allowed';
  const anchor = Date.parse(input.anchorAt);
  const performed = Date.parse(input.performedAt);
  const received = Date.parse(input.receivedAt);
  if (Number.isNaN(anchor) || Number.isNaN(performed) || Number.isNaN(received)) return 'allowed';
  const end = anchor + input.undoMinutes * 60_000;
  if (performed > end) return 'past_window';
  if (received > end) return 'late_arrival';
  return 'allowed';
}

export interface LedgerMove {
  customerId: string | null;
  amount: number;
}

/**
 * قيود الدفتر للتعديل (القسم 2). نفس العميل: R1 − R0. عميل مختلف: −R0 على
 * القديم و+R1 على الجديد. التحصيلات السابقة قيود مستقلة ومش داخلة في الحساب.
 */
export function ledgerForEdit(before: SaleState, after: SaleState): LedgerMove[] {
  if (before.customerId === after.customerId) {
    const amount = after.onCredit - before.onCredit;
    return amount === 0 ? [] : [{ customerId: after.customerId, amount }];
  }
  const moves: LedgerMove[] = [];
  if (before.customerId && before.onCredit !== 0) {
    moves.push({ customerId: before.customerId, amount: -before.onCredit });
  }
  if (after.customerId && after.onCredit !== 0) {
    moves.push({ customerId: after.customerId, amount: after.onCredit });
  }
  return moves;
}

/** قيود الإلغاء (القسم 2): −R0 على عميل الفاتورة. */
export function ledgerForVoid(before: SaleState): LedgerMove[] {
  if (!before.customerId || before.onCredit === 0) return [];
  return [{ customerId: before.customerId, amount: -before.onCredit }];
}

/** حركة النقد للتعديل: C1 − C0 (موجب edit_extra، سالب edit_refund). */
export function cashForEdit(before: SaleState, after: SaleState): number {
  return after.paidCash - before.paidCash;
}

/** الفائض القابل للرد = max(0, −الرصيد بعد العملية). */
export function surplusFor(balanceAfter: number): number {
  return Math.max(0, -balanceAfter);
}

export type Settle = 'credit' | 'refund';

export interface SettleResult {
  /** المبلغ اللي بيترد نقدي (0 لو رصيد دائن). */
  refund: number;
  /** الرصيد الدائن اللي بيفضل للعميل بعد الرد. */
  creditLeft: number;
}

/** التسوية (القسم 2): credit = الرصيد يفضل، refund = الفائض بيترد (كله أو جزء). */
export function settleFor(
  balanceAfter: number,
  settle: Settle,
  refundAmount: number,
): SettleResult {
  const surplus = surplusFor(balanceAfter);
  if (surplus === 0) return { refund: 0, creditLeft: 0 };
  if (settle === 'credit') return { refund: 0, creditLeft: surplus };
  const refund = Math.min(Math.max(refundAmount, 0), surplus);
  return { refund, creditLeft: surplus - refund };
}

/** مشكلة تسوية محلية: الحمولة ما تتبعتش، والرسالة بتتعرض قبل الإرسال. */
export type SettleProblem = 'refund_required' | 'refund_exceeds_surplus';

export interface SettleWire {
  settle: Settle;
  /** المبلغ اللي بيتبعت في `refund_amount`. */
  refund: number;
  problem?: SettleProblem;
}

/**
 * حمولة التسوية النهائية (القسم 2، بند 1): السيرفر بيفحص إن الفائض مش صفر
 * وإن `refund_amount` موجب وما يعديش الفائض (0076). الحارس ده بيمنع إرسال
 * اختيار قديم من الشاشة بعد ما الفائض يختفي: حوار التعديل بيخفي حقل الرد لما
 * الفائض يبقى صفر، لكن الحالة (`settle`/`refundText`) بتفضل زي ما هي — فكان
 * تعديل سليم بيتبعت بـ`settle='refund'` وبيترفض `refund_exceeds_surplus`.
 */
export function settleWire(settle: Settle, refundAmount: number, surplus: number): SettleWire {
  const cap = Math.max(0, surplus);
  if (cap === 0) return { settle: 'credit', refund: 0 };
  if (settle !== 'refund') return { settle: 'credit', refund: 0 };
  if (!Number.isFinite(refundAmount) || refundAmount <= 0) {
    return { settle: 'refund', refund: 0, problem: 'refund_required' };
  }
  if (refundAmount > cap) {
    return { settle: 'refund', refund: 0, problem: 'refund_exceeds_surplus' };
  }
  return { settle: 'refund', refund: refundAmount };
}

/** لقطة الأساس اللي الشاشة بتبعتها زي ما جت من السيرفر. */
export function baseSnapshotWire(snapshot: {
  rev: number;
  total: number;
  paidCash: number;
  onCredit: number;
  customerId: string | null;
  linesDigest: string;
}): SaleBaseSnapshotWire {
  return {
    rev: snapshot.rev,
    total: snapshot.total,
    paid_cash: snapshot.paidCash,
    on_credit: snapshot.onCredit,
    customer_id: snapshot.customerId,
    lines_digest: snapshot.linesDigest,
  };
}

/**
 * ملخّص سطور الفاتورة — نفس صيغة `public.sale_lines_digest` في 0076 بالحرف:
 * `md5(string_agg(id:qty:price:unit:removed, '|' order by id))`، و`'empty'`
 * لو مفيش سطور. الجهاز بيحسبه أوفلاين عشان يبني `base_snapshot` من غير نت.
 */
export interface DigestLine {
  lineId: string;
  qty: number;
  price: number;
  unit: Unit;
  removed: boolean;
}

export function linesDigest(lines: DigestLine[]): string {
  if (lines.length === 0) return 'empty';
  const parts = [...lines]
    .sort((left, right) => (left.lineId < right.lineId ? -1 : left.lineId > right.lineId ? 1 : 0))
    .map(
      (line) => `${line.lineId}:${line.qty}:${line.price}:${line.unit}:${line.removed ? '1' : '0'}`,
    );
  return md5(parts.join('|'));
}

/**
 * دومين التقارير (المرحلة 6، بند 1): حركة الكاش، ملخص اليوم، والتقرير الشهري.
 *
 * القواعد الملزمة من الخطة:
 * - الكاش من `cash_flow` بس (`CashRow`)، فمفيش إشارة مزدوجة.
 * - كل الأرقام بالقروش، والمجاميع هنا مش منسوخة من الشاشة.
 * - `profit: null` مش صفر: الشهر غير المكتمل بيقول «لا يُحسب» بسببه.
 * - الشهر الجاري لايف (قرار 5): بيتحسب وموسوم «مؤقت».
 */
import type { AckRow, CountRow, OpeningResult } from './stock';
import { closingForMonth, openingForMonth, pickCountForMonth } from './stock';
import { cairoDayStart } from './dates';

/** أنواع صفوف `cash_flow` (نفس الـview في 0070). */
export type CashKind =
  | 'sale_payment'
  | 'refund'
  | 'collection'
  | 'collection_void'
  | 'supplier_payment'
  | 'supplier_payment_void'
  | 'expense'
  | 'expense_void';

export type Direction = 'in' | 'out';

/** صف حركة نقدية — المبلغ دايمًا موجب، والإشارة في `direction`. */
export interface CashRow {
  businessDate: string;
  kind: CashKind;
  direction: Direction;
  amount: number;
}

export interface CashMovement {
  in: number;
  out: number;
  net: number;
}

/** داخل/خارج/الصافي من صفوف `cash_flow`. */
export function cashMovement(rows: CashRow[]): CashMovement {
  let cashIn = 0;
  let cashOut = 0;
  for (const row of rows) {
    if (row.direction === 'in') cashIn += row.amount;
    else cashOut += row.amount;
  }
  return { in: cashIn, out: cashOut, net: cashIn - cashOut };
}

/** مجموع نوع واحد من صفوف الكاش. */
export function sumKind(rows: CashRow[], kind: CashKind): number {
  return rows.filter((row) => row.kind === kind).reduce((total, row) => total + row.amount, 0);
}

/**
 * أسباب «غير مكتمل» — كل سبب بكود، والنص العربي في i18n. المعلّق والمرفوض
 * واللي في المراجعة أكواد منفصلة: التمييز السببي هو اللي بيقول للمستخدم
 * يعمل إيه (مراجعة موحّدة، منخفضة-1).
 */
export type IncompleteReason =
  | 'opening_missing'
  | 'closing_missing'
  | 'gap_before'
  | 'count_partial'
  | 'count_pending'
  | 'counts_in_review'
  | 'pending_ops'
  | 'review_ops'
  | 'rejected_ops'
  | 'bad_dates'
  | 'month_open'
  | 'no_sync'
  | 'stale_sync';

export interface CompletenessInput {
  /** عمليات لسه في الطابور (معلقة) على الجهاز. */
  pendingOps: number;
  /** عمليات في المراجعة على السيرفر. */
  reviewOps: number;
  /** عمليات مرفوضة من السيرفر. */
  rejectedOps: number;
  /** آخر مزامنة ناجحة (null = مفيش). */
  lastSyncAt: string | null;
  /** صفوف تاريخها مستحيل/ناقص فاتستبعدت. */
  badDates: number;
  /** جردات الشهر اللي في المراجعة (مش داخلة الحساب). */
  countsInReview: number;
  /** جردات لسه محلية (مش مرفوعة) للشهر. */
  pendingCounts: number;
  /** الشهر الجاري = تقرير لايف. */
  monthOpen: boolean;
  /** آخر مزامنة أقدم من نهاية الشهر المطلوب. */
  staleSync?: boolean;
}

export interface Completeness {
  incomplete: boolean;
  reasons: IncompleteReason[];
  pendingOps: number;
  reviewOps: number;
  rejectedOps: number;
  lastSyncAt: string | null;
  badDates: number;
}

/** مؤشر الاكتمال الإلزامي (قرار 4): أي بند مش نضيف = شريط «الأرقام مؤقتة». */
export function completeness(input: CompletenessInput): Completeness {
  const reasons: IncompleteReason[] = [];
  if (input.pendingOps > 0) reasons.push('pending_ops');
  if (input.reviewOps > 0) reasons.push('review_ops');
  if (input.rejectedOps > 0) reasons.push('rejected_ops');
  if (input.badDates > 0) reasons.push('bad_dates');
  if (input.countsInReview > 0) reasons.push('counts_in_review');
  if (input.pendingCounts > 0) reasons.push('count_pending');
  if (input.lastSyncAt === null) reasons.push('no_sync');
  else if (input.staleSync) reasons.push('stale_sync');
  if (input.monthOpen) reasons.push('month_open');
  return {
    incomplete: reasons.length > 0,
    reasons,
    pendingOps: input.pendingOps,
    reviewOps: input.reviewOps,
    rejectedOps: input.rejectedOps,
    lastSyncAt: input.lastSyncAt,
    badDates: input.badDates,
  };
}

/** مدخلات ملخص اليوم — كلها مقروءة من القاعدة، والمجاميع هنا. */
export interface DailyInput {
  date: string;
  /** Σ sales.total للنهاردة (النهائي). */
  sales: number;
  /** Σ sales.on_credit للنهاردة. */
  credit: number;
  /** Σ purchases.total غير الملغية. */
  purchases: number;
  /** Σ expenses.amount غير الملغية. */
  expenses: number;
  /** صفوف cash_flow للنهاردة. */
  cash: CashRow[];
  completeness: Completeness;
}

export interface DailySummary {
  date: string;
  sales: number;
  cash: number;
  credit: number;
  refunds: number;
  collections: number;
  purchases: number;
  expenses: number;
  movement: CashMovement;
  completeness: Completeness;
}

/**
 * ملخص اليوم (بند 4) — التعريفات مغلقة: «نقدي» = `sale_payment` بس (مش
 * التحصيلات)، والفرق = داخل − خارج من `cash_flow` (صافي كاش مش ربح).
 */
export function dailySummary(input: DailyInput): DailySummary {
  return {
    date: input.date,
    sales: input.sales,
    cash: sumKind(input.cash, 'sale_payment'),
    credit: input.credit,
    refunds: sumKind(input.cash, 'refund'),
    collections: sumKind(input.cash, 'collection'),
    purchases: input.purchases,
    expenses: input.expenses,
    movement: cashMovement(input.cash),
    completeness: input.completeness,
  };
}

export interface RetroAdjustment {
  count: number;
  /** بالقروش، بالسالب: إلغاء فاتورة قديمة بينقّص الشهر الجديد. */
  amount: number;
}

/** مثال على صف مستبعد: الجدول وتاريخه كما هو مخزّن. */
export interface BadDateSample {
  table: string;
  businessDate: string | null;
}

export interface WasteInfo {
  qty: number;
  value: number;
}

export interface DebtsSnapshot {
  customers: number;
  suppliers: number;
  asOf: string;
}

/** صنف في الشهر: الكمية والوحدة والقيمة (بند 5: مرتبة بالقيمة). */
export interface TopProduct {
  name: string;
  qty: number;
  unit: string;
  value: number;
}

export interface MonthlyInput {
  month: string;
  sales: number;
  purchases: number;
  expenses: number;
  counts: CountRow[];
  acks: AckRow[];
  cash: CashRow[];
  retro: RetroAdjustment;
  waste: WasteInfo;
  topProducts: TopProduct[];
  badDates: { count: number; samples: BadDateSample[] };
  completeness: Completeness;
  debts: DebtsSnapshot;
  /** «محسوب في …» — وقت الحساب. */
  computedAt: string;
}

/** الجرد الناقص: الختامي الأول، وبعده الافتتاحي لو هو اللي ناقص (مراجعة موحّدة، عالية-5). */
function partialCountOf(
  closingRow: CountRow | null,
  opening: OpeningResult,
): MonthlyReport['partialCount'] {
  if (closingRow?.partial) {
    return { linesCount: closingRow.linesCount, activeProducts: closingRow.activeProducts };
  }
  if (opening.partial) {
    return { linesCount: opening.linesCount, activeProducts: opening.activeProducts };
  }
  return null;
}

/** آخر مزامنة أقدم من نهاية الشهر المطلوب (بتوقيت القاهرة) = التقرير ناقص. */
export function staleSyncFor(lastSyncAt: string | null, monthEndDate: string): boolean {
  if (lastSyncAt === null) return false;
  const synced = Date.parse(lastSyncAt);
  if (Number.isNaN(synced)) return false;
  // بداية اليوم اللي بعد آخر يوم في الشهر: أي مزامنة قبله ما شافتش آخر يوم.
  const nextDay = new Date(Date.parse(`${monthEndDate}T00:00:00Z`) + 86400000)
    .toISOString()
    .slice(0, 10);
  return synced < cairoDayStart(nextDay);
}

export interface MonthlyReport {
  month: string;
  sales: number;
  purchases: number;
  expenses: number;
  opening: OpeningResult;
  closing: number | null;
  profit: number | null;
  assumedZeroOpening: boolean;
  incomplete: boolean;
  reasons: IncompleteReason[];
  completeness: Completeness;
  /** الجرد الناقص: كام سطر من كام صنف نشط (بند 2: «١٢ من ٤٠ صنف»). */
  partialCount: { linesCount: number; activeProducts: number } | null;
  movement: CashMovement;
  retro: RetroAdjustment;
  waste: WasteInfo;
  topProducts: TopProduct[];
  badDates: { count: number; samples: BadDateSample[] };
  debts: DebtsSnapshot;
  computedAt: string;
}

/**
 * التقرير الشهري (بند 5).
 * المكسب = المبيعات − المشتريات − المصروفات + الختامي − الافتتاحي،
 * وبيبقى `null` لو الافتتاحي غايب أو فيه فجوة أو الختامي غايب.
 * الجرد الناقص بيتحسب وموسوم (قرار مكتوب)، ومش بيوقف المكسب.
 */
export function monthlyReport(input: MonthlyInput): MonthlyReport {
  const opening = openingForMonth(input.month, input.counts, input.acks);
  const closingRow = pickCountForMonth(input.counts, input.month);
  const closing = closingForMonth(input.counts, input.month);
  const reasons: IncompleteReason[] = [...input.completeness.reasons];
  if (opening.source === 'missing') reasons.push('opening_missing');
  if (opening.gapDays > 0) reasons.push('gap_before');
  if (closing === null) reasons.push('closing_missing');
  if (closingRow?.partial || opening.partial) reasons.push('count_partial');
  const openingValue: number | null = opening.value;
  const closingValue: number | null = closing;
  const profit =
    openingValue === null || opening.gapDays > 0 || closingValue === null
      ? null
      : input.sales - input.purchases - input.expenses + closingValue - openingValue;
  return {
    month: input.month,
    sales: input.sales,
    purchases: input.purchases,
    expenses: input.expenses,
    opening,
    closing,
    profit,
    assumedZeroOpening: opening.assumedZero,
    incomplete: reasons.length > 0,
    reasons,
    completeness: input.completeness,
    partialCount: partialCountOf(closingRow, opening),
    movement: cashMovement(input.cash),
    retro: input.retro,
    waste: input.waste,
    topProducts: input.topProducts,
    badDates: input.badDates,
    debts: input.debts,
    computedAt: input.computedAt,
  };
}

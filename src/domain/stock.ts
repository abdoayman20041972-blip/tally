/**
 * دومين الجرد (المرحلة 6، بند 1): اختيار الجرد المعتمد، الافتتاحي والختامي،
 * والبصمة. كل الأرقام بالقروش، ومفيش `now()` جوه الحساب — الشهر والتاريخ
 * بيتحسبوا من اللي الشاشة بتبعته.
 */
import { sha256Hex } from './sha256';

export type CountStatus = 'accepted' | 'rejected' | 'pending_review';

/** صف جرد زي ما بينزل من السيرفر. */
export interface CountRow {
  id: string;
  targetMonth: string;
  countedAt: string;
  createdAt: string;
  totalValue: number;
  status: CountStatus;
  linesCount: number;
  partial: boolean;
  /** الجرد اللي ده بيستبدله، لو المستخدم أكد الاستبدال. */
  supersedesId?: string | null;
}

/** صف إقرار — `supersededBy` بيفضل null طول ما الإقرار هو الساري. */
export interface AckRow {
  id: string;
  month: string;
  supersededBy: string | null;
}

/** نتيجة الافتتاحي: القيمة + من فين جت + هل فيه فجوة. */
export interface OpeningResult {
  value: number | null;
  source: 'count' | 'ack' | 'missing';
  /** الافتتاحي جه من جرد ناقص (بيتحسب وموسوم). */
  partial?: boolean;
  /** الشهر اللي الجرد جه منه (لو المصدر جرد). */
  sourceMonth: string | null;
  /** أيام الفجوة بين آخر جرد والشهر المطلوب. */
  gapDays: number;
  /** الافتتاحي صفر بإقرار صريح من المالك. */
  assumedZero: boolean;
}

const SHAPE = /^(\d{4})-(\d{2})$/;

/** الشهر `YYYY-MM` من تاريخ `YYYY-MM-DD`. */
export function monthOf(date: string): string {
  return date.slice(0, 7);
}

/** الشهر اللي قبل `YYYY-MM`. */
export function previousMonth(month: string): string {
  const match = SHAPE.exec(month);
  if (!match) throw new Error(`bad-month:${month}`);
  const year = Number(match[1]);
  const value = Number(match[2]);
  return value === 1
    ? `${String(year - 1).padStart(4, '0')}-12`
    : `${match[1]}-${String(value - 1).padStart(2, '0')}`;
}

/** عدد أيام الشهر (الشهر 1-based زي الواجهة). */
export function daysInMonth(month: string): number {
  const match = SHAPE.exec(month);
  if (!match) return 0;
  return new Date(Date.UTC(Number(match[1]), Number(match[2]), 0)).getUTCDate();
}

/** آخر يوم في الشهر كتاريخ `YYYY-MM-DD`. */
export function monthEnd(month: string): string {
  return `${month}-${String(daysInMonth(month)).padStart(2, '0')}`;
}

/** أول يوم في الشهر كتاريخ. */
export function monthStart(month: string): string {
  return `${month}-01`;
}

/**
 * الجرد المعتمد للشهر: الأحدث بترتيب حاسم (قرار 6) —
 * `counted_at` ثم `created_at` ثم `id`، والكل تنازلي.
 */
export function pickCountForMonth(counts: CountRow[], month: string): CountRow | null {
  const candidates = counts.filter(
    (count) => count.status === 'accepted' && count.targetMonth === month,
  );
  if (candidates.length === 0) return null;
  let current = [...candidates].sort(compareNewest)[0] ?? null;
  // الاستبدال بيغلب الترتيب: بنمشي لآخر سلسلة الاستبدال (مش خطوة واحدة)، لأن
  // جرد جديد ممكن يستبدل اللي استبدل الأول، وتاريخ عدّه أقدم من الترتيب.
  const seen = new Set<string>();
  for (;;) {
    if (!current || seen.has(current.id)) return current;
    seen.add(current.id);
    const next = candidates.find((count) => count.supersedesId === current?.id);
    if (!next) return current;
    current = next;
  }
}

function compareNewest(left: CountRow, right: CountRow): number {
  if (left.countedAt !== right.countedAt) return left.countedAt < right.countedAt ? 1 : -1;
  if (left.createdAt !== right.createdAt) return left.createdAt < right.createdAt ? 1 : -1;
  if (left.id === right.id) return 0;
  return left.id < right.id ? 1 : -1;
}

/** آخر جرد معتمد قبل الشهر المطلوب (أي شهر أقدم). */
export function latestCountBefore(counts: CountRow[], month: string): CountRow | null {
  const candidates = counts.filter(
    (count) => count.status === 'accepted' && count.targetMonth < month,
  );
  if (candidates.length === 0) return null;
  return (
    [...candidates].sort((left, right) => {
      if (left.targetMonth !== right.targetMonth) {
        return left.targetMonth < right.targetMonth ? 1 : -1;
      }
      return compareNewest(left, right);
    })[0] ?? null
  );
}

/** ختامي الشهر = قيمة الجرد المعتمد بتاعه، أو null لو مفيش. */
export function closingForMonth(counts: CountRow[], month: string): number | null {
  return pickCountForMonth(counts, month)?.totalValue ?? null;
}

/** الإقرار الساري للشهر (مش مستبدل). */
export function liveAckForMonth(acks: AckRow[], month: string): AckRow | null {
  return acks.find((ack) => ack.month === month && ack.supersededBy === null) ?? null;
}

/**
 * افتتاحي الشهر — القرار 2:
 * - ختامي الشهر اللي قبله لو له جرد معتمد (ومفيش فجوة)؛
 * - صفر لو فيه إقرار ساري للشهر (`assumed_zero_opening`)؛
 * - آخر جرد قبل الشهر لو مفيش جرد للشهر اللي قبله = فجوة (`gap`)، والقيمة
 *   معروضة بس المكسب بيتحسب `null` (قرار 3)؛
 * - مفيش أي جرد ولا إقرار = `missing` (الشهر غير مكتمل).
 */
export function openingForMonth(month: string, counts: CountRow[], acks: AckRow[]): OpeningResult {
  const prev = previousMonth(month);
  const prevCount = pickCountForMonth(counts, prev);
  if (prevCount) {
    return {
      value: prevCount.totalValue,
      source: 'count',
      sourceMonth: prev,
      gapDays: 0,
      assumedZero: false,
      partial: prevCount.partial,
    };
  }
  const ack = liveAckForMonth(acks, month);
  if (ack) {
    return { value: 0, source: 'ack', sourceMonth: prev, gapDays: 0, assumedZero: true };
  }
  const older = latestCountBefore(counts, month);
  if (older) {
    const start = new Date(`${monthStart(month)}T00:00:00Z`).getTime();
    const end = new Date(`${monthEnd(older.targetMonth)}T00:00:00Z`).getTime();
    const gapDays = Math.max(0, Math.round((start - end) / 86400000));
    return {
      value: older.totalValue,
      source: 'count',
      sourceMonth: older.targetMonth,
      gapDays,
      assumedZero: false,
      partial: older.partial,
    };
  }
  return { value: null, source: 'missing', sourceMonth: null, gapDays: 0, assumedZero: false };
}

/** سطر جرد في الحمولة. */
export interface CountLineInput {
  productId: string;
  qty: number;
  value: number;
}

/** الحمولة اللي البصمة بتتحسب عليها — نفس ترتيب ومحتوى السيرفر. */
export interface DigestInput {
  targetMonth: string;
  countedAt: string;
  liveHeads: number;
  liveGrams: number;
  liveValue: number;
  lines: CountLineInput[];
}

/**
 * بصمة الجرد (بند 2): SHA-256 على
 * `target_month|counted_at|live_heads|live_grams|live_value|` + كل سطر
 * `product_id|qty|value` مرتب بالـ`product_id` ومفصول بـ`\n`.
 * السيرفر بيعيد حسابها من الحمولة المخزنة ويقارنها — أي اختلاف = `digest_mismatch`.
 */
export function countDigest(input: DigestInput): string {
  const head = [
    input.targetMonth,
    input.countedAt,
    String(input.liveHeads),
    String(input.liveGrams),
    String(input.liveValue),
  ].join('|');
  const tail = [...input.lines]
    .sort((left, right) =>
      left.productId < right.productId ? -1 : left.productId > right.productId ? 1 : 0,
    )
    .map((line) => `${line.productId}|${line.qty}|${line.value}`)
    .join('\n');
  return sha256Hex(`${head}|${tail}`);
}

/** الجرد ناقص لو عدد سطوره أقل من الأصناف النشطة وقت العد (السيرفر بيحسبها كمان). */
export function isPartialCount(linesCount: number, activeProducts: number): boolean {
  return linesCount < activeProducts;
}

/** عدد الأيام بين تاريخين `YYYY-MM-DD` (بالقيمة المطلقة). */
export function daysBetweenDates(left: string, right: string): number {
  const start = new Date(`${left}T00:00:00Z`).getTime();
  const end = new Date(`${right}T00:00:00Z`).getTime();
  return Math.round(Math.abs(start - end) / 86400000);
}

/**
 * افتراضي شاشة الجرد: الشهر اللي فات في أول 5 أيام من الشهر، وإلا الشهر الجاري
 * (بند 3) — لأن الجرد بيتعمل غالبًا في بداية الشهر عن اللي فات.
 */
export function defaultCountMonth(today: string): string {
  const day = Number(today.slice(8, 10));
  if (day > 5) return today.slice(0, 7);
  const [year, month] = today.slice(0, 7).split('-').map(Number);
  if (!year || !month) return today.slice(0, 7);
  return month === 1
    ? `${String(year - 1).padStart(4, '0')}-12`
    : `${year}-${String(month - 1).padStart(2, '0')}`;
}

/** إجمالي الجرد = قيمة الفراخ الحية + مجموع قيم السطور. */
export function stockValue(liveValue: number, lines: { value: number }[]): number {
  return lines.reduce((total, line) => total + line.value, liveValue);
}

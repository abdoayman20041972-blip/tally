/**
 * كتابة الجرد والإقرار (المرحلة 6، بند 2) — من بوابة الكتابة الوحيدة.
 *
 * مفيش كتابة مباشرة على `stock_counts` ولا `opening_zero_acks`: النوعين
 * حمولة-بس في العقد، والصف بينزل بالمزامنة بعد ما السيرفر يقبله. ده مقصود:
 * تقرير مبني على جرد لسه ما وصلش للسيرفر مش رقم موثوق.
 */
import { getDb } from '../db';
import { submitOp } from '../write-gate';
import type { QueueDb } from './pending-ops';
import { countDigest, type CountLineInput } from '../../domain/stock';
import {
  STOCK_LINES_MAX,
  STOCK_LIVE_GRAMS_MAX,
  STOCK_LIVE_HEADS_MAX,
  STOCK_LIVE_VALUE_MAX,
  STOCK_QTY_MAX,
  STOCK_VALUE_MAX,
  piastres,
} from '../ops/limits';

export interface StockCountInput {
  targetMonth: string;
  /** وقت العد ISO — افتراضيًا النهاردة في الشاشة. */
  countedAt: string;
  liveHeads: number;
  liveGrams: number;
  liveValue: number;
  lines: CountLineInput[];
  note?: string | null;
  /** الجرد اللي بيتستبدل، لو المستخدم أكد الاستبدال. */
  supersedesId?: string | null;
}

/** `exactOptionalPropertyTypes`: الحقول الاختيارية ما تتبعتش كـundefined. */
function submitDeps(deps: StockWriteDeps): { db?: QueueDb; nudge?: () => void } {
  const out: { db?: QueueDb; nudge?: () => void } = {};
  if (deps.db) out.db = deps.db;
  if (deps.nudge) out.nudge = deps.nudge;
  return out;
}

export interface StockWriteDeps {
  db?: QueueDb;
  nudge?: () => void;
  /** حقن مولّد المعرّف في الاختبارات. */
  newId?: () => string;
}

/**
 * تسجيل جرد: البصمة بتتحسب هنا من نفس الحمولة اللي بتتبعت، والسيرفر بيعيد
 * حسابها ويقارنها — أي اختلاف بين الجهازين = `digest_mismatch`.
 */
export async function recordStockCount(
  input: StockCountInput,
  deps: StockWriteDeps = {},
): Promise<string> {
  // فحص المدخلات هنا قبل الطابور: السيرفر بيرفض الكسور والسالب بـ
  // `bad_payload` العام، والمستخدم لازم يعرف السبب في مكانه (مراجعة موحّدة،
  // متوسطة-4 ومتوسطة-6).
  if (!piastres(input.liveHeads, 0, STOCK_LIVE_HEADS_MAX)) throw new Error('bad_live_heads');
  if (!piastres(input.liveGrams, 0, STOCK_LIVE_GRAMS_MAX)) throw new Error('bad_live_grams');
  if (!piastres(input.liveValue, 0, STOCK_LIVE_VALUE_MAX)) throw new Error('bad_live_value');
  if (input.lines.length > STOCK_LINES_MAX) throw new Error('too_many_lines');
  for (const line of input.lines) {
    if (!piastres(line.qty, 0, STOCK_QTY_MAX) || !piastres(line.value, 0, STOCK_VALUE_MAX)) {
      throw new Error('bad_line');
    }
  }
  // اتساق الفراخ الحية: رؤوس/وزن من غير قيمة أو العكس = صفر (بند 2).
  if ((input.liveHeads === 0 && input.liveGrams === 0) !== (input.liveValue === 0)) {
    throw new Error('live_mismatch');
  }
  const total = input.liveValue + input.lines.reduce((sum, line) => sum + line.value, 0);
  // سقف العمود `integer` في الاتجاهين: مجموع قيم السطور ممكن يعدّي السقف حتى لو
  // كل سطر جوه حدوده (مراجعة موحّدة، منخفضة-3).
  if (total > STOCK_LIVE_VALUE_MAX) throw new Error('stock_total_overflow');
  // وقت العد بصيغة واحدة: نفس اللحظة بـ`Z` وبـ`+02:00` كانت بتدي بصمتين
  // مختلفتين، والسيرفر بيقارن النص زي ما وصل (مراجعة موحّدة، منخفضة-9).
  // الفحص قبل `toISOString`: التاريخ الغلط بيرمي RangeError قبل ما نوصل لفحص NaN.
  const countedMs = Date.parse(input.countedAt);
  if (Number.isNaN(countedMs)) throw new Error('bad_counted_at');
  const countedAt = new Date(countedMs).toISOString();
  const countId = (deps.newId ?? (() => crypto.randomUUID()))();
  const values = {
    stock_count_id: countId,
    target_month: input.targetMonth,
    counted_at: countedAt,
    live_heads: input.liveHeads,
    live_grams: input.liveGrams,
    live_value: input.liveValue,
    count_digest: countDigest({
      targetMonth: input.targetMonth,
      countedAt,
      liveHeads: input.liveHeads,
      liveGrams: input.liveGrams,
      liveValue: input.liveValue,
      lines: input.lines,
    }),
    lines: input.lines.map((line) => ({
      product_id: line.productId,
      qty: line.qty,
      value: line.value,
    })),
    note: input.note ?? null,
    supersedes_id: input.supersedesId ?? null,
  };
  const { opId } = await submitOp('record_stock_count', values, submitDeps(deps));
  return opId;
}

/** إقرار «ختامي الشهر اللي قبله = صفر» لشهر سابق. */
export async function setOpeningZeroAck(
  month: string,
  supersedesId: string | null = null,
  deps: StockWriteDeps = {},
): Promise<string> {
  const { opId } = await submitOp(
    'set_opening_zero_ack',
    { month, supersedes_id: supersedesId },
    submitDeps(deps),
  );
  return opId;
}

/** جرد لسه مستني الرفع — بيتعرض في الشاشة وبيتحسب `count_pending`. */
export interface PendingStockCount {
  opId: string;
  targetMonth: string;
  total: number;
  /** queued / uploading / failed — الفاشل رفعه لسه مش داخل في التقرير. */
  status: string;
}

interface PendingRow {
  op_id: string;
  payload: string;
  status: string;
}

/** الجردات اللي في الطابور (مش مرفوعة) — من `pending_ops` مباشرة. */
export async function listPendingStockCounts(db?: {
  getAll<T>(sql: string, params: unknown[]): Promise<T[]>;
}): Promise<PendingStockCount[]> {
  const reader =
    db ?? (getDb() as unknown as { getAll<T>(sql: string, params: unknown[]): Promise<T[]> });
  const rows = await reader.getAll<PendingRow>(
    `SELECT op_id, payload, status FROM pending_ops
      WHERE kind = 'record_stock_count' AND status IN ('queued', 'uploading', 'failed')
      ORDER BY created_at DESC`,
    [],
  );
  const out: PendingStockCount[] = [];
  for (const row of rows) {
    try {
      const payload = JSON.parse(row.payload) as {
        target_month?: string;
        live_value?: number;
        lines?: { value?: number }[];
      };
      const linesTotal = (payload.lines ?? []).reduce(
        (sum, line) => sum + Number(line.value ?? 0),
        0,
      );
      out.push({
        opId: row.op_id,
        targetMonth: payload.target_month ?? '',
        total: linesTotal + Number(payload.live_value ?? 0),
        status: row.status,
      });
    } catch {
      // حمولة قديمة/تالفة: مش بنكسر الشاشة عشانها.
    }
  }
  return out;
}

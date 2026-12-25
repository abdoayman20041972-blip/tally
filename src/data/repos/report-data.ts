/**
 * قراءة بيانات التقارير من القاعدة المحلية (المرحلة 6، بند 0).
 *
 * القاعدة الملزمة: كل دالة بتاخد (shopId, from, to) صريحة، وبتفلتر `shop_id`
 * و`business_date BETWEEN` والحالة المسموحة، وبترجع **صفوف** — المجاميع كلها في
 * الدومين. والكاش كله من استعلام واحد بشكل `cash_flow` (نفس الـview اللي على
 * السيرفر في 0070)، فمفيش تقرير بيجمع من الجداول بنفسه.
 *
 * فرق واحد بين الجهاز والسيرفر: السيرفر بيحوّل `voided_at` لتاريخ القاهرة
 * بـ`at time zone`، وSQLite هنا بيستخدم `localtime` (الجهاز في القاهرة).
 */
import { getDb } from '../db';
import type { AckRow, CountRow } from '../../domain/stock';
import type { CashKind, CashRow, RetroAdjustment, WasteInfo } from '../../domain/report';

/** أقل واجهة قراءة محتاجينها — بتخلي الشاشة والدومين يتختبروا من غير قاعدة. */
export interface ReportReadDb {
  getAll<T>(sql: string, params: unknown[]): Promise<T[]>;
}

function readDb(db?: ReportReadDb): ReportReadDb {
  return db ?? (getDb() as unknown as ReportReadDb);
}

/**
 * نفس خريطة `cash_flow` في 0070 بالحرف: النوع والإشارة لكل مصدر.
 * `tests/unit/cash-flow-map.test.ts` بيقارن الاتنين، فأي خريطة بتتغير في ناحية
 * لوحدها بترجع حمرا.
 */
export const CASH_FLOW_SQL = `
SELECT business_date, kind, direction, amount FROM (
  SELECT shop_id, business_date, 'sale_payment' AS kind, 'in' AS direction, abs(amount) AS amount
    FROM sale_payments WHERE kind IN ('sale_cash', 'edit_extra')
  UNION ALL
  SELECT shop_id, business_date, 'refund', 'out', abs(amount)
    FROM sale_payments WHERE kind IN ('edit_refund', 'void_refund')
  UNION ALL
  SELECT shop_id, business_date, 'collection', 'in', abs(amount)
    FROM customer_ledger WHERE reason = 'collection'
  UNION ALL
  SELECT shop_id, business_date, 'collection_void', 'out', abs(amount)
    FROM customer_ledger WHERE reason = 'collection_void'
  UNION ALL
  SELECT shop_id, business_date, 'supplier_payment', 'out', abs(amount)
    FROM supplier_ledger WHERE reason = 'payment'
  UNION ALL
  SELECT shop_id, business_date, 'supplier_payment_void', 'in', abs(amount)
    FROM supplier_ledger WHERE reason = 'payment_void'
  UNION ALL
  SELECT shop_id, business_date, 'expense', 'out', amount
    FROM expenses
  UNION ALL
  SELECT shop_id, date(voided_at, 'localtime'), 'expense_void', 'in', refund_amount
    FROM expenses WHERE voided_at IS NOT NULL AND refund_amount > 0
)
WHERE shop_id = ? AND business_date BETWEEN ? AND ?
`;

/** صفوف حركة الكاش للفترة. */
export async function readCashFlow(
  shopId: string,
  from: string,
  to: string,
  db?: ReportReadDb,
): Promise<CashRow[]> {
  const rows = await readDb(db).getAll<{
    business_date: string;
    kind: string;
    direction: string;
    amount: number;
  }>(CASH_FLOW_SQL, [shopId, from, to]);
  return rows.map((row) => ({
    businessDate: row.business_date,
    kind: row.kind as CashKind,
    direction: row.direction === 'in' ? 'in' : 'out',
    amount: Number(row.amount ?? 0),
  }));
}

async function total(sql: string, params: unknown[], db?: ReportReadDb): Promise<number> {
  const rows = await readDb(db).getAll<{ total: number | null }>(sql, params);
  return Number(rows[0]?.total ?? 0);
}

/** Σ مبيعات الشهر (النهائي بس). */
export function readSalesTotal(shopId: string, from: string, to: string, db?: ReportReadDb) {
  return total(
    `SELECT COALESCE(SUM(total), 0) AS total FROM sales
      WHERE shop_id = ? AND status = 'final' AND business_date BETWEEN ? AND ?`,
    [shopId, from, to],
    db,
  );
}

/** Σ الآجل في مبيعات الشهر. */
export function readCreditTotal(shopId: string, from: string, to: string, db?: ReportReadDb) {
  return total(
    `SELECT COALESCE(SUM(on_credit), 0) AS total FROM sales
      WHERE shop_id = ? AND status = 'final' AND business_date BETWEEN ? AND ?`,
    [shopId, from, to],
    db,
  );
}

/** Σ المشتريات غير الملغية. */
export function readPurchasesTotal(shopId: string, from: string, to: string, db?: ReportReadDb) {
  return total(
    `SELECT COALESCE(SUM(total), 0) AS total FROM purchases
      WHERE shop_id = ? AND status <> 'void' AND business_date BETWEEN ? AND ?`,
    [shopId, from, to],
    db,
  );
}

/**
 * Σ المصروفات = مصروفات الفترة (كلها، ملغية أو لأ) ناقص الردود اللي حصلت في
 * الفترة. الاستحقاق بيفضل في شهر المصروف (قرار 10)، والرد بيقلّل الشهر اللي
 * اترد فيه — فنفس اللي بيتحرك في الكاش بالظبط، والجزء غير المردود ما بيختفيش.
 */
export async function readExpensesTotal(
  shopId: string,
  from: string,
  to: string,
  db?: ReportReadDb,
): Promise<number> {
  const rows = await readDb(db).getAll<{ total: number | null }>(
    `SELECT
       COALESCE((SELECT SUM(amount) FROM expenses
                  WHERE shop_id = ? AND business_date BETWEEN ? AND ?), 0)
       - COALESCE((SELECT SUM(refund_amount) FROM expenses
                    WHERE shop_id = ? AND voided_at IS NOT NULL
                      AND date(voided_at, 'localtime') BETWEEN ? AND ?), 0) AS total`,
    [shopId, from, to, shopId, from, to],
  );
  return Number(rows[0]?.total ?? 0);
}

/**
 * «تعديلات واردة» (قرار 10): إلغاءات حصلت في الشهر ده لصفوف شهر أقدم.
 * المبلغ بالسالب لأنه بينقّص الشهر الجديد، ومش داخل في مكسبه.
 */
export async function readRetroAdjustments(
  shopId: string,
  from: string,
  to: string,
  db?: ReportReadDb,
): Promise<RetroAdjustment> {
  const rows = await readDb(db).getAll<{ cnt: number; total: number | null }>(
    `SELECT COUNT(*) AS cnt, COALESCE(SUM(total), 0) AS total FROM (
       SELECT total, voided_at, business_date FROM sales
        WHERE shop_id = ? AND status = 'void' AND voided_at IS NOT NULL
       UNION ALL
       SELECT total, voided_at, business_date FROM purchases
        WHERE shop_id = ? AND status = 'void'
       UNION ALL
       SELECT amount AS total, voided_at, business_date FROM expenses
        WHERE shop_id = ? AND voided_at IS NOT NULL
     )
     WHERE date(voided_at, 'localtime') BETWEEN ? AND ? AND business_date < ?`,
    [shopId, shopId, shopId, from, to, from],
  );
  return {
    count: Number(rows[0]?.cnt ?? 0),
    amount: -Number(rows[0]?.total ?? 0),
  };
}

/** الهالك: كمية وقيمة (كمية × سعر الصنف الحالي — مفيش سعر مخزّن في `waste_logs`). */
export async function readWaste(
  shopId: string,
  from: string,
  to: string,
  db?: ReportReadDb,
): Promise<WasteInfo> {
  const rows = await readDb(db).getAll<{ qty: number | null; value: number | null }>(
    `SELECT COALESCE(SUM(w.qty), 0) AS qty, COALESCE(SUM(w.qty * COALESCE(p.price, 0)), 0) AS value
       FROM waste_logs w LEFT JOIN products p ON p.id = w.product_id
      WHERE w.shop_id = ? AND w.business_date BETWEEN ? AND ?`,
    [shopId, from, to],
  );
  return { qty: Number(rows[0]?.qty ?? 0), value: Number(rows[0]?.value ?? 0) };
}

/** ديون العملاء ومستحق الموردين لحظة الحساب. */
export async function readDebts(
  shopId: string,
  asOf: string,
  db?: ReportReadDb,
): Promise<{ customers: number; suppliers: number; asOf: string }> {
  const rows = await readDb(db).getAll<{ customers: number | null; suppliers: number | null }>(
    `SELECT
       (SELECT COALESCE(SUM(amount), 0) FROM customer_ledger WHERE shop_id = ?) AS customers,
       (SELECT COALESCE(SUM(amount), 0) FROM supplier_ledger WHERE shop_id = ?) AS suppliers`,
    [shopId, shopId],
  );
  return {
    customers: Number(rows[0]?.customers ?? 0),
    suppliers: Number(rows[0]?.suppliers ?? 0),
    asOf,
  };
}

/** عدد الصفوف اللي تاريخها ناقص/مستحيل في الفترة (بتتستبعد وموسومة). */
export async function readBadDates(
  shopId: string,
  from: string,
  to: string,
  db?: ReportReadDb,
): Promise<number> {
  const rows = await readDb(db).getAll<{ cnt: number }>(
    `SELECT COUNT(*) AS cnt FROM (
       SELECT business_date, shop_id FROM sales
       UNION ALL SELECT business_date, shop_id FROM purchases
       UNION ALL SELECT business_date, shop_id FROM expenses
     )
     WHERE shop_id = ? AND business_date BETWEEN ? AND ?
       AND business_date NOT GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'`,
    [shopId, from, to],
  );
  return Number(rows[0]?.cnt ?? 0);
}

interface CountDbRow {
  id: string;
  target_month: string;
  counted_at: string;
  created_at: string;
  total_value: number;
  status: string;
  lines_count: number;
  partial: number;
}

function toCount(row: CountDbRow): CountRow {
  return {
    id: row.id,
    targetMonth: row.target_month,
    countedAt: row.counted_at,
    createdAt: row.created_at,
    totalValue: Number(row.total_value ?? 0),
    status: (row.status as CountRow['status']) ?? 'accepted',
    linesCount: Number(row.lines_count ?? 0),
    partial: Boolean(row.partial),
  };
}

/** كل جردات المحل (تاريخ الجرد) — الاختيار نفسه في الدومين. */
export async function readCounts(shopId: string, db?: ReportReadDb): Promise<CountRow[]> {
  const rows = await readDb(db).getAll<CountDbRow>(
    `SELECT id, target_month, counted_at, created_at, total_value, status, lines_count, partial
       FROM stock_counts WHERE shop_id = ?`,
    [shopId],
  );
  return rows.map(toCount);
}

/** سطور جرد واحد (شاشة التاريخ). */
export async function readCountLines(
  shopId: string,
  countId: string,
  db?: ReportReadDb,
): Promise<{ productId: string; qty: number; value: number }[]> {
  const rows = await readDb(db).getAll<{ product_id: string; qty: number; line_value: number }>(
    `SELECT product_id, qty, line_value FROM stock_count_lines
      WHERE shop_id = ? AND stock_count_id = ?`,
    [shopId, countId],
  );
  return rows.map((row) => ({
    productId: row.product_id,
    qty: Number(row.qty ?? 0),
    value: Number(row.line_value ?? 0),
  }));
}

/** إقرارات المحل. */
export async function readAcks(shopId: string, db?: ReportReadDb): Promise<AckRow[]> {
  const rows = await readDb(db).getAll<{ id: string; month: string; superseded_by: string | null }>(
    `SELECT id, month, superseded_by FROM opening_zero_acks WHERE shop_id = ?`,
    [shopId],
  );
  return rows.map((row) => ({
    id: row.id,
    month: String(row.month).slice(0, 7),
    supersededBy: row.superseded_by ?? null,
  }));
}

/** حالة الطابور: معلقة على الجهاز، وفي المراجعة، ومرفوضة. */
export async function readQueueState(
  db?: ReportReadDb,
): Promise<{ pendingOps: number; reviewOps: number; rejectedOps: number }> {
  const rows = await readDb(db).getAll<{ pending: number; review: number; rejected: number }>(
    `SELECT
       (SELECT COUNT(*) FROM pending_ops WHERE status IN ('queued', 'uploading')) AS pending,
       (SELECT COUNT(*) FROM review_queue WHERE status = 'pending') AS review,
       (SELECT COUNT(*) FROM pending_ops WHERE status = 'failed') AS rejected`,
    [],
  );
  return {
    pendingOps: Number(rows[0]?.pending ?? 0),
    reviewOps: Number(rows[0]?.review ?? 0),
    rejectedOps: Number(rows[0]?.rejected ?? 0),
  };
}

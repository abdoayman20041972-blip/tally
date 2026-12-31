/**
 * قراءة بيانات التقارير من القاعدة المحلية (المرحلة 6، بند 0).
 *
 * القاعدة الملزمة: كل دالة بتاخد (shopId, from, to) صريحة، وبتفلتر `shop_id`
 * والمدى والحالة المسموحة، **وبترجع صفوف** — المجاميع في الدومين. والكاش كله من
 * استعلام واحد بشكل `cash_flow` (نفس الـview اللي على السيرفر في 0070)، فمفيش
 * تقرير بيجمع من الجداول بنفسه.
 *
 * كل قراءة بتدخل الحساب بتستبعد الصفوف اللي تاريخها شاذ (`report-dates.ts`)،
 * لأن قرار 7: الشاذ بيتستبعد ويتعدّ، ما بيدخلش الحساب.
 *
 * فرق واحد بين الجهاز والسيرفر: السيرفر بيحوّل `voided_at` لتاريخ القاهرة
 * بـ`at time zone`، وSQLite مفيهاش قاعدة مناطق زمنية — فبندبعت إزاحة القاهرة
 * للفترة كبارامتر (`date(voided_at, '+120 minutes')`).
 */
import { getDb } from '../db';
import type { CashKind, CashRow, RetroAdjustment, WasteInfo } from '../../domain/report';
import { cairoOffsetModifier } from '../../domain/dates';
import { BAD_ROW_SQL, badRowParams, cleanRangeParams, cleanRangeSql } from './report-dates';

/** أقل واجهة قراءة محتاجينها — بتخلي الشاشة والدومين يتختبروا من غير قاعدة. */
export interface ReportReadDb {
  getAll<T>(sql: string, params: unknown[]): Promise<T[]>;
}

function readDb(db?: ReportReadDb): ReportReadDb {
  return db ?? (getDb() as unknown as ReportReadDb);
}

/**
 * نفس خريطة `cash_flow` في 0070 بالحرف: النوع والإشارة لكل مصدر.
 * `tests/unit/phase6-cash-flow-map.test.ts` بيقارن الاتنين، فأي خريطة بتتغير في
 * ناحية لوحدها بترجع حمرا.
 *
 * بارامترات: إزاحة القاهرة، ثم المحل والمدى، ثم بارامترات الصف الشاذ.
 */
export const CASH_FLOW_SQL = `
SELECT business_date, kind, direction, amount FROM (
  SELECT shop_id, business_date, created_at, 'sale_payment' AS kind, 'in' AS direction,
         abs(amount) AS amount
    FROM sale_payments WHERE kind IN ('sale_cash', 'edit_extra')
  UNION ALL
  SELECT shop_id, business_date, created_at, 'refund', 'out', abs(amount)
    FROM sale_payments WHERE kind IN ('edit_refund', 'void_refund')
  UNION ALL
  SELECT shop_id, business_date, created_at, 'collection', 'in', abs(amount)
    FROM customer_ledger WHERE reason = 'collection'
  UNION ALL
  SELECT shop_id, business_date, created_at, 'collection_void', 'out', abs(amount)
    FROM customer_ledger WHERE reason = 'collection_void'
  UNION ALL
  SELECT shop_id, business_date, created_at, 'supplier_payment', 'out', abs(amount)
    FROM supplier_ledger WHERE reason = 'payment'
  UNION ALL
  SELECT shop_id, business_date, created_at, 'supplier_payment_void', 'in', abs(amount)
    FROM supplier_ledger WHERE reason = 'payment_void'
  UNION ALL
  SELECT shop_id, business_date, created_at, 'expense', 'out', amount
    FROM expenses
  UNION ALL
  SELECT shop_id, date(voided_at, ?), created_at, 'expense_void', 'in', refund_amount
    FROM expenses WHERE voided_at IS NOT NULL AND refund_amount > 0
)
WHERE shop_id = ? AND business_date BETWEEN ? AND ? AND NOT ${BAD_ROW_SQL}
`;

/** صفوف حركة الكاش للفترة. */
export async function readCashFlow(
  shopId: string,
  from: string,
  to: string,
  today: string,
  db?: ReportReadDb,
): Promise<CashRow[]> {
  const rows = await readDb(db).getAll<{
    business_date: string;
    kind: string;
    direction: string;
    amount: number;
  }>(CASH_FLOW_SQL, [cairoOffsetModifier(from), shopId, from, to, ...badRowParams(shopId, today)]);
  return rows.map((row) => ({
    businessDate: row.business_date,
    kind: row.kind as CashKind,
    direction: row.direction === 'in' ? 'in' : 'out',
    amount: Number(row.amount ?? 0),
  }));
}

/**
 * «تعديلات واردة» (قرار 10): إلغاءات حصلت في الشهر ده لصفوف شهر أقدم.
 *
 * القيمة = أثر الإلغاء على مكسب الشهر الأصلي: فاتورة قديمة اتلغت بتنقّص
 * مبيعاتها، ومصروف قديم اتلغى بيرجّع **مبلغ الرد** (`refund_amount`) مش المبلغ
 * الكامل — الجزء اللي ما اتردش بيفضل مصروف، والرد هو اللي رجع.
 *
 * المصدر: `sales.voided_at` و`expenses.voided_at` — الجدولين الوحيدين اللي
 * فيهم وقت إلغاء في المخطط الأساسي. المشتريات مفيهاش عمود وقت إلغاء، فإلغاء
 * المشتريات مش داخل في السطر ده لحد ما المرحلة 5 تحدد عموده (مسجّل في
 * DECISIONS) — بدل ما نخمّن تاريخ من `created_at`.
 */
export async function readRetroAdjustments(
  shopId: string,
  from: string,
  to: string,
  db?: ReportReadDb,
): Promise<RetroAdjustment> {
  const rows = await readDb(db).getAll<{
    cnt: number;
    sales_total: number | null;
    refund_total: number | null;
  }>(
    `SELECT COUNT(*) AS cnt,
            COALESCE(SUM(sales_part), 0) AS sales_total,
            COALESCE(SUM(refund_part), 0) AS refund_total
       FROM (
         SELECT total AS sales_part, 0 AS refund_part, voided_at, business_date FROM sales
          WHERE shop_id = ? AND status = 'void' AND voided_at IS NOT NULL
         UNION ALL
         SELECT 0, refund_amount, voided_at, business_date FROM expenses
          WHERE shop_id = ? AND voided_at IS NOT NULL AND refund_amount > 0
       )
      WHERE date(voided_at, ?) BETWEEN ? AND ? AND business_date < ?`,
    [shopId, shopId, cairoOffsetModifier(from), from, to, from],
  );
  const sales = Number(rows[0]?.sales_total ?? 0);
  const refunds = Number(rows[0]?.refund_total ?? 0);
  return { count: Number(rows[0]?.cnt ?? 0), amount: refunds - sales };
}

/**
 * الهالك: كمية وقيمة. مفيش سعر مخزّن في `waste_logs`، فالقيمة = الكمية × سعر
 * الصنف الحالي، وبس للسطور اللي وحدتها هي وحدة الصنف — عشان كمية بالجرام على
 * سعر الكيلو ما تتضاعفش 1000 مرة (مراجعة موحّدة، متوسط-8).
 */
export async function readWaste(
  shopId: string,
  from: string,
  to: string,
  today: string,
  db?: ReportReadDb,
): Promise<WasteInfo> {
  const rows = await readDb(db).getAll<{ qty: number | null; value: number | null }>(
    `SELECT COALESCE(SUM(w.qty), 0) AS qty,
            COALESCE(SUM(CASE WHEN p.unit = w.unit THEN w.qty * p.price ELSE 0 END), 0) AS value
       FROM waste_logs w LEFT JOIN products p ON p.id = w.product_id
      WHERE w.shop_id = ? AND ${cleanRangeSql('w.')}`,
    [shopId, ...cleanRangeParams(shopId, from, to, today)],
  );
  return { qty: Number(rows[0]?.qty ?? 0), value: Number(rows[0]?.value ?? 0) };
}

/** ديون العملاء ومستحق الموردين **لحظة الحساب** — القيود المستقبلية مش داخلة. */
export async function readDebts(
  shopId: string,
  asOf: string,
  db?: ReportReadDb,
): Promise<{ customers: number; suppliers: number; asOf: string }> {
  const rows = await readDb(db).getAll<{ customers: number | null; suppliers: number | null }>(
    `SELECT
       (SELECT COALESCE(SUM(amount), 0) FROM customer_ledger
         WHERE shop_id = ? AND business_date <= ?) AS customers,
       (SELECT COALESCE(SUM(amount), 0) FROM supplier_ledger
         WHERE shop_id = ? AND business_date <= ?) AS suppliers`,
    [shopId, asOf, shopId, asOf],
  );
  return {
    customers: Number(rows[0]?.customers ?? 0),
    suppliers: Number(rows[0]?.suppliers ?? 0),
    asOf,
  };
}

/** أصناف الشهر مرتبة بالقيمة (بند 5): الكمية والوحدة والقيمة. */
export async function readTopProducts(
  shopId: string,
  from: string,
  to: string,
  db?: ReportReadDb,
): Promise<{ name: string; qty: number; unit: string; value: number }[]> {
  const rows = await readDb(db).getAll<{
    name: string;
    qty: number | null;
    unit: string;
    value: number | null;
  }>(
    `SELECT l.name_snapshot AS name, l.unit AS unit,
            SUM(l.qty) AS qty, SUM(l.line_total) AS value
       FROM sale_lines l JOIN sales s ON s.id = l.sale_id
      WHERE l.shop_id = ? AND s.status = 'final' AND s.business_date BETWEEN ? AND ?
        AND l.removed_at IS NULL
      GROUP BY l.name_snapshot, l.unit
      ORDER BY value DESC
      LIMIT 10`,
    [shopId, from, to],
  );
  return rows.map((row) => ({
    name: row.name,
    qty: Number(row.qty ?? 0),
    unit: row.unit,
    value: Number(row.value ?? 0),
  }));
}

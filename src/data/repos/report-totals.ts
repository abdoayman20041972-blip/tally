/**
 * صفوف المجاميع المالية (المرحلة 6، بند 0): الدالة بترجع **صفوف**، والمجموع
 * في الدومين (`domain/report-sums.ts`) — زي ما بند 0 نص: «بترجع صفوف — المجاميع
 * كلها في الدومين».
 *
 * كل دالة بتستبعد الصفوف اللي تاريخها شاذ (`report-dates.ts`) وبتفلتر الحالة
 * المسموحة، فالرقم اللي بيروح للشاشة مش بيعدّ صف مستبعد.
 */
import { getDb } from '../db';
import { cleanRangeParams, cleanRangeSql } from './report-dates';
import type { AmountRow, ExpenseRow } from '../../domain/report-types';

export type { AmountRow, ExpenseRow };

export interface TotalReadDb {
  getAll<T>(sql: string, params: unknown[]): Promise<T[]>;
}

function readDb(db?: TotalReadDb): TotalReadDb {
  return db ?? (getDb() as unknown as TotalReadDb);
}

async function amountRows(
  sql: string,
  params: unknown[],
  db?: TotalReadDb,
): Promise<AmountRow[]> {
  const rows = await readDb(db).getAll<{ businessDate: string; amount: number | null }>(sql, params);
  return rows.map((row) => ({
    businessDate: row.businessDate,
    amount: Number(row.amount ?? 0),
  }));
}

/** مبيعات الفترة (النهائي بس). */
export function readSalesRows(
  shopId: string,
  from: string,
  to: string,
  today: string,
  db?: TotalReadDb,
): Promise<AmountRow[]> {
  return amountRows(
    `SELECT business_date AS businessDate, total AS amount FROM sales
      WHERE shop_id = ? AND status = 'final' AND ${cleanRangeSql()}`,
    [shopId, ...cleanRangeParams(shopId, from, to, today)],
    db,
  );
}

/** الآجل في مبيعات الفترة. */
export function readCreditRows(
  shopId: string,
  from: string,
  to: string,
  today: string,
  db?: TotalReadDb,
): Promise<AmountRow[]> {
  return amountRows(
    `SELECT business_date AS businessDate, on_credit AS amount FROM sales
      WHERE shop_id = ? AND status = 'final' AND ${cleanRangeSql()}`,
    [shopId, ...cleanRangeParams(shopId, from, to, today)],
    db,
  );
}

/** مشتريات الفترة (غير الملغية). */
export function readPurchaseRows(
  shopId: string,
  from: string,
  to: string,
  today: string,
  db?: TotalReadDb,
): Promise<AmountRow[]> {
  return amountRows(
    `SELECT business_date AS businessDate, total AS amount FROM purchases
      WHERE shop_id = ? AND status <> 'void' AND ${cleanRangeSql()}`,
    [shopId, ...cleanRangeParams(shopId, from, to, today)],
    db,
  );
}

/**
 * مصروفات الفترة: المبلغ ومبلغ الرد لكل صف. الصف الملغي بيفضل في القايمة —
 * الاستحقاق في شهر المصروف، والرد بيقلّله (قرار 10) — فالمجموع في الدومين.
 */
export async function readExpenseRows(
  shopId: string,
  from: string,
  to: string,
  today: string,
  db?: TotalReadDb,
): Promise<ExpenseRow[]> {
  const rows = await readDb(db).getAll<{
    businessDate: string;
    amount: number | null;
    refundAmount: number | null;
  }>(
    `SELECT business_date AS businessDate, amount,
            CASE WHEN voided_at IS NULL THEN 0 ELSE COALESCE(refund_amount, 0) END AS refundAmount
       FROM expenses
      WHERE shop_id = ? AND ${cleanRangeSql()}`,
    [shopId, ...cleanRangeParams(shopId, from, to, today)],
    db,
  );
  return rows.map((row) => ({
    businessDate: row.businessDate,
    amount: Number(row.amount ?? 0),
    refundAmount: Number(row.refundAmount ?? 0),
  }));
}

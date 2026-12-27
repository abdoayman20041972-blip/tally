/**
 * قراءة كشف حساب العميل من `customer_ledger` (المرحلة 6، بند 6).
 *
 * الرصيد المرحّل = مجموع القيود قبل أول يوم في الفترة، والقيود في الفترة
 * بترجع صفوف — الترتيب والرصيد التراكمي في الدومين.
 */
import { getDb } from '../db';
import { statementKindFor, type StatementEntry } from '../../domain/statement';

export interface StatementReadDb {
  getAll<T>(sql: string, params: unknown[]): Promise<T[]>;
}

function readDb(db?: StatementReadDb): StatementReadDb {
  return db ?? (getDb() as unknown as StatementReadDb);
}

interface LedgerRow {
  id: string;
  business_date: string;
  at: string;
  reason: string;
  amount: number;
  ref_id: string | null;
  reversed_ref_id: string | null;
  /** صف تاني بيعكس الصف ده (القيد العكسي بيشاور عليه بـ`reversed_ref_id`). */
  reversed_by: number;
}

/** الرصيد قبل `from` — أساس «رصيد مرحّل» في الكشف. */
export async function readOpeningBalance(
  shopId: string,
  customerId: string,
  from: string,
  db?: StatementReadDb,
): Promise<number> {
  const rows = await readDb(db).getAll<{ total: number | null }>(
    `SELECT COALESCE(SUM(amount), 0) AS total FROM customer_ledger
      WHERE shop_id = ? AND customer_id = ? AND business_date < ?`,
    [shopId, customerId, from],
  );
  return Number(rows[0]?.total ?? 0);
}

/** قيود العميل في الفترة (شاملة اليومين). */
export async function readStatementEntries(
  shopId: string,
  customerId: string,
  from: string,
  to: string,
  db?: StatementReadDb,
): Promise<StatementEntry[]> {
  const rows = await readDb(db).getAll<LedgerRow>(
    `SELECT l.id, l.business_date, l.at, l.reason, l.amount, l.ref_id, l.reversed_ref_id,
            EXISTS (
              SELECT 1 FROM customer_ledger r WHERE r.reversed_ref_id = l.id
            ) AS reversed_by
       FROM customer_ledger l
      WHERE l.shop_id = ? AND l.customer_id = ? AND l.business_date BETWEEN ? AND ?
      ORDER BY l.business_date, l.at, l.id`,
    [shopId, customerId, from, to],
  );
  return rows.map((row) => ({
    id: row.id,
    businessDate: row.business_date,
    at: row.at,
    kind: statementKindFor(row.reason),
    amount: Number(row.amount ?? 0),
    refId: row.ref_id ?? null,
    // «ملغي» للقيد الأصلي اللي اتعمله عكس، و«عكسي» للقيد العكسي نفسه — مش
    // الاتنين على صف واحد (مراجعة موحّدة، متوسطة-5).
    voided: Number(row.reversed_by ?? 0) === 1,
    reversed: row.reversed_ref_id !== null,
  }));
}

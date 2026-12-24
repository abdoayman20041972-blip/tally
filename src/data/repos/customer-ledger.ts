/**
 * دفتر العميل (المرحلة 3، بند 10): الرصيد، والتحصيلات، وإلغاء التحصيل.
 *
 * الرصيد بيتحسب محليًا من مجموع القيود — أوفلاين ومن غير شبكة — عشان حد الدين
 * يتقفل عليه وقت البيع (بند 5).
 */
import { getDb } from '../db';

export interface LedgerRow {
  id: string;
  customer_id: string;
  amount: number;
  reason: string;
  ref_id: string | null;
  reversed_ref_id: string | null;
  business_date: string;
  at: string;
  note: string | null;
}

/** Σ القيود: موجب = عليه، سالب = له. */
export async function balance(customerId: string): Promise<number> {
  const rows = await getDb().getAll<{ balance: number | null }>(
    'SELECT sum(amount) AS balance FROM customer_ledger WHERE customer_id = ?',
    [customerId],
  );
  return rows[0]?.balance ?? 0;
}

export async function listEntries(customerId: string): Promise<LedgerRow[]> {
  return getDb().getAll<LedgerRow>(
    `SELECT id, customer_id, amount, reason, ref_id, reversed_ref_id, business_date, at, note
     FROM customer_ledger WHERE customer_id = ? ORDER BY at DESC`,
    [customerId],
  );
}

/** تحصيلات العميل اللي لسه ممكن تتلغي (مش ملغية قبل كده). */
export async function listCollections(customerId: string): Promise<LedgerRow[]> {
  return getDb().getAll<LedgerRow>(
    `SELECT l.id, l.customer_id, l.amount, l.reason, l.ref_id, l.reversed_ref_id,
            l.business_date, l.at, l.note
     FROM customer_ledger l
     WHERE l.customer_id = ? AND l.reason = 'collection'
       AND NOT EXISTS (
         SELECT 1 FROM customer_ledger r
         WHERE r.reversed_ref_id = l.id AND r.reason = 'collection_void'
       )
     ORDER BY l.at DESC`,
    [customerId],
  );
}

export async function getLedgerEntry(id: string): Promise<LedgerRow | null> {
  return getDb().getOptional<LedgerRow>(
    `SELECT id, customer_id, amount, reason, ref_id, reversed_ref_id, business_date, at, note
     FROM customer_ledger WHERE id = ?`,
    [id],
  );
}

export async function listLedgerForDay(shopId: string, date: string): Promise<LedgerRow[]> {
  return getDb().getAll<LedgerRow>(
    `SELECT id, customer_id, amount, reason, ref_id, reversed_ref_id, business_date, at, note
     FROM customer_ledger WHERE shop_id = ? AND business_date = ?`,
    [shopId, date],
  );
}

/** القيد الافتتاحي للعميل (لتصحيح الرصيد الافتتاحي). */
export async function openingBalance(customerId: string): Promise<LedgerRow | null> {
  return getDb().getOptional<LedgerRow>(
    `SELECT id, customer_id, amount, reason, ref_id, reversed_ref_id, business_date, at, note
     FROM customer_ledger
     WHERE customer_id = ? AND reason = 'opening_balance'
     ORDER BY at LIMIT 1`,
    [customerId],
  );
}

/** مجموع التصحيحات المسجلة على القيد الافتتاحي. */
export async function adjustedTotal(customerId: string): Promise<number> {
  const rows = await getDb().getAll<{ total: number | null }>(
    `SELECT sum(amount) AS total FROM customer_ledger
     WHERE customer_id = ? AND reason = 'adjust'`,
    [customerId],
  );
  return rows[0]?.total ?? 0;
}

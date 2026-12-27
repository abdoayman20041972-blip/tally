/**
 * قراءة الجرد والإقرار وحالة الطابور (المرحلة 6، بند 0 و2) — مقسومة عن
 * `report-data.ts` عشان قاعدة الـ300 سطر.
 */
import { getDb } from '../db';
import type { AckRow, CountRow } from '../../domain/stock';

/** أقل واجهة قراءة محتاجينها. */
export interface StockReadDb {
  getAll<T>(sql: string, params: unknown[]): Promise<T[]>;
}

function readDb(db?: StockReadDb): StockReadDb {
  return db ?? (getDb() as unknown as StockReadDb);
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
  active_products: number | null;
  supersedes_id: string | null;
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
    activeProducts: Number(row.active_products ?? 0),
    supersedesId: row.supersedes_id ?? null,
  };
}

/** كل جردات المحل (تاريخ الجرد) — الاختيار نفسه في الدومين. */
export async function readCounts(shopId: string, db?: StockReadDb): Promise<CountRow[]> {
  const rows = await readDb(db).getAll<CountDbRow>(
    `SELECT id, target_month, counted_at, created_at, total_value, status, lines_count, partial,
            active_products, supersedes_id
       FROM stock_counts WHERE shop_id = ?
      ORDER BY counted_at DESC, created_at DESC, id DESC`,
    [shopId],
  );
  return rows.map(toCount);
}

/** سطور جرد واحد (شاشة التاريخ). */
export async function readCountLines(
  shopId: string,
  countId: string,
  db?: StockReadDb,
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
export async function readAcks(shopId: string, db?: StockReadDb): Promise<AckRow[]> {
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

/**
 * حالة الطابور: معلقة على الجهاز، وفي المراجعة، ومرفوضة.
 *
 * `review_queue` متزامنة وبتشيل صفوف المحلات كلها، فبتتفلتر بالمحل — وإلا
 * عدّاد محل تاني كان بيظهر بعد تبديل الحساب (مراجعة موحّدة، متوسطة-7).
 * `pending_ops` محلية على الجهاز ومفيهاش عمود محل؛ الخطر مسجّل في `DEBT.md`.
 */
export async function readQueueState(
  shopId: string | null,
  db?: StockReadDb,
): Promise<{ pendingOps: number; reviewOps: number; rejectedOps: number }> {
  const rows = await readDb(db).getAll<{ pending: number; review: number; rejected: number }>(
    `SELECT
       (SELECT COUNT(*) FROM pending_ops WHERE status IN ('queued', 'uploading')) AS pending,
       (SELECT COUNT(*) FROM review_queue WHERE status = 'pending'
          ${shopId ? 'AND shop_id = ?' : ''}) AS review,
       (SELECT COUNT(*) FROM pending_ops WHERE status = 'failed') AS rejected`,
    shopId ? [shopId] : [],
  );
  return {
    pendingOps: Number(rows[0]?.pending ?? 0),
    reviewOps: Number(rows[0]?.review ?? 0),
    rejectedOps: Number(rows[0]?.rejected ?? 0),
  };
}

/**
 * قراءة الفواتير من قاعدة الجهاز (المرحلة 4، بند 5 و7 و8).
 *
 * SQL كله هنا: الواجهة ما بتكلمش القاعدة. جداول `sales` و`sale_lines` بتوصل
 * بالمزامنة من المرحلة 3 (البيع)؛ الشاشة بتقرا منها بس، والكتابة كلها من
 * `submitOp` (البوابة) زي أي عملية.
 *
 * `base_snapshot` بيتحسب محليًا بنفس صيغة السيرفر (0076) عشان التعديل يشتغل
 * أوفلاين: السيرفر بيقارن اللقطة اللي جاية من الجهاز بحالته، فأي اختلاف =
 * stale_base مراجعة.
 */
import { getDb } from '../db';
import { dayRangeUtc } from '../../domain/day-range';
import { linesDigest, type SaleBaseSnapshotWire, type Unit } from '../../domain/edit';

export interface LocalSale {
  id: string;
  receipt_no: string;
  status: string;
  customer_id: string | null;
  total: number;
  paid_cash: number;
  on_credit: number;
  rev: number;
  business_date: string | null;
  finalized_at: string | null;
  owner_device_code: string | null;
  created_by: string | null;
  over_limit: number;
}

export interface LocalSaleLine {
  id: string;
  product_id: string | null;
  name_snapshot: string;
  unit: string;
  qty: number;
  original_price_snapshot: number;
  price_snapshot: number;
  price_overridden: number;
  line_total: number;
  removed_at: string | null;
}

export interface SaleWithLines {
  sale: LocalSale;
  lines: LocalSaleLine[];
}

export async function loadSale(saleId: string): Promise<SaleWithLines | null> {
  const db = getDb();
  const sale = await db.getOptional<LocalSale>('SELECT * FROM sales WHERE id = ?', [saleId]);
  if (!sale) return null;
  const lines = await db.getAll<LocalSaleLine>(
    'SELECT * FROM sale_lines WHERE sale_id = ? ORDER BY created_at, id',
    [saleId],
  );
  return { sale, lines };
}

/** لقطة الأساس زي ما السيرفر بيحسبها (بند 1): كل رقم من صفوف الجهاز. */
export function baseSnapshotOf(input: SaleWithLines): SaleBaseSnapshotWire {
  const lines = input.lines.map((line) => ({
    lineId: line.id,
    qty: Number(line.qty),
    price: Number(line.price_snapshot),
    unit: line.unit as Unit,
    removed: line.removed_at !== null,
  }));
  return {
    rev: Number(input.sale.rev),
    total: Number(input.sale.total),
    paid_cash: Number(input.sale.paid_cash),
    on_credit: Number(input.sale.on_credit),
    customer_id: input.sale.customer_id,
    lines_digest: linesDigest(lines),
  };
}

/** العملية المعلقة على الفاتورة (تعديل/إلغاء) — بتقفل الحقول (بند 2). */
export async function pendingOpsForSale(
  saleId: string,
): Promise<{ opId: string; kind: string; status: string }[]> {
  const db = getDb();
  const rows = await db.getAll<{ op_id: string; kind: string; status: string; targets: string }>(
    `SELECT op_id, kind, status, targets FROM pending_ops
     WHERE kind IN ('edit_sale', 'void_sale', 'change_customer')
       AND status IN ('queued', 'review', 'failed')`,
    [],
  );
  // (ل-14) تحليل JSON بدل بحث نصي: `includes` كان بيطابق معرّفات جزئية.
  return rows
    .filter((row) => {
      try {
        const targets: unknown = JSON.parse(row.targets);
        return (
          Array.isArray(targets) &&
          targets.some((target) => (target as { id?: string } | null)?.id === saleId)
        );
      } catch {
        return false;
      }
    })
    .map((row) => ({ opId: row.op_id, kind: row.kind, status: row.status }));
}

/**
 * مدخل شاشة التعديل لأي فاتورة (بند 5): برقم الإيصال، مش من كشف العميل بس —
 * الفاتورة النقدية أو بلا عميل مالهاش قيد `sale_credit` في الكشف فما كانش
 * ليها مدخل خالص (مراجعة ميوز، جولة 4 عالي-6).
 */
export async function saleIdByReceipt(receiptNo: string, shopId: string): Promise<string | null> {
  // فلتر المحل مش تزيّد: رقم الإيصال بيتكرر بين المحلات، وبحث بلا فلتر بيفتح
  // فاتورة محل تاني لو الاستريم بينزّل أكتر من محل (مراجعة ميوز، جولة 6 متوسط).
  const row = await getDb().getOptional<{ id: string }>(
    'SELECT id FROM sales WHERE shop_id = ? AND receipt_no = ?',
    [shopId, receiptNo.trim()],
  );
  return row?.id ?? null;
}

/** فواتير محتاجة عرض في «ملغية ومعدلة» (بند 8): كل تاب بيقرا عموده. */
export interface AuditRow {
  id: string;
  receipt_no: string;
  at: string | null;
  by: string | null;
  total: number;
}

export async function auditRows(tab: string, day: string, shopId: string): Promise<AuditRow[]> {
  const db = getDb();
  // (م-10) فلتر المحل زي `saleIdByReceipt`، والمدى محسوب من اليوم المحلي (م-1)
  // بدل `substr(at, 1, 10)` على نص UTC.
  const { start, end } = dayRangeUtc(day);
  if (tab === 'voided') {
    return db.getAll<AuditRow>(
      `SELECT id, receipt_no, voided_at AS at, voided_by AS by, total FROM sales
       WHERE shop_id = ? AND status = 'void' AND voided_at >= ? AND voided_at < ?
       ORDER BY voided_at DESC`,
      [shopId, start, end],
    );
  }
  if (tab === 'over_limit') {
    return db.getAll<AuditRow>(
      `SELECT id, receipt_no, over_limit_at AS at, created_by AS by, total FROM sales
       WHERE shop_id = ? AND over_limit = 1 AND over_limit_at >= ? AND over_limit_at < ?
       ORDER BY over_limit_at DESC`,
      [shopId, start, end],
    );
  }
  if (tab === 'price_overridden') {
    return db.getAll<AuditRow>(
      `SELECT s.id, s.receipt_no, l.price_overridden_at AS at, l.price_overridden_by AS by,
              s.total
       FROM sales s JOIN sale_lines l ON l.sale_id = s.id
       WHERE s.shop_id = ? AND l.price_overridden = 1
         AND l.price_overridden_at >= ? AND l.price_overridden_at < ?
       GROUP BY s.id, s.receipt_no, l.price_overridden_at, l.price_overridden_by, s.total
       ORDER BY l.price_overridden_at DESC`,
      [shopId, start, end],
    );
  }
  return db.getAll<AuditRow>(
    `SELECT s.id, s.receipt_no, r.at AS at, r."by" AS by, s.total
     FROM entity_revisions r JOIN sales s ON s.id = r.entity_id
     WHERE r.shop_id = ? AND r.entity_type = 'sale' AND r.action = 'edit'
       AND r.at >= ? AND r.at < ?
     ORDER BY r.at DESC`,
    [shopId, start, end],
  );
}

export interface SaleRevision {
  id: string;
  rev: number;
  action: string | null;
  by: string | null;
  at: string;
  before: string | null;
  after: string | null;
}

export async function saleRevisions(saleId: string): Promise<SaleRevision[]> {
  const db = getDb();
  return db.getAll<SaleRevision>(
    `SELECT id, rev, action, "by" AS by, at, before_json AS before, after_json AS after
     FROM entity_revisions
     WHERE entity_type = 'sale' AND entity_id = ?
     ORDER BY rev`,
    [saleId],
  );
}

export interface LedgerRow {
  id: string;
  amount: number;
  /** (م-19) مين عمل القيد: إلغاء التحصيل لصاحبه أو للمالك. */
  created_by: string | null;
  reason: string;
  ref_id: string | null;
  reversed_ref_id: string | null;
  business_date: string;
  at: string;
  note: string | null;
}

export async function customerLedgerRows(customerId: string): Promise<LedgerRow[]> {
  const db = getDb();
  return db.getAll<LedgerRow>(
    `SELECT id, amount, reason, ref_id, reversed_ref_id, business_date, at, note, created_by
     FROM customer_ledger WHERE customer_id = ? ORDER BY at, id`,
    [customerId],
  );
}

/** رصيد العميل من الدفتر المحلي (Σ amount): موجب = عليه، سالب = له. */
export async function customerBalance(customerId: string | null): Promise<number> {
  if (!customerId) return 0;
  const db = getDb();
  const row = await db.getOptional<{ balance: number | null }>(
    'SELECT COALESCE(SUM(amount), 0) AS balance FROM customer_ledger WHERE customer_id = ?',
    [customerId],
  );
  return Number(row?.balance ?? 0);
}

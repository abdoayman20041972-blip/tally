/**
 * قراءة الفواتير من القاعدة المحلية (المرحلة 3، بند 3 و9).
 *
 * الشاشات بتقرا من هنا بس: الفواتير المفتوحة، السجل، الأسطر، الدفعات. كل
 * استعلام مقيّد بالمحل — صفوف محل تاني ما توصلش للشاشة أصلًا.
 */
import { getDb } from '../db';

export interface SaleRow {
  id: string;
  receipt_no: string;
  day_seq: number | null;
  opened_date: string | null;
  business_date: string | null;
  status: 'open' | 'final' | 'void';
  customer_id: string | null;
  owner_device_code: string | null;
  opened_at: string;
  finalized_at: string | null;
  total: number;
  paid_cash: number;
  on_credit: number;
  over_limit: number;
  rev: number;
  note: string | null;
  taken_over_by: string | null;
  taken_over_at: string | null;
  created_by: string | null;
}

export interface SaleLineRow {
  id: string;
  sale_id: string;
  product_id: string | null;
  name_snapshot: string;
  unit: 'kg' | 'piece' | 'head';
  qty: number;
  original_price_snapshot: number;
  price_snapshot: number;
  price_overridden: number;
  price_drift_minor: number;
  line_total: number;
  removed_at: string | null;
}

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
  price_drift_minor: number;
  line_total: number;
  removed_at: string | null;
}

export interface SalePaymentRow {
  id: string;
  sale_id: string;
  amount: number;
  kind: string;
  business_date: string;
}

const SALE_COLUMNS = `id, receipt_no, day_seq, opened_date, business_date, status, customer_id,
  owner_device_code, opened_at, finalized_at, total, paid_cash, on_credit, over_limit, rev, note,
  taken_over_by, taken_over_at, created_by`;

/** الفواتير المفتوحة للمستخدم الحالي — تبويبات شاشة البيع (بند 7). */
/**
 * إجمالي الفاتورة **المفتوحة** من أسطرها غير المشالة.
 *
 * `sales.total` بيتكتب على السيرفر وقت الإتمام بس، فقبل كده بيفضل صفر: التبويب
 * والقايمة كانوا بيعرضوا صفر بينما شاشة البيع بتحسب من الأسطر (مراجعة ميوز،
 * ع-5). الحساب هنا في الاستعلام نفسه عشان كل قارئ ياخد نفس الرقم.
 */
const SALE_COLUMNS_OPEN = SALE_COLUMNS.replace(
  'total,',
  `coalesce((SELECT sum(l.line_total) FROM sale_lines l
             WHERE l.sale_id = sales.id AND l.removed_at IS NULL), sales.total) AS total,`,
);

export async function listOpenSales(shopId: string, userId: string): Promise<SaleRow[]> {
  return getDb().getAll<SaleRow>(
    `SELECT ${SALE_COLUMNS_OPEN} FROM sales
     WHERE shop_id = ? AND status = 'open' AND (created_by = ? OR taken_over_by = ?)
     ORDER BY opened_at`,
    [shopId, userId, userId],
  );
}

/** الفواتير المفتوحة على حساب تاني على نفس الجهاز — بتظهر «مفتوحة على حساب تاني». */
export async function countForeignOpenSales(shopId: string, userId: string): Promise<number> {
  const rows = await getDb().getAll<{ count: number }>(
    `SELECT count(*) AS count FROM sales
     WHERE shop_id = ? AND status = 'open' AND created_by IS NOT ?
       AND (taken_over_by IS NULL OR taken_over_by IS NOT ?)`,
    [shopId, userId, userId],
  );
  return rows[0]?.count ?? 0;
}

export async function getSale(saleId: string): Promise<SaleRow | null> {
  return getDb().getOptional<SaleRow>(`SELECT ${SALE_COLUMNS} FROM sales WHERE id = ?`, [saleId]);
}

export async function listLines(saleId: string): Promise<SaleLineRow[]> {
  return getDb().getAll<SaleLineRow>(
    `SELECT id, sale_id, product_id, name_snapshot, unit, qty, original_price_snapshot,
            price_snapshot, price_overridden, price_drift_minor, line_total, removed_at
     FROM sale_lines WHERE sale_id = ? ORDER BY created_at, id`,
    [saleId],
  );
}

/**
 * آخر أسماء الأسطر الحرّة في المحل (0094): اقتراحات ورقة «صنف حرّ».
 * السطر الحرّ = `product_id` فاضي، فالاسم المخزَّن هو المفتاح.
 */
export async function listFreeItemNames(shopId: string, limit = 10): Promise<string[]> {
  const rows = await getDb().getAll<{ name_snapshot: string }>(
    `SELECT name_snapshot, MAX(created_at) AS last_at
     FROM sale_lines
     WHERE shop_id = ? AND product_id IS NULL
     GROUP BY name_snapshot
     ORDER BY last_at DESC
     LIMIT ?`,
    [shopId, limit],
  );
  return rows.map((row) => row.name_snapshot);
}

export async function listPayments(saleId: string): Promise<SalePaymentRow[]> {
  return getDb().getAll<SalePaymentRow>(
    'SELECT id, sale_id, amount, kind, business_date FROM sale_payments WHERE sale_id = ?',
    [saleId],
  );
}

export interface InvoiceFilters {
  status?: 'all' | 'open' | 'final' | 'void';
  search?: string;
  limit?: number;
}

/** سجل الفواتير (بند 9): بحث برقم الفاتورة أو اسم العميل، وفلتر حالة. */
export async function listInvoices(
  shopId: string,
  filters: InvoiceFilters = {},
): Promise<SaleRow[]> {
  const clauses = ['s.shop_id = ?'];
  const params: (string | number)[] = [shopId];
  const status = filters.status ?? 'all';
  if (status !== 'all') {
    clauses.push('s.status = ?');
    params.push(status);
  }
  const search = filters.search?.trim();
  if (search) {
    clauses.push('(s.receipt_no LIKE ? OR c.name LIKE ?)');
    params.push(`%${search}%`, `%${search}%`);
  }
  params.push(filters.limit ?? 100);
  return getDb().getAll<SaleRow>(
    `SELECT ${SALE_COLUMNS.split(',')
      .map((name) => `s.${name.trim()}`)
      .join(', ')}
     FROM sales s LEFT JOIN customers c ON c.id = s.customer_id
     WHERE ${clauses.join(' AND ')}
     ORDER BY s.opened_at DESC LIMIT ?`,
    params,
  );
}

/** أكبر `day_seq` للجهاز في اليوم — استعادة العداد بعد مسح التخزين (بند 7). */
export async function maxDaySeq(
  deviceCode: string,
  openedDate: string,
  shopId?: string,
): Promise<number> {
  // كود الجهاز مش فريد على مستوى الأجهزة كلها: نفس الجهاز ممكن يكون في أكتر
  // من محل (عضو في اتنين)، فبلا `shop_id` كان ممكن نقرا أكبر تسلسل من محل تاني
  // ونقفز أرقام (مراجعة ميوز، ع-20).
  const rows = shopId
    ? await getDb().getAll<{ max_seq: number | null }>(
        `SELECT max(day_seq) AS max_seq FROM sales
         WHERE shop_id = ? AND owner_device_code = ? AND opened_date = ?`,
        [shopId, deviceCode, openedDate],
      )
    : await getDb().getAll<{ max_seq: number | null }>(
        `SELECT max(day_seq) AS max_seq FROM sales
         WHERE owner_device_code = ? AND opened_date = ?`,
        [deviceCode, openedDate],
      );
  return rows[0]?.max_seq ?? 0;
}

/** الفواتير اللي عليها عملية في المراجعة — الحقول بتتقفل (بند 5). */
export async function listSalesUnderReview(shopId: string): Promise<string[]> {
  const rows = await getDb().getAll<{ sale_id: string }>(
    `SELECT DISTINCT sale_id FROM review_queue
     WHERE shop_id = ? AND status = 'pending' AND sale_id IS NOT NULL`,
    [shopId],
  );
  const ids = new Set(rows.map((row) => row.sale_id));
  // الطابور المحلي كمان: الفاتورة اللي عليها عملية في `review` أو `blocked` بتتقفل
  // من غير ما تستنى صف المراجعة يوصل من السيرفر — وإلا كانت قابلة للتعديل وهي
  // مستنية قرار (عالي-6).
  const pending = await getDb().getAll<{ targets: string }>(
    `SELECT targets FROM pending_ops WHERE status IN ('review', 'blocked')`,
    [],
  );
  for (const row of pending) {
    try {
      for (const target of JSON.parse(row.targets) as { table?: string; id?: string }[]) {
        if (target.table === 'sales' && target.id) ids.add(target.id);
      }
    } catch {
      // صف حمولته مش JSON سليم ما يوقفش القفل: اللي في review_queue كفاية.
    }
  }
  return [...ids];
}

/** فواتير اليوم للفاتورة اللي بيقراها ملخص الكاشير (بند 11). */
export async function listSalesForDay(shopId: string, date: string): Promise<SaleRow[]> {
  return getDb().getAll<SaleRow>(
    `SELECT ${SALE_COLUMNS} FROM sales
     WHERE shop_id = ? AND (business_date = ? OR status IN ('open','void'))
     ORDER BY opened_at`,
    [shopId, date],
  );
}

export async function listPaymentsForDay(shopId: string, date: string): Promise<SalePaymentRow[]> {
  return getDb().getAll<SalePaymentRow>(
    'SELECT id, sale_id, amount, kind, business_date FROM sale_payments WHERE shop_id = ? AND business_date = ?',
    [shopId, date],
  );
}
export * from './sales-audit';

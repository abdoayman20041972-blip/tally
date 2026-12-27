/**
 * مخطط قاعدة الجهاز (خطة 5.3). الأسماء والأعمدة مطابقة لـ Postgres في supabase/migrations.
 * كل جدول متزامن له id نصي؛ الجداول المحلية بس معلمة localOnly.
 */
import { column, Schema, Table } from '@powersync/web';
import { reviewDecisions, saleLines, salePayments, sales } from './schema-phase3';
import {
  expenseCategories,
  expenses,
  purchases,
  supplierLedger,
  supplierPayments,
  suppliers,
  wasteLogs,
} from './schema-phase5';

const shops = new Table({
  name: column.text,
  created_at: column.text,
});
const shopMembers = new Table({
  user_id: column.text,
  shop_id: column.text,
  display_name: column.text,
  role: column.text,
  active: column.integer,
  pin_reset_at: column.text,
  removed_at: column.text,
  /** 1 = الكاشير ده يشوف سجلات باقي الكاشيرين (0028). المالك دايمًا شايف الكل. */
  can_view_all_logs: column.integer,
});

const products = new Table({
  shop_id: column.text,
  name: column.text,
  unit: column.text,
  price: column.integer,
  sort: column.integer,
  active: column.integer,
  created_at: column.text,
  created_by: column.text,
});

/** العملاء (خطة 5.2) — `credit_limit`: null = بلا حد، 0 = تنبيه من أول جنيه. */
const customers = new Table({
  shop_id: column.text,
  name: column.text,
  phone: column.text,
  note: column.text,
  credit_limit: column.integer,
  active: column.integer,
  created_at: column.text,
  created_by: column.text,
});

/** دفتر العميل (خطة 5.2) — الرصيد = مجموع `amount`. */
const customerLedger = new Table({
  shop_id: column.text,
  customer_id: column.text,
  amount: column.integer,
  reason: column.text,
  ref_id: column.text,
  reversed_ref_id: column.text,
  business_date: column.text,
  at: column.text,
  note: column.text,
  created_at: column.text,
  created_by: column.text,
});

/**
 * سجل المراجعات (خطة 5.2) — السيرفر بس بيكتبه، والمالك وصاحب الكيان بس بيشوفوه
 * (0030 + 0064). `op_id` بيربط المراجعة بالعملية (0031).
 */
const entityRevisions = new Table({
  shop_id: column.text,
  entity_type: column.text,
  entity_id: column.text,
  rev: column.integer,
  before_json: column.text,
  after_json: column.text,
  action: column.text,
  by: column.text,
  at: column.text,
  reason: column.text,
  /** العملية اللي كتبت المراجعة (0031) — للسجل، وnull لأي صف قديم. */
  op_id: column.text,
  /** (ل-12) عمودا الخصوصية اللي 0078 ضافهم: صف الفاتورة وصاحبها. */
  sale_id: column.text,
  sale_owner_id: column.text,
  created_at: column.text,
});

const pocNotes = new Table({
  shop_id: column.text,
  body: column.text,
  created_by: column.text,
  created_at: column.text,
  /** 1 = اتكتبت والحساب مش نشط. السيرفر بيحسبها (0026) والكلاينت بيقراها بس. */
  written_while_inactive: column.integer,
});

/** أجهزة المحل (خطة 5.2) — كود الجهاز واسمه. */
const devices = new Table({
  shop_id: column.text,
  code: column.text,
  name: column.text,
  created_at: column.text,
  created_by: column.text,
});

/** إعدادات المحل (خطة 5.2) — الأساسي بس بينزل للجهاز. */
const settings = new Table({
  shop_id: column.text,
  key: column.text,
  value: column.text,
  created_at: column.text,
  created_by: column.text,
});

/** الـ19 صلاحية (خطة 7.7) — كل صف مفتاح واحد للمحل. */
const cashierPermissions = new Table({
  shop_id: column.text,
  action: column.text,
  allowed: column.integer,
  updated_at: column.text,
  updated_by: column.text,
  created_at: column.text,
});

/** سجل العمليات (خطة 5.2) — insert فقط. الكاشير بيشوف scope='shared'. */
const opLog = new Table({
  shop_id: column.text,
  at: column.text,
  by: column.text,
  kind: column.text,
  ref_type: column.text,
  ref_id: column.text,
  summary: column.text,
  scope: column.text,
  flags: column.text,
  created_at: column.text,
});

/** طابور المراجعة (خطة 7.4) — المالك بيشوف الكل، والكاشير عملياته. */
const reviewQueue = new Table({
  shop_id: column.text,
  op_id: column.text,
  /** الفاتورة اللي العملية عليها (0046) — استعلام القفل بيفلتر بيها. */
  sale_id: column.text,
  kind: column.text,
  payload: column.text,
  before_snapshot: column.text,
  base_rev: column.integer,
  by: column.text,
  performed_at: column.text,
  received_at: column.text,
  reason: column.text,
  status: column.text,
  // المرحلة 4 (0078): حالة البطاقة (`open`/`stale`/`superseded`/`decided`) ووقت
  // الحسم. الاتنين بيتقروا في شاشة المراجعة، وغيابهم هنا كان بيكسرها.
  state: column.text,
  decided_at: column.text,
  decided_by: column.text,
  decision_note: column.text,
  supersedes_op_id: column.text,
  rev_after: column.integer,
  created_at: column.text,
});

const pendingOps = new Table(
  {
    op_id: column.text,
    kind: column.text,
    performed_at: column.text,
    payload: column.text,
    before_json: column.text,
    targets: column.text,
    status: column.text,
    attempts: column.integer,
    last_error: column.text,
    /** العملية اللي بتحجز دي (بند 5): بصمة العملية السابقة اللي على نفس الفاتورة. */
    blocked_by: column.text,
    blocked_at: column.text,
    user_id: column.text,
    created_at: column.text,
  },
  { localOnly: true },
);

/** عداد الفواتير محلي على الجهاز، بيفضل بعد disconnectAndClear({ clearLocal: false }). */
const localReceiptCounter = new Table(
  {
    device_code: column.text,
    /** تاريخ الفتح — العداد مفتاحه (كود الجهاز + تاريخ الفتح) مش الجهاز لوحده. */
    opened_date: column.text,
    last_seq: column.integer,
  },
  { localOnly: true },
);

/**
 * الجرد (المرحلة 6، بند 2) — المالك بس (0070). `counted_at` هو وقت العد،
 * و`status` بيقول مقبول/مرفوض/في المراجعة، والاختيار بيمشي على المعتمد بس.
 */
const stockCounts = new Table({
  shop_id: column.text,
  target_month: column.text,
  counted_at: column.text,
  live_heads: column.integer,
  live_grams: column.integer,
  live_value: column.integer,
  total_value: column.integer,
  status: column.text,
  count_digest: column.text,
  lines_count: column.integer,
  partial: column.integer,
  active_products: column.integer,
  supersedes_id: column.text,
  at: column.text,
  by: column.text,
  note: column.text,
  created_at: column.text,
  created_by: column.text,
});

/** سطور الجرد — القيمة يدوية لكل سطر (الجرد بيقيس قيمة مش تكلفة). */
const stockCountLines = new Table({
  shop_id: column.text,
  stock_count_id: column.text,
  product_id: column.text,
  qty: column.integer,
  unit_value: column.integer,
  line_value: column.integer,
  created_at: column.text,
  created_by: column.text,
});

/** إقرار «ختامي الشهر اللي قبله = صفر» — صف لكل إقرار، والتصحيح بصف جديد. */
const openingZeroAcks = new Table({
  shop_id: column.text,
  month: column.text,
  supersedes_id: column.text,
  superseded_by: column.text,
  decided_at: column.text,
  decided_by: column.text,
});

export const AppSchema = new Schema({
  shops,
  shop_members: shopMembers,
  products,
  customers,
  customer_ledger: customerLedger,
  sales,
  sale_lines: saleLines,
  sale_payments: salePayments,
  review_decisions: reviewDecisions,
  entity_revisions: entityRevisions,
  devices,
  settings,
  cashier_permissions: cashierPermissions,
  op_log: opLog,
  review_queue: reviewQueue,
  suppliers,
  purchases,
  supplier_payments: supplierPayments,
  supplier_ledger: supplierLedger,
  expenses,
  expense_categories: expenseCategories,
  waste_logs: wasteLogs,
  poc_notes: pocNotes,
  local_receipt_counter: localReceiptCounter,
  pending_ops: pendingOps,
  stock_counts: stockCounts,
  stock_count_lines: stockCountLines,
  opening_zero_acks: openingZeroAcks,
});

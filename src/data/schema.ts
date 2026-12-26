/**
 * مخطط قاعدة الجهاز (خطة 5.3). الأسماء والأعمدة مطابقة لـ Postgres في supabase/migrations.
 * كل جدول متزامن له id نصي؛ الجداول المحلية بس معلمة localOnly.
 */
import { column, Schema, Table } from '@powersync/web';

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

/**
 * العملاء (خطة 5.2) — قراءة للعضوية النشطة (0030). `credit_limit` بالقروش،
 * و`null` معناها «بلا حد» و`0` معناها «تنبيه من أول جنيه».
 */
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

/**
 * دفتر العميل (خطة 5.2) — رصيد العميل = مجموع `amount`. قراءة للعضوية النشطة (0030)،
 * والكتابة من `record_opening_balance` وغيره في 0031.
 */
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
 * سجل المراجعات (خطة 5.2) — السيرفر بس بيكتبه، والمالك بس بينزّله (0030 + قرار
 * الخطة 5). جهاز الكاشير ما بيشوفش منه صف واحد، لا في الجدول ولا في ps_untyped.
 *
 * `op_id` (nullable) بيربط المراجعة بالعملية اللي عملتها (0031). اتضاف هنا بعد
 * ما 0031 دخل، لأن `tests/unit/schema-parity.test.ts` بيرفض أي عمود محلي مش
 * موجود على السيرفر — وشاشة السجل بتقرا العمود ده.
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
  created_at: column.text,
});

/** جدول تجربة المرحلة 0 بس (PoC) — بيتشال في المرحلة 1. */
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
  decided_by: column.text,
  decision_note: column.text,
  created_at: column.text,
});

/**
 * الفواتير (المرحلة 3، بند 3) — قراءة للعضوية النشطة (0053)، والكتابة من
 * `apply_operation` بس. `rev` هو عدّاد السيرفر، والجهاز بيبعته `base_rev`
 * وبيزوّده محليًا بنفس القاعدة (كل عملية ناجحة +1).
 */
const sales = new Table({
  shop_id: column.text,
  receipt_no: column.text,
  day_seq: column.integer,
  opened_date: column.text,
  business_date: column.text,
  status: column.text,
  customer_id: column.text,
  owner_device_code: column.text,
  opened_at: column.text,
  finalized_at: column.text,
  voided_at: column.text,
  voided_by: column.text,
  void_reason: column.text,
  total: column.integer,
  paid_cash: column.integer,
  on_credit: column.integer,
  over_limit: column.integer,
  rev: column.integer,
  note: column.text,
  /** الاستلام (0045): الجهاز الجديد ومين استلم وامتى. */
  taken_over_by: column.text,
  taken_over_at: column.text,
  created_at: column.text,
  created_by: column.text,
});

/** أسطر الفاتورة (0053) — اللقطات من السيرفر، والسعر المتفق عليه وقت الإضافة. */
const saleLines = new Table({
  shop_id: column.text,
  sale_id: column.text,
  product_id: column.text,
  name_snapshot: column.text,
  unit: column.text,
  qty: column.integer,
  original_price_snapshot: column.integer,
  price_snapshot: column.integer,
  price_overridden: column.integer,
  price_drift_minor: column.integer,
  price_drift_approved_by: column.text,
  price_drift_approved_at: column.text,
  line_total: column.integer,
  removed_at: column.text,
  removed_by: column.text,
  created_at: column.text,
  created_by: column.text,
});

/** دفعات الفواتير (0053): صف نقدي لكل فاتورة مدفوعة. */
const salePayments = new Table({
  shop_id: column.text,
  sale_id: column.text,
  amount: column.integer,
  kind: column.text,
  business_date: column.text,
  at: column.text,
  by: column.text,
  created_at: column.text,
  created_by: column.text,
});

/**
 * قرارات المراجعة (0046): قناة فك الحجز. صف واحد لكل قرار، و`rev_after` هو
 * الـrev اللي العمليات اللي بعدها بتتبعت بيه.
 */
const reviewDecisions = new Table({
  shop_id: column.text,
  op_id: column.text,
  decision: column.text,
  rev_after: column.integer,
  decided_at: column.text,
  decided_by: column.text,
});

/**
 * طابور العمليات (المرحلة 2، بند 2) — **محلي بس**.
 * العملية الواحدة صف واحد هنا، وبتتبعت `apply_operation` مرة واحدة، والصفوف
 * المتزامنة اللي اتكتبت معاها هي القيمة المتفائلة بس (الـconnector بيسيبها).
 * `before_json` لقطة الصفوف قبل الكتابة، و`targets` الجداول/الصفوف اللي اتلمست.
 */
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
    /** صاحب العملية: الطابور معزول بالمستخدم، فتبديل الحساب ما بيضيّعش شغل حد. */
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
  poc_notes: pocNotes,
  local_receipt_counter: localReceiptCounter,
  pending_ops: pendingOps,
});

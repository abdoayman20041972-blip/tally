/**
 * بطاقة المراجعة (المرحلة 2، بند 9): شكل العملية اللي مستنية قرار المالك.
 *
 * الملف نقي — مفيش قاعدة ولا React ولا نصوص — عشان المقارنة قبل/بعد تتختبر
 * لوحدها. الشاشة بتحوّل `FieldValue` لمكوّن (`MoneyText`/نص)، فمفيش رقم
 * بيتنسّق هنا بـ`toFixed`.
 */

/** العملية زي ما الشاشة محتاجاها، مجموعة من صف `review_queue`. */
export interface ReviewItem {
  opId: string;
  kind: string;
  reason: string;
  /** اسم صاحب المحاولة من `shop_members.display_name`. */
  byName: string | null;
  performedAt: string;
  /** حالة البطاقة (بند 7): open / stale / superseded / decided. */
  state?: string;
  /** وقت القرار لو البطاقة محسومة. */
  decidedAt?: string | null;
  /** ملاحظة القرار لو العملية اتحسمت (الشاشة بتعرض المعلّق بس). */
  note: string | null;
  payload: Record<string, unknown>;
  /** القيمة الحقيقية وقت المحاولة (`current` من السيرفر)، أو null. */
  before: Record<string, unknown> | null;
}

/**
 * قيمة خانة في المقارنة: `money` بتترسم بـ`MoneyText` (قروش)،
 * و`no-limit` معناها «بلا حد» صراحةً (مش صفر)، و`empty` معناها مفيش قيمة.
 */
export type FieldValue =
  | { kind: 'money'; piastres: number }
  | { kind: 'text'; text: string }
  | { kind: 'no-limit' }
  | { kind: 'empty' };

export interface ComparisonRow {
  /** نص جاهز (اسم صنف/عميل). */
  label?: string;
  /** أو مفتاح ترجمة بيتحوّل في الشاشة — مش المفتاح الخام. */
  labelKey?: string;
  before: FieldValue;
  after: FieldValue;
}

/** مفاتيح الحمولة اللي مش بيانات الصنف نفسه. */
const META_KEYS = new Set(['op_id', 'kind', 'performed_at', 'base_price', 'base_credit_limit']);

/** حقول بالقروش: بتتعرض كفلوس مش كنص رقمي (مراجعة ميوز 1، متوسط). */
const MONEY_KEYS = new Set(['price', 'credit_limit', 'amount']);

/** أسماء الحقول في i18n — أي مفتاح تاني بيتعرض باسمه زي ما هو. */
const FIELD_KEYS: Record<string, string> = {
  name: 'reviewFieldName',
  unit: 'reviewFieldUnit',
  price: 'reviewFieldPrice',
  active: 'reviewFieldActive',
  sort: 'reviewFieldSort',
  credit_limit: 'reviewFieldCreditLimit',
  note: 'reviewFieldNote',
  amount: 'reviewFieldAmount',
  phone: 'reviewFieldPhone',
};

const KIND_KEYS: Record<string, string> = {
  set_prices: 'reviewKindSetPrices',
  set_credit_limit: 'reviewKindSetCreditLimit',
  create_product: 'reviewKindCreateProduct',
  update_product: 'reviewKindUpdateProduct',
  set_product_active: 'reviewKindSetProductActive',
  reorder_products: 'reviewKindReorderProducts',
  create_customer: 'reviewKindCreateCustomer',
  update_customer: 'reviewKindUpdateCustomer',
  set_customer_active: 'reviewKindSetCustomerActive',
  record_opening_balance: 'reviewKindRecordOpeningBalance',
  cancel_opening_balance: 'reviewKindCancelOpeningBalance',
  update_setting: 'reviewKindUpdateSetting',
  set_cashier_permission: 'reviewKindSetCashierPermission',
  // المرحلة 4 (0067).
  edit_sale: 'reviewKindEditSale',
  void_sale: 'reviewKindVoidSale',
  void_collection: 'reviewKindVoidCollection',
  change_customer: 'reviewKindChangeCustomer',
  forgive_customer_debt: 'reviewKindForgiveDebt',
};

export function kindKey(kind: string): string {
  return KIND_KEYS[kind] ?? 'reviewKindOther';
}

/** مفتاح نص السبب لحالات المراجعة نفسها؛ أكواد الرفض بترجع من `rejectionKey`. */
export const REVIEW_REASON_KEYS: Record<string, string> = {
  member_inactive: 'reviewReasonMemberInactive',
  permission_pending: 'reviewReasonPermissionPending',
  server_error: 'reviewReasonServerError',
  note_required: 'reviewReasonNoteRequired',
  already_decided: 'reviewReasonAlreadyDecided',
  not_found: 'reviewReasonNotFound',
  bad_decision: 'reviewReasonBadDecision',
  queue_full: 'reviewReasonQueueFull',
  owner_only: 'reviewReasonOwnerOnly',
  // المرحلة 4 (0067 و0069).
  stale_base: 'reviewReasonStaleBase',
  sale_rev_conflict: 'reviewReasonSaleRevConflict',
  owner_changed: 'reviewReasonOwnerChanged',
  late_arrival: 'reviewReasonLateArrival',
  superseded: 'reviewReasonSuperseded',
};

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function asNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? Math.trunc(value) : null;
}

function asText(value: unknown): string | null {
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  return null;
}

/** حد الدين: `null` صريح = «بلا حد»، ومفيش قيمة = خانة فاضية (بند 1). */
function limitValue(value: unknown): FieldValue {
  if (value === null) return { kind: 'no-limit' };
  const amount = asNumber(value);
  if (amount !== null) return { kind: 'money', piastres: amount };
  return { kind: 'empty' };
}

function genericValue(value: unknown): FieldValue {
  if (value === null || value === undefined) return { kind: 'empty' };
  const text = asText(value);
  if (text !== null) return { kind: 'text', text };
  return { kind: 'text', text: JSON.stringify(value) };
}

/** دفعة أسعار: صف لكل صنف، والاسم من القيمة الحقيقية اللي رجعت من السيرفر. */
function comparePrices(item: ReviewItem): ComparisonRow[] {
  const payloadItems = Array.isArray(item.payload.items) ? item.payload.items : [];
  const beforeItems = Array.isArray(item.before?.items) ? item.before.items : [];

  const currentById = new Map<string, Record<string, unknown>>();
  for (const raw of beforeItems) {
    const row = asRecord(raw);
    const id = asText(row.product_id);
    if (id) currentById.set(id, row);
  }

  const rows: ComparisonRow[] = [];
  for (const raw of payloadItems) {
    const row = asRecord(raw);
    const id = asText(row.product_id) ?? '';
    const current = currentById.get(id) ?? null;
    const name = (current ? asText(current.name) : null) ?? id;
    const after = asNumber(row.price);
    const before = asNumber(current?.price) ?? asNumber(row.base_price);
    rows.push({
      label: name,
      before: before === null ? { kind: 'empty' } : { kind: 'money', piastres: before },
      after: after === null ? { kind: 'empty' } : { kind: 'money', piastres: after },
    });
  }
  return rows;
}

function compareCreditLimit(item: ReviewItem): ComparisonRow[] {
  const name = (item.before ? asText(item.before.name) : null) ?? '';
  return [
    {
      label: name || 'credit_limit',
      before: limitValue(item.before ? (item.before.credit_limit ?? null) : null),
      after: limitValue('credit_limit' in item.payload ? item.payload.credit_limit : null),
    },
  ];
}

/** أي نوع تاني: مفاتيح الحمولة زي ما هي، والقيمة الحقيقية من اللقطة. */
function compareGeneric(item: ReviewItem): ComparisonRow[] {
  const rows: ComparisonRow[] = [];
  for (const [key, value] of Object.entries(item.payload)) {
    if (META_KEYS.has(key)) continue;
    if (rows.length >= 6) break;
    const money = MONEY_KEYS.has(key);
    const labelKey = FIELD_KEYS[key];
    rows.push({
      ...(labelKey ? { labelKey } : { label: key }),
      // «بلا حد» معناها null صريح في اللقطة. مفتاح غايب (أو لقطة مش موجودة) =
      // مفيش قيمة، مش «بلا حد» — وإلا سعر/مبلغ بيظهر «بلا حد» كقيمة «قبل»
      // (مراجعة جيمناي هليوم، متوسط-11).
      before: money
        ? item.before && key in item.before
          ? limitValue(item.before[key])
          : { kind: 'empty' }
        : genericValue(item.before ? item.before[key] : undefined),
      after: money
        ? key in item.payload
          ? limitValue(value)
          : { kind: 'empty' }
        : genericValue(value),
    });
  }
  return rows;
}

/** صف الفاتورة من `current` بتاع المرحلة 4 (`{tables: {sales: [...]}}`). */
function saleRowOf(before: Record<string, unknown> | null): Record<string, unknown> | null {
  const tables = before?.tables as Record<string, unknown> | undefined;
  const sales = tables?.sales;
  if (!Array.isArray(sales) || sales.length === 0) return null;
  const row = sales[0];
  return row && typeof row === 'object' ? (row as Record<string, unknown>) : null;
}

function moneyCell(value: unknown): FieldValue {
  if (value === null || value === undefined || value === '') return { kind: 'empty' };
  const piastres = Number(value);
  return Number.isFinite(piastres) ? { kind: 'money', piastres } : { kind: 'empty' };
}

/**
 * مقارنة عمليات المرحلة 4 (بند 7): قبل/بعد بالفلوس والسطور، مش حمولة خام.
 * كانت البطاقة بتعرض `payload` كما هو، والمالك كان بيوافق على JSON (عالي-16).
 */
function comparePhase4(item: ReviewItem): ComparisonRow[] {
  const sale = saleRowOf(item.before);
  const payload = item.payload;
  const rows: ComparisonRow[] = [];
  if (item.kind === 'edit_sale') {
    rows.push(
      {
        labelKey: 'reviewSaleTotal',
        before: moneyCell(sale?.total),
        after: moneyCell(payload.total),
      },
      {
        labelKey: 'reviewSalePaid',
        before: moneyCell(sale?.paid_cash),
        after: moneyCell(payload.paid_cash),
      },
      {
        labelKey: 'reviewSaleCredit',
        before: moneyCell(sale?.on_credit),
        after: moneyCell(payload.on_credit),
      },
    );
    const lines = Array.isArray(payload.lines) ? payload.lines : [];
    const openBefore = Array.isArray((item.before?.tables as Record<string, unknown>)?.sale_lines)
      ? ((item.before?.tables as Record<string, unknown>).sale_lines as unknown[]).filter(
          (line) => (line as { removed_at?: string | null }).removed_at == null,
        ).length
      : null;
    const openAfter = lines.filter((line) => !(line as { removed?: boolean }).removed).length;
    rows.push({
      labelKey: 'reviewSaleLines',
      before: openBefore === null ? { kind: 'empty' } : { kind: 'text', text: String(openBefore) },
      after: { kind: 'text', text: String(openAfter) },
    });
  } else if (item.kind === 'void_sale') {
    rows.push({
      labelKey: 'reviewSaleStatus',
      before: { kind: 'text', text: 'final' },
      after: { kind: 'text', text: 'void' },
    });
  } else if (item.kind === 'change_customer') {
    rows.push({
      labelKey: 'reviewCustomer',
      before: { kind: 'text', text: String(sale?.customer_id ?? '—') },
      after: { kind: 'text', text: String(payload.customer_id ?? '—') },
    });
  } else {
    rows.push({
      labelKey: 'reviewAmount',
      before: { kind: 'empty' },
      after: moneyCell(payload.amount),
    });
  }
  return rows;
}

/** مقارنة قبل/بعد للبطاقة. */
export function compareReview(item: ReviewItem): ComparisonRow[] {
  if (item.kind === 'set_prices') return comparePrices(item);
  if (item.kind === 'set_credit_limit') return compareCreditLimit(item);
  if (
    item.kind === 'edit_sale' ||
    item.kind === 'void_sale' ||
    item.kind === 'change_customer' ||
    item.kind === 'void_collection' ||
    item.kind === 'forgive_customer_debt'
  ) {
    return comparePhase4(item);
  }
  return compareGeneric(item);
}

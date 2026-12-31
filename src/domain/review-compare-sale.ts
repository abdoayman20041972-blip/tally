/**
 * مقارنة بطاقات المرحلة 4 (بند 7): قبل/بعد بالفلوس والسطور، مش حمولة خام.
 * اتفرزت من `review-ops` عشان الملف يفضل تحت حد الـ300 سطر.
 */
import type { ComparisonRow, FieldValue, ReviewItem } from './review-ops';
import { settlementRows } from './review-compare-settlement';

export /** صف الفاتورة من `current` بتاع المرحلة 4 (`{tables: {sales: [...]}}`). */
function saleRowOf(before: Record<string, unknown> | null): Record<string, unknown> | null {
  const tables = before?.tables as Record<string, unknown> | undefined;
  const sales = tables?.sales;
  if (!Array.isArray(sales) || sales.length === 0) return null;
  const row = sales[0];
  return row && typeof row === 'object' ? (row as Record<string, unknown>) : null;
}

/** اسم العميل من الخريطة اللي الشاشة بتبنيها، والمعرّف بديل لما الاسم مش معروف. */
function nameCell(value: unknown, names?: Record<string, string>): FieldValue {
  const id = typeof value === 'string' ? value : '';
  if (id === '') return { kind: 'empty' };
  return { kind: 'text', text: names?.[id] ?? id };
}

/**
 * صف قيد العميل من `current` بتاع بطاقات التحصيل والمسامحة. المطابقة بالـid
 * لما يكون معروف: أول صف بلا مطابقة كان بياخد قيد تاني (مراجعة ميوز، جولة 6).
 */
function ledgerRowOf(
  before: Record<string, unknown> | null,
  entryId?: unknown,
): Record<string, unknown> | null {
  const tables = before?.tables as Record<string, unknown> | undefined;
  const rows = tables?.customer_ledger;
  if (!Array.isArray(rows) || rows.length === 0) return null;
  const want = typeof entryId === 'string' ? entryId : null;
  const match = want
    ? rows.find((row) => (row as Record<string, unknown> | null)?.id === want)
    : rows[0];
  return match && typeof match === 'object' ? (match as Record<string, unknown>) : null;
}

/** صف العميل من `current` بتاع بطاقة المسامحة. */
function customerRowOf(before: Record<string, unknown> | null): Record<string, unknown> | null {
  const tables = before?.tables as Record<string, unknown> | undefined;
  const rows = tables?.customers;
  if (!Array.isArray(rows) || rows.length === 0) return null;
  const row = rows[0];
  return row && typeof row === 'object' ? (row as Record<string, unknown>) : null;
}

/** مبلغ القيد بالقيمة المطلقة: القيود المدينة بتتخزن بإشارة سالبة. */
function entryAmount(row: Record<string, unknown> | null): number | null {
  const value = row?.amount;
  if (value === null || value === undefined) return null;
  const piastres = Number(value);
  return Number.isFinite(piastres) ? Math.abs(piastres) : null;
}

function moneyCell(value: unknown): FieldValue {
  if (value === null || value === undefined || value === '') return { kind: 'empty' };
  const piastres = Number(value);
  return Number.isFinite(piastres) ? { kind: 'money', piastres } : { kind: 'empty' };
}

/**
 * الرد النقدي وقرار التسوية: الحمولات التلاتة بتحمل `settle` و`refund_amount`،
 * وكان المالك بيعتمد ردًا نقدي مش شايف مقداره في أي بطاقة (مراجعة ميوز، جولة 4
 * عالي-7).
 */
/**
 * مستلم الرد النقدي: العميل القديم لو الفاتورة غيّرت عميل، وإلا عميل الفاتورة.
 * البطاقة كانت بتعرض مبلغ الرد بلا مستلم (مراجعة ميوز، جولة 9 عالي-1).
 */
function pushRecipientRow(
  rows: ComparisonRow[],
  payload: Record<string, unknown>,
  sale: Record<string, unknown> | null,
  names?: Record<string, string>,
): void {
  const settle = typeof payload.settle === 'string' ? payload.settle : null;
  const refund = Number(payload.refund_amount ?? 0);
  if (!(settle === 'refund' && refund > 0)) return;
  const beforeCustomer = typeof sale?.customer_id === 'string' ? sale.customer_id : null;
  const afterCustomer = typeof payload.customer_id === 'string' ? payload.customer_id : null;
  const recipient = beforeCustomer !== afterCustomer ? beforeCustomer : afterCustomer;
  if (!recipient) return;
  rows.push({
    labelKey: 'reviewRecipient',
    before: { kind: 'empty' },
    after: nameCell(recipient, names),
  });
}

/**
 * المسار التقديري للبطاقات القديمة (قبل 0079): من `settle` و`refund_amount` في
 * الحمولة، بلا رقم فائض لأن السيرفر ما كانش بيختمه.
 */
function fallbackSettlement(
  rows: ComparisonRow[],
  payload: Record<string, unknown>,
  sale: Record<string, unknown> | null,
  names?: Record<string, string>,
): ComparisonRow[] {
  const extra: ComparisonRow[] = [];
  pushRefundRows(extra, payload);
  pushRecipientRow(extra, payload, sale, names);
  void rows;
  return extra;
}

function pushRefundRows(rows: ComparisonRow[], payload: Record<string, unknown>): void {
  // `settle` الافتراضي `credit` (settleOf)، فالصف ما بيتعرضش غير لما يكون فيه
  // سياق رصيد دائن فعلًا: عميل على الفاتورة. وقرار credit مع مبلغ رد مش بينفذ
  // الرد سيرفريًا، فبيتعرض كسطر منفصل بيقول كده (مراجعة ميوز، جولة 6 عالي-2).
  const settle = typeof payload.settle === 'string' ? payload.settle : null;
  const refund = Number(payload.refund_amount ?? 0);
  const hasCustomer = typeof payload.customer_id === 'string' && payload.customer_id !== '';
  if (settle === 'refund' && refund > 0) {
    rows.push({
      labelKey: 'reviewRefundCash',
      before: { kind: 'empty' },
      after: moneyCell(refund),
    });
    return;
  }
  // صف «يفضل رصيد دائن» اتشال: `credit` هو الافتراضي في كل الحمولات، فالصف كان
  // بيظهر على أي فاتورة فيها عميل حتى بلا فائض — إدخال مضلل مش معلومة (مراجعة
  // ميوز، جولة 7 عالي-2). اللي بيفضل معلومة هو مبلغ الرد لما يبقى فيه رد ومش
  // هيتنفذ.
  if (settle === 'credit' && hasCustomer && refund > 0) {
    rows.push({
      labelKey: 'reviewRefundSkipped',
      before: { kind: 'empty' },
      after: moneyCell(refund),
    });
  }
}

/**
 * مقارنة عمليات المرحلة 4 (بند 7): قبل/بعد بالفلوس والسطور، مش حمولة خام.
 * كانت البطاقة بتعرض `payload` كما هو، والمالك كان بيوافق على JSON (عالي-16).
 */
export function compareSalePhase4(
  item: ReviewItem,
  names?: Record<string, string>,
): ComparisonRow[] {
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
    // تغيير العميل جوه التعديل كان مش باين خالص على البطاقة (مراجعة ميوز،
    // جولة 4 عالي-7).
    const beforeCustomer = typeof sale?.customer_id === 'string' ? sale.customer_id : null;
    const afterCustomer = typeof payload.customer_id === 'string' ? payload.customer_id : null;
    // من غير صف فاتورة في المرجع مفيش «قبل» نعرضه، فما نختلقش «فاضي ← اسم»
    // (مراجعة ميوز، جولة 8).
    if (sale && beforeCustomer !== afterCustomer) {
      rows.push({
        labelKey: 'reviewCustomer',
        before: nameCell(beforeCustomer, names),
        after: nameCell(afterCustomer, names),
      });
    }
    rows.push(...(settlementRows(item, names) ?? fallbackSettlement(rows, payload, sale, names)));
  } else if (item.kind === 'void_sale') {
    // الإلغاء: الحالة، وكام فلوس هترجع وكام هيتشال من الدفتر.
    rows.push(
      {
        labelKey: 'reviewSaleStatus',
        // «مقفولة» مكتوبة يدويًا كانت بتظهر حتى بلا صف فاتورة في المرجع.
        before: sale ? { kind: 'text', text: 'مقفولة' } : { kind: 'empty' },
        after: { kind: 'text', text: 'ملغية' },
      },
      {
        // الإجمالي بيتشال مش بيبقى صفر: عرضه صفر كان مضلل (مراجعة ميوز، جولة 4
        // عالي-7).
        labelKey: 'reviewSaleTotal',
        before: moneyCell(sale?.total),
        after: { kind: 'empty' },
      },
      {
        labelKey: 'reviewSaleCredit',
        before: moneyCell(sale?.on_credit),
        after: { kind: 'empty' },
      },
      {
        // النقدي اللي بيرجع للعميل مع الإلغاء — اسم مختلف عن رد التسوية: التنين
        // نقديتان منفصلتان سيرفريًا (مراجعة ميوز، جولة 6 عالي-3).
        labelKey: 'reviewVoidCashBack',
        before: { kind: 'empty' },
        after: moneyCell(sale?.paid_cash),
      },
    );
    const settlement = settlementRows(item, names);
    if (settlement) {
      rows.push(...settlement);
    } else {
      // البطاقات المخزنة قبل 0079: مستلم النقدي عميل الفاتورة القديم.
      rows.push({
        labelKey: 'reviewRecipient',
        before: { kind: 'empty' },
        after: nameCell(sale?.customer_id, names),
      });
      pushRefundRows(rows, payload);
    }
  } else if (item.kind === 'change_customer') {
    // أرقام الفلوس بدل معرّفات UUID خام: الدين اللي بيتشال واللي بيتحط.
    rows.push(
      {
        labelKey: 'reviewSaleCredit',
        before: moneyCell(sale?.on_credit),
        after: moneyCell(sale?.on_credit),
      },
      {
        labelKey: 'reviewCustomer',
        before: nameCell(sale?.customer_id, names),
        after: nameCell(payload.customer_id, names),
      },
    );
    rows.push(...(settlementRows(item, names) ?? fallbackSettlement(rows, payload, sale, names)));
  } else if (item.kind === 'void_collection') {
    // قيد التحصيل: العميل والمبلغ من `current`، لأن الحمولة مالهاش فلوس
    // (مراجعة ميوز، جولة 4 عالي-7).
    const entry = ledgerRowOf(item.before, payload.entry_id);
    rows.push(
      {
        labelKey: 'reviewCustomer',
        before: nameCell(entry?.customer_id, names),
        after: nameCell(entry?.customer_id, names),
      },
      {
        labelKey: 'reviewAmount',
        before: moneyCell(entryAmount(entry)),
        after: { kind: 'empty' },
      },
    );
  } else if (item.kind === 'forgive_customer_debt') {
    // المسامحة: الأساس صف العميل مش صف الدفتر (مراجعة ميوز، جولة 7 عالي-1)،
    // والاسم من الصف لو الحمولة مش حاطة اسم.
    const customer = customerRowOf(item.before);
    const customerName =
      typeof customer?.name === 'string' ? customer.name : names?.[String(payload.customer_id)];
    rows.push(
      {
        labelKey: 'reviewCustomer',
        before: nameCell(payload.customer_id, names),
        after: customerName
          ? { kind: 'text', text: customerName }
          : nameCell(payload.customer_id, names),
      },
      {
        labelKey: 'reviewAmount',
        before: { kind: 'empty' },
        after: moneyCell(payload.amount),
      },
    );
  } else {
    rows.push({
      labelKey: 'reviewAmount',
      before: { kind: 'empty' },
      after: moneyCell(payload.amount),
    });
  }
  return rows;
}

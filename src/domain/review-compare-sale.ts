/**
 * مقارنة بطاقات المرحلة 4 (بند 7): قبل/بعد بالفلوس والسطور، مش حمولة خام.
 * اتفرزت من `review-ops` عشان الملف يفضل تحت حد الـ300 سطر.
 */
import type { ComparisonRow, FieldValue, ReviewItem } from './review-ops';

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

function moneyCell(value: unknown): FieldValue {
  if (value === null || value === undefined || value === '') return { kind: 'empty' };
  const piastres = Number(value);
  return Number.isFinite(piastres) ? { kind: 'money', piastres } : { kind: 'empty' };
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
  } else if (item.kind === 'void_sale') {
    // الإلغاء: الحالة، وكام فلوس هترجع وكام هيتشال من الدفتر.
    rows.push(
      {
        labelKey: 'reviewSaleStatus',
        before: { kind: 'text', text: 'final' },
        after: { kind: 'text', text: 'void' },
      },
      {
        labelKey: 'reviewSaleTotal',
        before: moneyCell(sale?.total),
        after: moneyCell(0),
      },
      {
        labelKey: 'reviewSaleCredit',
        before: moneyCell(sale?.on_credit),
        after: moneyCell(0),
      },
    );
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
  } else {
    rows.push({
      labelKey: 'reviewAmount',
      before: { kind: 'empty' },
      after: moneyCell(payload.amount),
    });
  }
  return rows;
}

/**
 * صفوف التسوية على بطاقة المراجعة (المرحلة 4، بند 7): الفائض والرد النقدي
 * والرصيد الدائن المتبقي ومستلمه. الأرقام من معاينة السيرفر المختمة في
 * `before_snapshot` (0079)، مش استنتاج من حمولة العميل.
 */
import type { ComparisonRow, FieldValue, ReviewItem } from './review-ops';

function moneyCell(value: unknown): FieldValue {
  if (value === null || value === undefined || value === '') return { kind: 'empty' };
  const piastres = Number(value);
  return Number.isFinite(piastres) ? { kind: 'money', piastres } : { kind: 'empty' };
}

function nameCell(value: unknown, names?: Record<string, string>): FieldValue {
  const id = typeof value === 'string' ? value : '';
  if (id === '') return { kind: 'empty' };
  return { kind: 'text', text: names?.[id] ?? id };
}

/** معاينة التسوية اللي السيرفر ختمها في `before_snapshot` (0079). */
export function settlementOf(
  before: Record<string, unknown> | null,
): Record<string, unknown> | null {
  const value = before?.settlement;
  return value && typeof value === 'object' ? (value as Record<string, unknown>) : null;
}

/**
 * صفوف التسوية من معاينة السيرفر: الفائض، الرد النقدي، اللي يفضل رصيدًا دائنًا،
 * ومستلمه. دي أرقام السيرفر نفسها اللي هتتنفذ (مراجعة ميوز، جولة 10 عالي-1).
 * البطاقات القديمة اللي اتخزنت قبل 0079 بترجع للمسار التقديري في ملف المقارنة.
 */
export function settlementRows(
  item: ReviewItem,
  names?: Record<string, string>,
): ComparisonRow[] | null {
  const settlement = settlementOf(item.before);
  if (!settlement) return null;
  const surplus = Number(settlement.surplus ?? 0);
  const settle = typeof settlement.settle === 'string' ? settlement.settle : null;
  const refund = Number(settlement.refund ?? 0);
  const requested = Number(settlement.refund_requested ?? 0);
  const creditLeft = Number(settlement.credit_left ?? 0);
  const recipient = typeof settlement.customer_id === 'string' ? settlement.customer_id : null;
  const rows: ComparisonRow[] = [];
  if (surplus > 0) {
    rows.push({ labelKey: 'reviewSurplus', before: { kind: 'empty' }, after: moneyCell(surplus) });
  }
  if (refund > 0) {
    rows.push({
      labelKey: 'reviewRefundCash',
      before: { kind: 'empty' },
      after: moneyCell(refund),
    });
  }
  // الرد المطلوب مش بيترفض غير لما التسوية refund؛ مع credit السيرفر بينفذ صفر
  // رد، فالبطاقة تقول كده بدل ما تدّعي رفض (مراجعة ميوز، جولة 12 عالي-1).
  if (settle === 'refund' && requested > surplus) {
    rows.push({
      labelKey: 'reviewRefundTooBig',
      before: { kind: 'empty' },
      after: moneyCell(requested),
    });
  }
  if (creditLeft > 0) {
    rows.push({
      labelKey: 'reviewSettleCredit',
      before: { kind: 'empty' },
      after: moneyCell(creditLeft),
    });
  }
  if (settle === 'credit' && requested > 0) {
    rows.push({
      labelKey: 'reviewRefundSkipped',
      before: { kind: 'empty' },
      after: moneyCell(requested),
    });
  }
  // المستلم بيتعرض حتى بفائض صفر: بطاقة الإلغاء بتقول النقدي بيرجع لمين.
  if (recipient) {
    rows.push({
      labelKey: 'reviewRecipient',
      before: { kind: 'empty' },
      after: nameCell(recipient, names),
    });
  }
  return rows;
}

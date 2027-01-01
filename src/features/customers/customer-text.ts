/** تحويل حالات العميل من الدومين لنص عربي (كل النصوص من i18n/ar.ts). */
import { t } from '../../i18n/ar';
import { formatMoney } from '../../domain/money';
import type { BalanceSide, CreditLimitState, CustomerTag } from '../../domain/customers';

/** (م-19) نوع القيد بعربي بدل الكود الخام (`sale_credit` …). */
const LEDGER_REASON_KEYS: Record<string, string> = {
  sale_credit: 'ledgerReasonSaleCredit',
  collection: 'ledgerReasonCollection',
  collection_void: 'ledgerReasonCollectionVoid',
  void: 'ledgerReasonVoid',
  adjust: 'ledgerReasonAdjust',
  opening_balance: 'ledgerReasonOpeningBalance',
};

export function ledgerReasonText(reason: string): string {
  const key = LEDGER_REASON_KEYS[reason];
  return key ? t(key as Parameters<typeof t>[0]) : reason;
}

export function balanceSideText(side: BalanceSide): string {
  if (side === 'owes') return t('customerOwes');
  if (side === 'credit') return t('customerCredit');
  return t('customerSettled');
}

/** وسم الصف الواحد (تبسيط 1 يناير 2027). */
export function customerTagText(tag: CustomerTag): string {
  if (tag === 'locked') return t('opPendingApproval');
  if (tag === 'over') return t('customerOverLimit');
  if (tag === 'stopped') return t('customerStopped');
  return t('customerOwedNoLimit');
}

/**
 * عدد العملاء جنب العنوان. العربي بيفرّق بين واحد واتنين وتلاتة لعشرة وأكتر
 * من كده، فالنص بيتغير مع العدد بدل «3 عميل».
 */
export function customersCountText(count: number): string {
  if (count === 1) return t('customersCountOne');
  if (count === 2) return t('customersCountTwo');
  if (count >= 3 && count <= 10) return t('customersCountFew', { count });
  return t('customersCountMany', { count });
}

/** التلات حالات: بلا حد / تنبيه من أول جنيه / حد بمبلغ. */
export function creditLimitText(state: CreditLimitState): string {
  if (state.kind === 'none') return t('customerCreditNone');
  if (state.kind === 'zero') return t('customerCreditZero');
  return t('customerCreditAmount', { amount: formatMoney(state.piastres) });
}

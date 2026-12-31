/** تحويل حالات العميل من الدومين لنص عربي (كل النصوص من i18n/ar.ts). */
import { t } from '../../i18n/ar';
import { formatMoney } from '../../domain/money';
import type { BalanceSide, CreditLimitState } from '../../domain/customers';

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

/** التلات حالات: بلا حد / تنبيه من أول جنيه / حد بمبلغ. */
export function creditLimitText(state: CreditLimitState): string {
  if (state.kind === 'none') return t('customerCreditNone');
  if (state.kind === 'zero') return t('customerCreditZero');
  return t('customerCreditAmount', { amount: formatMoney(state.piastres) });
}

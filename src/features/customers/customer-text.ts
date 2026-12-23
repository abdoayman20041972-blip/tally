/** تحويل حالات العميل من الدومين لنص عربي (كل النصوص من i18n/ar.ts). */
import { t } from '../../i18n/ar';
import { formatMoney } from '../../domain/money';
import type { BalanceSide, CreditLimitState } from '../../domain/customers';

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

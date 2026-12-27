/** نص حالة رصيد المورد — ثابت مشترك بره ملف المكوّن (قاعدة fast refresh). */
import type { Messages } from '../../i18n/ar';

export function balanceLabelKey(state: 'due' | 'credit' | 'settled'): keyof Messages {
  if (state === 'due') return 'suppliersBalanceDue';
  if (state === 'credit') return 'suppliersBalanceCredit';
  return 'suppliersBalanceSettled';
}

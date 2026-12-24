import { formatMoney } from '../domain/money';
import { t } from '../i18n/ar';

export interface MoneyTextProps {
  /** المبلغ بالقروش (integer) — نفس وحدة التخزين (خطة 4.3). */
  piastres: number;
  /** نص بعد الوحدة، زي «آجل» أو «عليه». */
  suffix?: string;
  /** رقم كبير للعرض المهم (إجمالي الفاتورة). */
  strong?: boolean;
  className?: string;
}

/**
 * مبلغ بالجنيه (خطة 10.3): الرقم جوه `<bdi dir="ltr">` عشان ما يتقلبش في RTL،
 * والوحدة «ج» بعده. الأرقام بفاصلة آلاف ومن غير `toFixed`.
 */
export function MoneyText({ piastres, suffix, strong = false, className = '' }: MoneyTextProps) {
  return (
    <span className={`money ${strong ? 'money--strong' : ''} ${className}`.trim()}>
      <bdi dir="ltr" className="money__value">
        {formatMoney(piastres)}
      </bdi>
      <span className="money__unit">
        {suffix ? `${t('unitCurrency')} ${suffix}` : t('unitCurrency')}
      </span>
    </span>
  );
}

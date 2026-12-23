import { formatWeight } from '../domain/money';
import { t } from '../i18n/ar';

export interface WeightTextProps {
  /** الوزن بالجرام (integer) — نفس وحدة التخزين (خطة 4.3). */
  grams: number;
  strong?: boolean;
  className?: string;
}

/** وزن بالكيلو بتلات كسور (خطة 10.3): `<bdi dir="ltr">` والوحدة «كجم» بعده. */
export function WeightText({ grams, strong = false, className = '' }: WeightTextProps) {
  return (
    <span className={`money ${strong ? 'money--strong' : ''} ${className}`.trim()}>
      <bdi dir="ltr" className="money__value">
        {formatWeight(grams)}
      </bdi>
      <span className="money__unit">{t('unitKg')}</span>
    </span>
  );
}

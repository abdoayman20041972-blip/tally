import { t } from '../i18n/ar';

export interface LoadingProps {
  /** عدد البطاقات الشبح اللي بتوعد بشكل المحتوى (خطة 9.5). */
  rows?: number;
  label?: string;
}

/**
 * حالة التحميل (خطة 9.5): هيكل بيشبه البطاقات، مش شاشة بيضا ولا spinner
 * وحيد في النص. `aria-busy` بيعلن الحالة لقارئ الشاشة.
 */
export function Loading({ rows = 3, label }: LoadingProps) {
  return (
    <div className="skeleton" role="status" aria-busy="true" aria-label={label ?? t('loading')}>
      {Array.from({ length: Math.max(1, rows) }, (_, index) => (
        <div className="skeleton__card" key={index}>
          <span className="skeleton__line skeleton__line--title" />
          <span className="skeleton__line" />
          <span className="skeleton__line skeleton__line--short" />
        </div>
      ))}
    </div>
  );
}

import { Button } from './Button';
import { t } from '../i18n/ar';

export interface ErrorStateProps {
  title: string;
  hint?: string;
  retryLabel?: string;
  onRetry?: () => void;
  copyLabel?: string;
  onCopy?: () => void;
}

/**
 * حالة الخطأ (خطة 9.5): وصف المشكلة بالعامية + طريق عملي (إعادة محاولة أو
 * نسخ التفاصيل). مفيش رسالة تقنية خام على الشاشة من غير مخرج.
 */
export function ErrorState({
  title,
  hint,
  retryLabel,
  onRetry,
  copyLabel,
  onCopy,
}: ErrorStateProps) {
  return (
    <div className="error-state" role="alert">
      <p className="error-state__title">{title}</p>
      {hint ? <p className="error-state__hint">{hint}</p> : null}
      {onRetry || onCopy ? (
        <div className="row">
          {onRetry ? (
            <Button variant="secondary" onClick={onRetry}>
              {retryLabel ?? t('errorRetry')}
            </Button>
          ) : null}
          {onCopy ? (
            <Button variant="ghost" onClick={onCopy}>
              {copyLabel ?? t('errorCopy')}
            </Button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

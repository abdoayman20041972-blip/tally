import { useId, type ReactNode } from 'react';
import { useOverlay } from './use-overlay';
import { t } from '../i18n/ar';

export interface DialogProps {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
  /** أزرار القرار (موافقة/إلغاء) — من `ui/` بس. */
  actions?: ReactNode;
}

/**
 * بديل `confirm`/`alert` الأصليين (خطة 10.3): طبقة واحدة في نص الشاشة،
 * عنوان مربوط بالطبقة، وEscape بيقفل. القرار الخطر بيتاخد من هنا.
 */
export function Dialog({ open, title, onClose, children, actions }: DialogProps) {
  const overlayRef = useOverlay(open, onClose);
  const titleId = useId();
  if (!open) return null;
  return (
    <div className="overlay">
      <button
        type="button"
        className="overlay__scrim"
        aria-label={t('dialogClose')}
        onClick={onClose}
      />
      <section
        className="dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        ref={overlayRef}
        tabIndex={-1}
      >
        <header className="dialog__header">
          <h2 className="dialog__title" id={titleId}>
            {title}
          </h2>
          <button
            type="button"
            className="dialog__close"
            aria-label={t('dialogClose')}
            onClick={onClose}
          >
            ×
          </button>
        </header>
        <div className="dialog__body">{children}</div>
        {actions ? <div className="dialog__actions">{actions}</div> : null}
      </section>
    </div>
  );
}

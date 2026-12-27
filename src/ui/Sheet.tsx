import { useId, type ReactNode } from 'react';
import { useOverlay } from './use-overlay';
import { t } from '../i18n/ar';

export interface SheetProps {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
}

/**
 * ورقة سفلية (خطة 10.3): على الموبايل بتطلع من تحت بمقبض، وعلى اللابتوب
 * بتتحول لكارت في نص الشاشة. الإغلاق بـEscape أو بالمقبض أو بالخلفية.
 */
export function Sheet({ open, title, onClose, children, footer }: SheetProps) {
  const overlayRef = useOverlay(open, onClose);
  const titleId = useId();
  if (!open) return null;
  return (
    <div className="overlay">
      <button
        type="button"
        className="overlay__scrim"
        aria-label={t('sheetClose')}
        onClick={onClose}
      />
      <section
        className="sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        ref={overlayRef}
        tabIndex={-1}
      >
        <span className="sheet__handle" aria-hidden="true" />
        <header className="sheet__header">
          <h2 className="sheet__title" id={titleId}>
            {title}
          </h2>
          <button
            type="button"
            className="sheet__close"
            aria-label={t('sheetClose')}
            onClick={onClose}
          >
            ×
          </button>
        </header>
        <div className="sheet__body">{children}</div>
        {footer ? <div className="sheet__footer">{footer}</div> : null}
      </section>
    </div>
  );
}

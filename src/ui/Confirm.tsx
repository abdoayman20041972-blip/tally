import type { ReactNode } from 'react';
import { Button } from './Button';

export interface ConfirmProps {
  children: ReactNode;
  confirmLabel: string;
  onConfirm: () => void;
  cancelLabel: string;
  onCancel: () => void;
  busy?: boolean;
}

/**
 * تأكيد فعل خطر جوه سطر قايمة: صندوق بياخد عرض السطر كله وتحته.
 *
 * عيب 23 ديسمبر: التأكيد كان `<Banner>` كعنصر تالت في `.list__row` (صف flex
 * بلا wrap)، فالـflex item اتزنق على أقل عرض ممكن، والنص العربي بقى كلمة في
 * السطر، والصف نفسه طلع بره الشاشة على 390px. هنا الصندوق عنصر مستقل
 * (`.inline-panel` بـflex-basis 100%)، ومفيش عنوان مكرر مع نص السؤال.
 */
export function Confirm({
  children,
  confirmLabel,
  onConfirm,
  cancelLabel,
  onCancel,
  busy = false,
}: ConfirmProps) {
  return (
    <div className="inline-panel" role="group">
      <p className="inline-panel__text">{children}</p>
      <div className="inline-panel__actions">
        <Button variant="danger" loading={busy} onClick={onConfirm}>
          {confirmLabel}
        </Button>
        <Button variant="ghost" onClick={onCancel}>
          {cancelLabel}
        </Button>
      </div>
    </div>
  );
}

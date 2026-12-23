import { useEffect } from 'react';

/**
 * سلوك مشترك لـ`Sheet` و`Dialog`: إغلاق بمفتاح Escape ومنع تمرير الخلفية
 * وقت ما الطبقة مفتوحة. مفيش `confirm`/`alert` أصلي في التطبيق (خطة 10.3).
 */
export function useOverlay(open: boolean, onClose: () => void): void {
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = previous;
    };
  }, [open, onClose]);
}

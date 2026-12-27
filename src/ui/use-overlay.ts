import { useEffect, useRef, type RefObject } from 'react';

/**
 * سلوك مشترك لـ`Sheet` و`Dialog`: إغلاق بمفتاح Escape، ومنع تمرير الخلفية،
 * والفوكس (بند منخفض-10 في DEBT.md — كان مؤجل من المرحلة 5).
 *
 * الفوكس تلات حاجات، والثلاثة مطلوبة مع بعض:
 *   1. بينتقل جوه الطبقة أول ما تفتح (على أول عنصر قابل للتركيز، وإلا على
 *      الطبقة نفسها).
 *   2. الـTab بيلف جوه الطبقة بس — مفيش خروج بالكيبورد لورا الحجاب.
 *   3. بيرجع للعنصر اللي فتح الطبقة بعد الإغلاق (الزرار اللي المستخدم داسه).
 *
 * الحاجة اللي بترجّعها بتتحط على العنصر اللي عليه `role="dialog"` نفسه.
 */
const FOCUSABLE = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(',');

export function useOverlay(open: boolean, onClose: () => void): RefObject<HTMLElement | null> {
  const layerRef = useRef<HTMLElement | null>(null);
  // `onClose` بيتحفظ في ref: في الريبو ٣٧ موضع بيمرّر دالة inline، فلو الأثر
  // اتعلّق بالدالة كان أي إعادة رندر والطبقة مفتوحة بيعيد تشغيله — الفوكس
  // بيرجع لزرار الإغلاق و`openerRef` بيتكتب فوقه (مراجعة ميوز، مانع-4).
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  // العنصر اللي كان عليه الفوكس قبل الفتح — بيرجع له بعد الإغلاق.
  const openerRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const layer = layerRef.current;
    openerRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;

    const items = (): HTMLElement[] => {
      if (!layer) return [];
      return [...layer.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
        (node) => !node.hasAttribute('disabled') && node.tabIndex !== -1,
      );
    };

    // أول عنصر جوه الطبقة. لو مفيش، الطبقة نفسها (عليها tabIndex=-1).
    const first = items()[0] ?? layer;
    first?.focus();

    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        closeRef.current();
        return;
      }
      if (event.key !== 'Tab') return;
      const list = items();
      if (list.length === 0) {
        // مفيش حاجة تتحرك بينها: الفوكس بيفضل جوه الطبقة ومش بيروح للحجاب.
        event.preventDefault();
        layer?.focus();
        return;
      }
      const index = list.indexOf(document.activeElement as HTMLElement);
      const last = list.length - 1;
      let next: HTMLElement | undefined;
      if (event.shiftKey) next = index <= 0 ? list[last] : list[index - 1];
      else next = index === -1 || index === last ? list[0] : list[index + 1];
      // الافتراضي بيفلت من الطبقة؛ بنمنعه وبنحرك الفوكس بنفسنا.
      event.preventDefault();
      next?.focus();
    };

    document.addEventListener('keydown', onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = previous;
      // الرجوع للزرار اللي فتح الطبقة — لو لسه في الصفحة.
      const opener = openerRef.current;
      if (opener && document.contains(opener)) opener.focus();
      openerRef.current = null;
    };
  }, [open]);

  return layerRef;
}

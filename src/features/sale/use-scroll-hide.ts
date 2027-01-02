/**
 * إخفاء شريط الإجمالي مع السكرول لتحت (طلب المستخدم، 2 يناير 2027).
 *
 * القواعد:
 * - المحتوى قصير ومش محتاج سكرول: الشريط يفضل ظاهر دايماً.
 * - نازل: يختفي. طالع: يظهر.
 * - عند أول الشاشة أو آخرها: يظهر (عشان ما يبقاش مختفي والمستخدم محتاج يخلص).
 * - الحركة الصغيرة (< 8px) ما بتقلبش الحالة — من غير رفرفة.
 */
import { useEffect, useState } from 'react';

/** أقل مسافة سكرول تعتبر تغيير اتجاه. */
const STEP_PX = 8;
/** أقل زيادة في المحتوى تعني إن الصفحة محتاجة سكرول فعلًا. */
const SCROLLABLE_PX = 24;
/** هامش «أول الشاشة» و«آخر الشاشة». */
const EDGE_PX = 8;

export function useHideOnScrollDown(): boolean {
  const [hidden, setHidden] = useState(false);

  useEffect(() => {
    let last = window.scrollY;
    let queued = false;

    const update = (): void => {
      queued = false;
      const y = window.scrollY;
      const max = document.documentElement.scrollHeight - window.innerHeight;
      const atTop = y <= EDGE_PX;
      const atEnd = y >= max - EDGE_PX;
      if (max <= SCROLLABLE_PX || atTop || atEnd) {
        setHidden(false);
        last = y;
        return;
      }
      const delta = y - last;
      if (Math.abs(delta) < STEP_PX) return;
      setHidden(delta > 0);
      last = y;
    };

    const onScroll = (): void => {
      if (queued) return;
      queued = true;
      window.requestAnimationFrame(update);
    };

    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    update();
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
    };
  }, []);

  return hidden;
}

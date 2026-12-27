/**
 * الـrev اللي بيتكتب في `base_rev` لعمليات الفاتورة.
 *
 * قراءة `sale.rev` من حالة React بتتأخر خطوة عن الكتابة، فإضافتان ورا بعض
 * (قبل إعادة الرسم) بيرسلوا نفس الـrev، والتانية بترجع `sale_rev_conflict`
 * كاذبة (مراجعة ميوز، ع-20).
 *
 * النموذج: `base` = آخر rev مؤكد من صف السيرفر، و`pending` = عدد الكتابات
 * المحلية اللي لسه ما اتأكدتش. `nextRev` = الاتنين مجموعين.
 *
 * **التصحيح (مراجعة ميوز جولة 12):** النسخة القديمة كانت بتاخد أكبر قيمة
 * وخلاص، فالـrev المحلي بعد الرفض ما كانش بينزل أبدًا (الصف بيرجع لآخر حالة
 * مؤكدة بـrev أقل)، وكل محاولة بعدها تاخد تعارض متكرر. هنا كل ما الصف يتغيّر
 * (تنفيذ، مراجعة، رفض) بنعيد الأساس من الصف وبنصفّر المعلّق: الصف هو الحقيقة،
 * والمعلّق كله إما اتنفذ (فرجع في الصف) أو اترفض (فرجع الصف لحالته).
 *
 * إعادة القراءة الأقدم من أحدث ما بتوصلش هنا أصلًا: `useSaleData` بيرمي أي رد
 * جيله قديم.
 */
import { useCallback, useEffect, useRef } from 'react';
import type { SaleRow } from '../../data/repos/sales';

export interface SaleRev {
  /** الـrev اللي يتبعت في العملية الجاية. */
  nextRev: () => number;
  /** بعد كتابة ناجحة: الـrev المحلي بيتقدّم خطوة زي السيرفر. */
  bumpRev: () => void;
}

export function useSaleRev(sale: SaleRow | null): SaleRev {
  const baseRef = useRef(0);
  const pendingRef = useRef(0);
  const saleIdRef = useRef<string | null>(null);

  useEffect(() => {
    const id = sale ? sale.id : null;
    baseRef.current = sale ? sale.rev : 0;
    pendingRef.current = 0;
    saleIdRef.current = id;
  }, [sale]);

  const nextRev = useCallback(() => baseRef.current + pendingRef.current, []);
  const bumpRev = useCallback(() => {
    pendingRef.current += 1;
  }, []);

  return { nextRev, bumpRev };
}

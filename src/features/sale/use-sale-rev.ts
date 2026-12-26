/**
 * الـrev اللي بيتكتب في `base_rev` لعمليات الفاتورة.
 *
 * قراءة `sale.rev` من حالة React بتتأخر خطوة عن الكتابة، فإضافتان ورا بعض
 * (قبل إعادة الرسم) بيرسلوا نفس الـrev، والتانية بترجع `sale_rev_conflict`
 * كاذبة (مراجعة ميوز، ع-20). الهوك بيحتفظ بالـrev محليًا، بيتقدّم مع كل كتابة،
 * وبيسوّيه من صف السيرفر كل ما الصف يتغيّر — منفّذ أو مراجعة أو مرفوض.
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
  const revRef = useRef<number | null>(null);
  const saleIdRef = useRef<string | null>(null);

  useEffect(() => {
    const id = sale ? sale.id : null;
    if (id !== saleIdRef.current) {
      // فاتورة تانية: المرجع يبدأ من rev بتاعها.
      saleIdRef.current = id;
      revRef.current = sale ? sale.rev : null;
      return;
    }
    // نفس الفاتورة: الـrev ما بيرجعش لورا. استجابة قديمة (أو إعادة قراءة أسبق)
    // بترجع rev أصغر، ولو نزّلنا المرجع معاها العملية الجاية بتتقارن بـrev قديم
    // وتاخد sale_rev_conflict كاذب (عالي-6).
    if (sale && (revRef.current === null || sale.rev > revRef.current)) {
      revRef.current = sale.rev;
    }
  }, [sale]);

  const nextRev = useCallback(() => revRef.current ?? sale?.rev ?? 0, [sale]);
  const bumpRev = useCallback(() => {
    if (revRef.current !== null) revRef.current += 1;
  }, []);

  return { nextRev, bumpRev };
}

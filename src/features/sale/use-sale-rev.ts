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

  useEffect(() => {
    revRef.current = sale ? sale.rev : null;
  }, [sale]);

  const nextRev = useCallback(() => revRef.current ?? sale?.rev ?? 0, [sale]);
  const bumpRev = useCallback(() => {
    if (revRef.current !== null) revRef.current += 1;
  }, []);

  return { nextRev, bumpRev };
}

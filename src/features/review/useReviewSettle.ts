/**
 * قفل عمليات الجهاز اللي كانت مستنية قرار المالك (بند 9).
 *
 * بيتنادى مرة عند فتح التطبيق، وبعد كل دورة مزامنة: القرار بيرجع من السيرفر
 * مع صف `review_queue`، وساعتها الموافقة بتعلّم العملية `done` والرفض بيرجّع
 * القيمة ويسجّل السبب في «فشل رفعه» — من غير ما صاحب المحاولة يفتح شاشة
 * المالك (وهو ما يقدرش يفتحها أصلًا).
 */
import { useEffect } from 'react';
import { settleReviewDecisions, watchReviewQueue } from '../../data/repos/review-queue';

export function useReviewSettle(enabled: boolean): void {
  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    let running = false;

    const run = () => {
      if (!alive || running) return;
      running = true;
      void settleReviewDecisions()
        .catch(() => undefined)
        .finally(() => {
          running = false;
        });
    };

    run();
    const dispose = watchReviewQueue(run);
    window.addEventListener('online', run);

    return () => {
      alive = false;
      dispose();
      window.removeEventListener('online', run);
    };
  }, [enabled]);
}

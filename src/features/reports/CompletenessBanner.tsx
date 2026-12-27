/**
 * شريط «الأرقام مؤقتة» (قرار 4): أي بند مش نضيف بيظهر بسببه، والرقم بيتعرض
 * معلَّم بدل ما يبان نهائي وهو مش كده.
 */
import { t } from '../../i18n/ar';
import type { Completeness, IncompleteReason } from '../../domain/report';

const REASON_KEYS: Record<IncompleteReason, Parameters<typeof t>[0]> = {
  opening_missing: 'reasonOpeningMissing',
  closing_missing: 'reasonClosingMissing',
  gap_before: 'reasonGap',
  count_partial: 'reasonPartial',
  count_pending: 'reasonCountPending',
  counts_in_review: 'reasonCountsInReview',
  pending_ops: 'reasonPendingOps',
  review_ops: 'reasonReviewOps',
  rejected_ops: 'reasonRejectedOps',
  bad_dates: 'reasonBadDates',
  month_open: 'reasonMonthOpen',
  no_sync: 'reasonNoSync',
  stale_sync: 'reasonStaleSync',
};

export function CompletenessBanner({
  completeness,
  extra = [],
}: {
  completeness: Completeness;
  /** أسباب خاصة بالشهر (جرد ناقص، فجوة، افتتاحي غايب) مش جزء من الاكتمال العام. */
  extra?: IncompleteReason[];
}) {
  const reasons = [...new Set([...completeness.reasons, ...extra])];
  if (reasons.length === 0) {
    return <p className="muted">{t('completeNumbers')}</p>;
  }
  return (
    <div className="banner banner--warning" role="status">
      <strong>{t('temporaryNumbers')}</strong>
      <ul>
        {reasons.map((reason) => (
          <li key={reason}>{t(REASON_KEYS[reason])}</li>
        ))}
      </ul>
    </div>
  );
}

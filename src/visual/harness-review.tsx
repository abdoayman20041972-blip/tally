/**
 * معرض شاشة مراجعة العمليات — نفس مكوّن الشاشة ببيانات وهمية.
 */
import { t } from '../i18n/ar';
import { Chip } from '../ui/Chip';
import { ReviewList } from '../features/review/ReviewList';
import type { ReviewItem } from '../domain/review-ops';

const noop = () => undefined;

const demoReview: ReviewItem[] = [
  {
    opId: 'op-1',
    kind: 'void_collection',
    reason: 'collection_already_void',
    byName: 'محمود',
    performedAt: '2026-12-27T09:15:00Z',
    state: 'open',
    note: null,
    payload: { amount: 15000 },
    before: { amount: 15000 },
  },
  {
    opId: 'op-2',
    kind: 'update_setting',
    reason: 'owner_only',
    byName: 'سيد',
    performedAt: '2026-12-27T08:40:00Z',
    state: 'stale',
    note: null,
    payload: { key: 'cashier_undo_minutes', value: 60 },
    before: { key: 'cashier_undo_minutes', value: 1440 },
  },
];

export function ReviewDemo() {
  return (
    <div className="page">
      <header className="page__head">
        <h1 className="page__title">{t('reviewTitle')}</h1>
        <span className="invoices__count">{demoReview.length}</span>
      </header>
      <div className="invoices__filters" role="group" aria-label={t('reviewTitle')}>
        <Chip active onClick={noop}>
          {t('reviewTabsPending')}
        </Chip>
        <Chip onClick={noop}>{t('reviewTabsDecided')}</Chip>
      </div>
      <ReviewList items={demoReview} onApprove={noop} onReject={noop} onResetBase={noop} />
    </div>
  );
}

/**
 * بطاقة عملية مستنية قرار المالك (بند 9): النوع، اللي عملها، وقتها، سبب
 * المراجعة، ومقارنة قبل/بعد، وزرار موافقة ورفض.
 *
 * عرض بس — مفيش قراءة من القاعدة ولا قرار هنا، عشان تتختبر بالرندر المباشر
 * وتتعرض في المعرض بإثبات بصري من غير بيانات محل.
 */
import { Banner } from '../../ui/Banner';
import { Button } from '../../ui/Button';
import { MoneyText } from '../../ui/MoneyText';
import { t, type Messages } from '../../i18n/ar';
import { compareReview, type FieldValue, type ReviewItem } from '../../domain/review-ops';
import { formatOperationTime } from '../operations/operation-time';
import { kindLabel, reasonLabel } from './review-text';

function ValueCell({ value }: { value: FieldValue }) {
  if (value.kind === 'money') return <MoneyText piastres={value.piastres} />;
  if (value.kind === 'no-limit') return <span>{t('reviewNoLimit')}</span>;
  if (value.kind === 'empty') return <span className="muted">{t('reviewNoValue')}</span>;
  return <span className="numeric">{value.text}</span>;
}

export interface ReviewCardProps {
  item: ReviewItem;
  /** العملية دي بتتبعت للسيرفر دلوقتي — الزراير مقفولة. */
  busy?: boolean;
  onApprove: () => void;
  onReject: () => void;
  /** إعادة تأسيس الأساس (البطاقة اللي أساسها اتغير). */
  onResetBase?: () => void;
  /** تاب «محسومة»: عرض بس، مفيش قرار. */
  decided?: boolean;
  /** أسماء العملاء: البطاقة بتعرض اسم مش معرّف (جولة 2 عالي-10). */
  customerNames?: Record<string, string>;
}

/** سبب المنع اللي السيرفر ختمه في معاينة التسوية (0079، م-4). */
function settlementBlocked(item: ReviewItem): string | null {
  const settlement = item.before?.settlement;
  if (!settlement || typeof settlement !== 'object') return null;
  const blocked = (settlement as Record<string, unknown>).blocked;
  return typeof blocked === 'string' && blocked !== '' ? blocked : null;
}

export function ReviewCard({
  item,
  busy = false,
  onApprove,
  onReject,
  onResetBase,
  decided = false,
  customerNames,
}: ReviewCardProps) {
  const rows = compareReview(item, customerNames);
  const time = formatOperationTime(item.performedAt) ?? item.performedAt;
  const blocked = settlementBlocked(item);

  return (
    <section className="card review-card">
      <div className="review-card__head">
        <h2 className="card__title">{kindLabel(item.kind)}</h2>
        <span className="tag tag--warning">{reasonLabel(item.reason)}</span>
      </div>

      <p className="muted review-card__meta">
        <span>{t('reviewBy')}</span>
        <span className="review-card__who">{item.byName ?? t('reviewUnknownMember')}</span>
        <span aria-hidden="true">·</span>
        <bdi className="review-card__time" dir="auto">
          {time}
        </bdi>
      </p>

      {blocked ? (
        <Banner tone="danger">
          {t('reviewSettlementBlocked', { reason: reasonLabel(blocked) })}
        </Banner>
      ) : null}

      {rows.length > 0 ? (
        <div
          className="compare"
          role="table"
          aria-label={`${t('reviewBefore')} / ${t('reviewAfter')}`}
        >
          <div className="compare__row compare__row--head" role="row">
            <span role="columnheader" />
            <span role="columnheader">{t('reviewBefore')}</span>
            <span role="columnheader">{t('reviewAfter')}</span>
          </div>
          {rows.map((row, index) => (
            <div
              className="compare__row"
              role="row"
              key={`${row.labelKey ?? row.label ?? ''}-${index}`}
            >
              <span className="compare__label" role="cell">
                {row.labelKey ? t(row.labelKey as keyof Messages) : row.label}
              </span>
              <span className="compare__value" role="cell">
                <ValueCell value={row.before} />
              </span>
              <span className="compare__value" role="cell">
                <ValueCell value={row.after} />
              </span>
            </div>
          ))}
        </div>
      ) : null}

      {item.state === 'stale' && onResetBase ? (
        <p className="muted">{t('reviewStaleHint')}</p>
      ) : null}

      {decided ? (
        <p className="muted">
          {t('reviewDecidedAt')}:{' '}
          {(item.decidedAt ? formatOperationTime(item.decidedAt) : null) ?? item.decidedAt ?? ''} —{' '}
          {item.note ?? ''}
        </p>
      ) : (
        <div className="row">
          <Button onClick={onApprove} loading={busy} disabled={item.state === 'stale'}>
            {t('reviewApprove')}
          </Button>
          <Button variant="danger" onClick={onReject} disabled={busy}>
            {t('reviewReject')}
          </Button>
          {item.state === 'stale' && onResetBase ? (
            <Button variant="ghost" onClick={onResetBase} disabled={busy}>
              {t('reviewResetBase')}
            </Button>
          ) : null}
        </div>
      )}
    </section>
  );
}

/**
 * تاريخ الجرد (بند 3): كل الجردات، وحالتها (معتمد/مرفوض/في المراجعة)، وتاريخ
 * العد، والفرق عن الجرد اللي قبله، والجرد اللي مستني الرفع.
 */
import { EmptyState } from '../../ui/EmptyState';
import { MoneyText } from '../../ui/MoneyText';
import { t } from '../../i18n/ar';
import { cairoDateTime, monthLabel } from '../../domain/report-copy';
import { formatMoney } from '../../domain/money';
import type { CountRow } from '../../domain/stock';
import type { PendingStockCount } from '../../data/repos/stock-count';

/** الأحدث الأول، وكسر التعادل زي `compareNewest` في الدومين. */
function newestFirst(left: CountRow, right: CountRow): number {
  if (left.countedAt !== right.countedAt) return left.countedAt < right.countedAt ? 1 : -1;
  if (left.createdAt !== right.createdAt) return left.createdAt < right.createdAt ? 1 : -1;
  if (left.id === right.id) return 0;
  return left.id < right.id ? 1 : -1;
}

const STATUS_LABEL = {
  accepted: 'countStatusAccepted',
  rejected: 'countStatusRejected',
  pending_review: 'countStatusReview',
} as const;

export function CountHistory({
  counts,
  pending,
}: {
  counts: CountRow[];
  pending: PendingStockCount[];
}) {
  const sorted = [...counts].sort(newestFirst);
  const waiting = pending.filter((row) => row.status !== 'failed');
  return (
    <div className="card">
      <h2 className="card__title">{t('countHistory')}</h2>
      {waiting.length > 0 ? (
        <p className="muted">{t('countPending', { count: waiting.length })}</p>
      ) : null}
      {sorted.length === 0 ? (
        <EmptyState title={t('countNoHistory')} />
      ) : (
        <div className="product-list">
          {sorted.map((count, index) => {
            // القايمة أحدث أول، فالجرد الأقدم هو اللي بعده: الفرق = ده ناقص اللي
            // قبله زمنيًا، فالزيادة بتتعرض موجبة (مراجعة ميوز جولة 5).
            const older = sorted[index + 1];
            const diff = older ? count.totalValue - older.totalValue : null;
            return (
              <div className="product-row" key={count.id}>
                <span>
                  {monthLabel(count.targetMonth)}
                  <span className="muted"> · {cairoDateTime(count.countedAt)}</span>
                </span>
                <MoneyText piastres={count.totalValue} />
                <span className="muted">{t(STATUS_LABEL[count.status])}</span>
                <span className="muted">
                  {count.partial
                    ? t('countPartialOf', {
                        count: count.linesCount,
                        active: count.activeProducts,
                      })
                    : t('countComplete')}
                </span>
                {diff === null || diff === 0 ? null : (
                  <span className="muted">
                    {t('countDiff', {
                      value: `${diff > 0 ? '+' : '−'}${formatMoney(Math.abs(diff))}`,
                    })}
                  </span>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

/** تاريخ الجرد (بند 3): كل الجردات، وحالتها (كامل/ناقص)، والجرد اللي مستني الرفع. */
import { EmptyState } from '../../ui/EmptyState';
import { MoneyText } from '../../ui/MoneyText';
import { t } from '../../i18n/ar';
import { monthLabel } from '../../domain/report-copy';
import type { CountRow } from '../../domain/stock';
import type { PendingStockCount } from '../../data/repos/stock-count';

export function CountHistory({
  counts,
  pending,
}: {
  counts: CountRow[];
  pending: PendingStockCount[];
}) {
  const sorted = [...counts].sort((left, right) => (left.countedAt < right.countedAt ? 1 : -1));
  return (
    <div className="card">
      <h2 className="card__title">{t('countHistory')}</h2>
      {pending.length > 0 ? (
        <p className="muted">{t('countPending', { count: pending.length })}</p>
      ) : null}
      {sorted.length === 0 ? (
        <EmptyState title={t('countNoHistory')} />
      ) : (
        <div className="product-list">
          {sorted.map((count) => (
            <div className="product-row" key={count.id}>
              <span>{monthLabel(count.targetMonth)}</span>
              <MoneyText piastres={count.totalValue} />
              <span className="muted">
                {count.partial ? t('countPartial') : t('countComplete')}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/**
 * ملخص اليوم للكاشير (المرحلة 3، بند 11).
 *
 * الصيغ في `domain/report.ts` (مختبرة لوحدها)، والقراءة من القاعدة المحلية:
 * الفواتير والدفعات والقيود بتاعة اليوم التجاري بتوقيت القاهرة. المفتوحة
 * والملغاة بره الأرقام، وشارة «الأرقام مؤقتة» بتظهر لو فيه عملية لسه ما اترفعتش.
 */
import { useCallback, useEffect, useState } from 'react';
import { MoneyText } from '../../ui/MoneyText';
import { t } from '../../i18n/ar';
import { PageHead } from '../../ui/PageHead';
import type { DaySummary } from '../../domain/day-report';
import { loadDayData, type DayData } from './day-data';

const EMPTY: DaySummary = {
  salesTotal: 0,
  salesCount: 0,
  cashTotal: 0,
  creditTotal: 0,
  cashReturns: 0,
  collections: 0,
  openCount: 0,
  voidCount: 0,
};

export function CashierDaySummary({
  loadData = loadDayData,
}: {
  loadData?: () => Promise<DayData | null>;
} = {}) {
  const [summary, setSummary] = useState<DaySummary>(EMPTY);
  const [pending, setPending] = useState(0);
  const [date, setDate] = useState('');

  const load = useCallback(async () => {
    const data = await loadData();
    if (!data) return;
    setDate(data.date);
    setSummary(data.summary);
    setPending(data.pending);
  }, [loadData]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="page">
      <PageHead title={t('dayTitle')}>
        <span className="day__date">
          <bdi dir="ltr">{date}</bdi>
        </span>
      </PageHead>
      <section className="day" aria-label={t('dayTitle')}>
        {pending > 0 ? (
          <p className="day__provisional">{t('dayProvisional', { count: pending })}</p>
        ) : null}
        <dl className="day__grid">
          <div>
            <dt>{t('daySales')}</dt>
            <dd>
              <MoneyText piastres={summary.salesTotal} strong />
            </dd>
          </div>
          <div>
            <dt>{t('dayCount')}</dt>
            <dd>
              <bdi dir="ltr">{summary.salesCount}</bdi>
            </dd>
          </div>
          <div>
            <dt>{t('dayCash')}</dt>
            <dd>
              <MoneyText piastres={summary.cashTotal} />
            </dd>
          </div>
          <div>
            <dt>{t('dayCredit')}</dt>
            <dd>
              <MoneyText piastres={summary.creditTotal} />
            </dd>
          </div>
          <div>
            <dt>{t('dayReturns')}</dt>
            <dd>
              <MoneyText piastres={summary.cashReturns} />
            </dd>
          </div>
          <div>
            <dt>{t('dayCollections')}</dt>
            <dd>
              <MoneyText piastres={summary.collections} />
            </dd>
          </div>
        </dl>
        <p className="day__extra">
          {t('dayOpenLine', { open: summary.openCount, void: summary.voidCount })}
        </p>
      </section>
    </div>
  );
}

/**
 * ملخص اليوم (المرحلة 6، بند 4): KPI اليوم، حركة الكاش، وشريط الاكتمال.
 *
 * التعريفات مغلقة في الدومين: «نقدي» = `sale_payment` بس، و«الفرق» = داخل −
 * خارج من `cash_flow` (صافي كاش مش ربح)، فمفيش رقم بيتجمع مرتين.
 */
import { useCallback, useEffect, useState } from 'react';
import { ErrorState } from '../../ui/ErrorState';
import { Loading } from '../../ui/Loading';
import { MoneyText } from '../../ui/MoneyText';
import { Field } from '../../ui/Field';
import { t } from '../../i18n/ar';
import type { DailySummary } from '../../domain/report';
import { todayInCairo, type ReportsSource } from './reports-source';
import { CompletenessBanner } from './CompletenessBanner';

type Status = 'loading' | 'ready' | 'error' | 'empty';

export function DailySummaryScreen({ source }: { source: ReportsSource }) {
  const [date, setDate] = useState(todayInCairo());
  const [status, setStatus] = useState<Status>('loading');
  const [summary, setSummary] = useState<DailySummary | null>(null);

  const load = useCallback(async () => {
    try {
      const next = await source.daily(date);
      setSummary(next);
      setStatus(next ? 'ready' : 'empty');
    } catch {
      setStatus('error');
    }
  }, [source, date]);

  useEffect(() => {
    void load();
  }, [load]);

  if (status === 'loading') return <Loading rows={3} />;
  if (status === 'error')
    return <ErrorState title={t('reportsFailed')} onRetry={() => void load()} />;
  if (status === 'empty' || !summary) {
    return <p className="muted">{t('reportsNoShop')}</p>;
  }

  return (
    <section className="page">
      <div className="screen-head">
        <h1 className="screen-title">{t('dailyTitle')}</h1>
      </div>
      <div className="card">
        <Field label={t('reportsDate')} type="date" value={date} onChange={setDate} />
      </div>
      <CompletenessBanner completeness={summary.completeness} />
      <div className="card">
        <h2 className="card__title">{t('dailyKpis')}</h2>
        <div className="product-list">
          <Kpi label={t('dailySales')} value={summary.sales} />
          <Kpi label={t('dailyCash')} value={summary.cash} hint={t('dailyCashHint')} />
          <Kpi label={t('dailyCredit')} value={summary.credit} />
          <Kpi label={t('dailyRefunds')} value={summary.refunds} />
          <Kpi label={t('dailyCollections')} value={summary.collections} />
          <Kpi label={t('dailyPurchases')} value={summary.purchases} />
          <Kpi label={t('dailyExpenses')} value={summary.expenses} />
        </div>
      </div>
      <div className="card">
        <h2 className="card__title">{t('dailyMovement')}</h2>
        <div className="product-list">
          <Kpi label={t('movementIn')} value={summary.movement.in} />
          <Kpi label={t('movementOut')} value={summary.movement.out} />
          <Kpi label={t('movementNet')} value={summary.movement.net} net />
        </div>
      </div>
    </section>
  );
}

function Kpi({
  label,
  value,
  hint,
  net = false,
}: {
  label: string;
  value: number;
  hint?: string;
  /** «دفتر الذهب»: صف الصافي صنوبري مع خط ذهبي. */
  net?: boolean;
}) {
  return (
    <div className={`product-row${net ? ' product-row--net' : ''}`}>
      <span>{label}</span>
      <span>
        <MoneyText piastres={value} />
      </span>
      {hint ? <span className="muted">{hint}</span> : null}
    </div>
  );
}

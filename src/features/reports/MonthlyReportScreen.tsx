/**
 * التقرير الشهري (المرحلة 6، بند 5): السطور الستة، «غير مكتمل» بأسبابه،
 * «لا يُحسب» بدل صفر كاذب، سطر «تعديلات واردة»، والهالك، والديون بتاريخ الحساب،
 * وزر «نسخ أرقام الشهر».
 */
import { useCallback, useEffect, useState } from 'react';
import { Button } from '../../ui/Button';
import { ErrorState } from '../../ui/ErrorState';
import { Field } from '../../ui/Field';
import { Loading } from '../../ui/Loading';
import { MoneyText } from '../../ui/MoneyText';
import { t } from '../../i18n/ar';
import {
  amountOrDash,
  cairoDateTime,
  monthCopyText,
  monthLabel,
  tableLabel,
  unitLabel,
} from '../../domain/report-copy';
import type { MonthlyReport } from '../../domain/report';
import { currentMonthInCairo, type ReportsSource } from './reports-source';
import { CompletenessBanner } from './CompletenessBanner';

type Status = 'loading' | 'ready' | 'error' | 'empty';

function previousMonthOf(month: string): string {
  const [year, value] = month.split('-').map(Number);
  if (!year || !value) return month;
  return value === 1
    ? `${String(year - 1).padStart(4, '0')}-12`
    : `${year}-${String(value - 1).padStart(2, '0')}`;
}

export function MonthlyReportScreen({ source }: { source: ReportsSource }) {
  const [month, setMonth] = useState(previousMonthOf(currentMonthInCairo()));
  const [status, setStatus] = useState<Status>('loading');
  const [report, setReport] = useState<MonthlyReport | null>(null);
  const [copied, setCopied] = useState(false);

  const load = useCallback(async () => {
    setStatus('loading');
    try {
      const next = await source.monthly(month);
      setReport(next);
      setStatus(next ? 'ready' : 'empty');
    } catch {
      setStatus('error');
    }
  }, [source, month]);

  useEffect(() => {
    void load();
  }, [load]);

  if (status === 'loading') return <Loading rows={3} />;
  if (status === 'error')
    return <ErrorState title={t('reportsFailed')} onRetry={() => void load()} />;
  if (status === 'empty' || !report) return <p className="muted">{t('reportsNoShop')}</p>;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(monthCopyText(report));
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  return (
    <section className="page">
      <div className="screen-head">
        <h1 className="screen-title">{t('monthlyTitle')}</h1>
      </div>
      <div className="card">
        <Field label={t('reportsMonth')} type="month" value={month} onChange={setMonth} />
        <p className="muted">{monthLabel(report.month)}</p>
      </div>
      <CompletenessBanner completeness={report.completeness} extra={report.reasons} />
      <div className="card">
        <h2 className="card__title">{t('monthlyLines')}</h2>
        <div className="product-list">
          <Line label={t('monthlySales')} value={report.sales} />
          <Line label={t('monthlyPurchases')} value={report.purchases} />
          <Line label={t('monthlyExpenses')} value={report.expenses} />
          <Line
            label={t('monthlyOpening')}
            value={report.opening.value}
            hint={
              report.opening.assumedZero
                ? t('monthlyAssumedZero')
                : report.opening.sourceMonth
                  ? t('monthlyOpeningFrom', { month: monthLabel(report.opening.sourceMonth) })
                  : undefined
            }
          />
          <Line label={t('monthlyClosing')} value={report.closing} />
          <Line label={t('monthlyProfit')} value={report.profit} strong />
        </div>
        {report.partialCount ? (
          <p className="muted">
            {t('monthlyPartial', {
              count: report.partialCount.linesCount,
              active: report.partialCount.activeProducts,
            })}
          </p>
        ) : null}
      </div>
      <div className="card">
        <h2 className="card__title">{t('monthlyTop')}</h2>
        {report.topProducts.length === 0 ? (
          <p className="muted">{t('stmtEmpty')}</p>
        ) : (
          <div className="product-list">
            {report.topProducts.map((item) => (
              <div className="product-row" key={`${item.name}-${item.unit}`}>
                <span>{item.name}</span>
                <span className="muted">
                  {item.qty} {unitLabel(item.unit)}
                </span>
                <MoneyText piastres={item.value} />
              </div>
            ))}
          </div>
        )}
      </div>
      <div className="card">
        <h2 className="card__title">{t('monthlyExtras')}</h2>
        <div className="product-list">
          <Line
            label={t('monthlyRetro')}
            value={report.retro.amount}
            hint={t('monthlyRetroHint', { count: report.retro.count })}
          />
          <Line
            label={t('monthlyWaste')}
            value={report.waste.value}
            hint={t('monthlyWasteQty', { qty: report.waste.qty })}
          />
          <Line
            label={t('monthlyDebts')}
            value={report.debts.customers}
            hint={t('monthlyAsOf', { date: report.debts.asOf })}
          />
          <Line label={t('monthlySupplierDue')} value={report.debts.suppliers} />
        </div>
        {report.opening.gapDays > 0 ? (
          <p className="muted">{t('monthlyGapDays', { days: report.opening.gapDays })}</p>
        ) : null}
        {report.badDates.count > 0 ? (
          <p className="banner banner--warning">
            {t('monthlyBadDates', {
              count: report.badDates.count,
              samples: report.badDates.samples
                .map((sample) => `${tableLabel(sample.table)}: ${sample.businessDate ?? '—'}`)
                .join('، '),
            })}
          </p>
        ) : null}
        {report.completeness.lastSyncAt ? (
          <p className="muted">
            {t('monthlyLastSync', { at: cairoDateTime(report.completeness.lastSyncAt) })}
          </p>
        ) : null}
      </div>
      <div className="save-bar">
        <Button onClick={() => void copy()}>{copied ? t('copyDone') : t('copyMonth')}</Button>
        <span className="muted">{t('computedAt', { at: cairoDateTime(report.computedAt) })}</span>
      </div>
    </section>
  );
}

function Line({
  label,
  value,
  hint,
  strong = false,
}: {
  label: string;
  value: number | null;
  hint?: string | undefined;
  strong?: boolean;
}) {
  return (
    <div className="product-row">
      <span>{label}</span>
      <span>
        {value === null ? amountOrDash(null) : <MoneyText piastres={value} strong={strong} />}
      </span>
      {hint ? <span className="muted">{hint}</span> : null}
    </div>
  );
}

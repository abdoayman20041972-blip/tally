/**
 * لوحة الرئيسية (29 ديسمبر): أرقام المحل النهاردة + إجراءات سريعة، بدل صفحة
 * حالة البناء اللي كانت بتعدّد المراحل. الشكل هنا بس — الأرقام جاية من
 * `home-data`، والاختيار بين لوحة المالك ولوحة الكاشير من الدور.
 */
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { t } from '../../i18n/ar';
import { MoneyText } from '../../ui/MoneyText';
import type { Role } from '../../domain/permissions';
import type { HomeStats } from './home-data';

export interface HomeDashboardProps {
  role: Role | null;
  stats: HomeStats | null;
}

interface Tile {
  label: string;
  value: ReactNode;
  hint?: string | undefined;
  to?: string;
}

function money(piastres: number): ReactNode {
  return <MoneyText piastres={piastres} strong />;
}

function ownerTiles(stats: HomeStats): Tile[] {
  return [
    {
      label: t('dashSalesToday'),
      value: money(stats.salesTotal),
      hint: t('dashSalesCount', { count: stats.salesCount }),
      to: '/reports/day',
    },
    { label: t('dashCash'), value: money(stats.cashTotal), to: '/day' },
    { label: t('dashCredit'), value: money(stats.creditTotal), to: '/customers' },
    {
      label: t('dashOpenInvoices'),
      value: <bdi dir="ltr">{stats.openInvoices}</bdi>,
      to: '/invoices',
    },
    {
      label: t('dashOverLimit'),
      value: <bdi dir="ltr">{stats.overLimitCustomers}</bdi>,
      hint: stats.overLimitCustomers > 0 ? t('dashOverLimitHint') : t('dashOverLimitNone'),
      to: '/customers',
    },
    {
      label: t('dashReview'),
      value: <bdi dir="ltr">{stats.pendingReview}</bdi>,
      hint: stats.pendingReview > 0 ? t('dashReviewHint') : undefined,
      to: '/review',
    },
  ];
}

function cashierTiles(stats: HomeStats): Tile[] {
  return [
    {
      label: t('dashMyOpen'),
      value: <bdi dir="ltr">{stats.myOpenInvoices}</bdi>,
      to: '/invoices',
    },
    { label: t('dashCash'), value: money(stats.cashTotal), to: '/day' },
    {
      label: t('dashSalesToday'),
      value: money(stats.salesTotal),
      hint: t('dashSalesCount', { count: stats.salesCount }),
      to: '/day',
    },
  ];
}

function actions(role: Role | null): { to: string; label: string }[] {
  if (role === 'owner') {
    return [
      { to: '/sale', label: t('dashNewSale') },
      { to: '/customers', label: t('dashCollect') },
      { to: '/expenses', label: t('dashExpense') },
      { to: '/day', label: t('dayTitle') },
    ];
  }
  return [
    { to: '/sale', label: t('dashNewSale') },
    { to: '/day', label: t('dayTitle') },
    { to: '/invoices', label: t('navInvoices') },
  ];
}

export function HomeDashboard({ role, stats }: HomeDashboardProps) {
  if (!stats) {
    return (
      <section className="card" aria-live="polite">
        <p className="muted">{t('dashReading')}</p>
      </section>
    );
  }
  const tiles = role === 'owner' ? ownerTiles(stats) : cashierTiles(stats);

  return (
    <>
      <section className="dash" aria-label={t('dashTitle')}>
        <header className="dash__head">
          <h1 className="dash__title">{t('dashTitle')}</h1>
          {stats.date ? (
            <span className="dash__date">
              <bdi dir="ltr">{stats.date}</bdi>
            </span>
          ) : null}
        </header>
        {stats.pendingUploads > 0 ? (
          <p className="dash__provisional">
            {t('dashProvisional', { count: stats.pendingUploads })}
          </p>
        ) : null}
        <div className="dash__grid">
          {tiles.map((tile) => {
            const body = (
              <>
                <span className="dash__label">{tile.label}</span>
                <span className="dash__value">{tile.value}</span>
                {tile.hint ? <span className="dash__hint">{tile.hint}</span> : null}
              </>
            );
            return tile.to ? (
              <Link className="dash__tile" key={tile.label} to={tile.to}>
                {body}
              </Link>
            ) : (
              <div className="dash__tile" key={tile.label}>
                {body}
              </div>
            );
          })}
        </div>
      </section>

      <section className="card">
        <h2 className="card__title">{t('dashActions')}</h2>
        <div className="dash__actions">
          {actions(role).map((action) => (
            <Link className="dash__action" key={action.to} to={action.to}>
              {action.label}
            </Link>
          ))}
        </div>
      </section>
    </>
  );
}

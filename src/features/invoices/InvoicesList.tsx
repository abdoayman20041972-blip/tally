/**
 * قايمة الفواتير كمكوّن عرض (المرحلة 3، بند 9) — البحث والفلتر والصفوف.
 *
 * الشاشة (`InvoicesPage`) هي اللي بتقرا وبتفتح التفاصيل؛ المكوّن ده بيرسم بس،
 * فالمعرض البصري بيرسمه ببيانات ثابتة (بند 7 من المرحلة 7).
 */
import { EmptyState } from '../../ui/EmptyState';
import { MoneyText } from '../../ui/MoneyText';
import { t } from '../../i18n/ar';
import type { SaleRow } from '../../data/repos/sales';

export type InvoiceFilter = 'all' | 'open' | 'final' | 'void';

export const INVOICE_FILTERS: [InvoiceFilter, Parameters<typeof t>[0]][] = [
  ['all', 'invoicesAll'],
  ['open', 'invoicesOpen'],
  ['final', 'invoicesFinal'],
  ['void', 'invoicesVoid'],
];

export interface InvoicesListProps {
  rows: SaleRow[];
  search: string;
  filter: InvoiceFilter;
  onSearch: (value: string) => void;
  onFilter: (value: InvoiceFilter) => void;
  onOpen: (sale: SaleRow) => void;
}

export function InvoicesList({
  rows,
  search,
  filter,
  onSearch,
  onFilter,
  onOpen,
}: InvoicesListProps) {
  return (
    <div className="invoices">
      <header className="invoices__head">
        <h1 className="invoices__title">{t('invoicesTitle')}</h1>
        <p className="invoices__intro">{t('invoicesIntro')}</p>
      </header>

      <input
        className="invoices__search"
        type="search"
        value={search}
        placeholder={t('invoicesSearch')}
        onChange={(event) => onSearch(event.target.value)}
      />

      <div className="invoices__filters" role="group">
        {INVOICE_FILTERS.map(([value, label]) => (
          <button
            key={value}
            type="button"
            className={filter === value ? 'is-active' : ''}
            onClick={() => onFilter(value)}
          >
            {t(label)}
          </button>
        ))}
      </div>

      {rows.length === 0 ? (
        <EmptyState title={t('invoicesEmpty')} />
      ) : (
        <ul className="invoices__list">
          {rows.map((sale) => (
            <li key={sale.id}>
              <button type="button" className="invoices__row" onClick={() => onOpen(sale)}>
                <span className="invoices__row-number">
                  <bdi dir="ltr">{sale.receipt_no}</bdi>
                </span>
                <span className="invoices__row-date">
                  <bdi dir="ltr">{sale.business_date ?? sale.opened_date ?? '—'}</bdi>
                </span>
                <span className={`invoices__row-status invoices__row-status--${sale.status}`}>
                  {sale.status === 'final'
                    ? t('invoicesFinal')
                    : sale.status === 'void'
                      ? t('invoicesVoid')
                      : t('invoicesOpen')}
                </span>
                <MoneyText piastres={sale.total} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

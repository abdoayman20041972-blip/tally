/**
 * قايمة الفواتير كمكوّن عرض (المرحلة 3، بند 9) — البحث والفلتر والصفوف.
 *
 * الشاشة (`InvoicesPage`) هي اللي بتقرا وبتفتح التفاصيل؛ المكوّن ده بيرسم بس،
 * فالمعرض البصري بيرسمه ببيانات ثابتة (بند 7 من المرحلة 7).
 */
import { EmptyState } from '../../ui/EmptyState';
import { MoneyText } from '../../ui/MoneyText';
import { t } from '../../i18n/ar';
import { receiptDateLabel, receiptDayNumber } from '../../domain/receipt-display';
import type { SaleRow } from '../../data/repos/sales';
import { INVOICE_FILTERS, type InvoiceFilter } from './invoice-filters';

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
        <span className="invoices__count">{rows.length}</span>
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
              {/* الصف كارت من سطرين: الرقم والتاريخ فوق، والإجمالي والحالة تحت —
                  عشان العين تلقط الإجمالي قبل الرقم. */}
              <button
                type="button"
                className={`invoices__row invoices__row--${sale.status}`}
                onClick={() => onOpen(sale)}
              >
                <span className="invoices__row-main">
                  <span className="invoices__row-number">
                    {t('saleInvoiceNo', { no: receiptDayNumber(sale.day_seq, sale.receipt_no) })}
                  </span>
                  <span className="invoices__row-date">
                    {receiptDateLabel(sale.business_date ?? sale.opened_date)}
                  </span>
                  <bdi className="invoices__row-ref selectable" dir="ltr">
                    {sale.receipt_no}
                  </bdi>
                </span>
                <span className="invoices__row-side">
                  <MoneyText piastres={sale.total} strong />
                  <span className={`invoices__row-status invoices__row-status--${sale.status}`}>
                    {sale.status === 'final'
                      ? t('invoicesFinal')
                      : sale.status === 'void'
                        ? t('invoicesVoid')
                        : t('invoicesOpen')}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

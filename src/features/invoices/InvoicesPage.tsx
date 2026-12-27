/**
 * سجل الفواتير (المرحلة 3، بند 9): بحث برقم الفاتورة أو اسم العميل، فلتر
 * الحالة، وفتح التفاصيل. زر الاستلام للمالك بس.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { EmptyState } from '../../ui/EmptyState';
import { Loading } from '../../ui/Loading';
import { MoneyText } from '../../ui/MoneyText';
import { t } from '../../i18n/ar';
import { currentShopId } from '../../data/repos/op-log';
import { listInvoices, listLines, type SaleLineRow, type SaleRow } from '../../data/repos/sales';
import { listCustomers } from '../../data/repos/customers';
import { takeOverSale } from '../../app/sale-ops';
import { useNavigate } from 'react-router-dom';
import { usePermissions } from '../permissions/usePermissions';
import { ReceiptView } from './ReceiptView';

type Filter = 'all' | 'open' | 'final' | 'void';

const FILTERS: [Filter, Parameters<typeof t>[0]][] = [
  ['all', 'invoicesAll'],
  ['open', 'invoicesOpen'],
  ['final', 'invoicesFinal'],
  ['void', 'invoicesVoid'],
];

export function InvoicesPage() {
  const permissions = usePermissions();
  const [rows, setRows] = useState<SaleRow[]>([]);
  const [customers, setCustomers] = useState<{ id: string; name: string }[]>([]);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [status, setStatus] = useState<'loading' | 'ready'>('loading');
  const [selected, setSelected] = useState<{ sale: SaleRow; lines: SaleLineRow[] } | null>(null);

  const load = useCallback(async () => {
    const shopId = await currentShopId();
    if (!shopId) {
      setStatus('ready');
      return;
    }
    const [sales, customerRows] = await Promise.all([
      listInvoices(shopId, { status: filter, search }),
      listCustomers(shopId),
    ]);
    setRows(sales);
    setCustomers(customerRows.map((row) => ({ id: row.id, name: row.name })));
    setStatus('ready');
  }, [filter, search]);

  useEffect(() => {
    void load();
  }, [load]);

  const names = useMemo(
    () => new Map(customers.map((customer) => [customer.id, customer.name])),
    [customers],
  );

  // بعد الاستلام: بنروح لشاشة البيع على نفس الفاتورة، والرسالة بتظهر هناك.
  // الاستلام من غير تنقّل ولا رسالة كان بيخلّي المستخدم مش عارف حصل إيه
  // (مراجعة ميوز جولة 1، حرج-9).
  const navigate = useNavigate();

  const open = async (sale: SaleRow) => {
    const lines = await listLines(sale.id);
    setSelected({ sale, lines });
  };

  if (status === 'loading') return <Loading rows={4} />;

  if (selected) {
    return (
      <div className="invoices">
        <button type="button" className="invoices__back" onClick={() => setSelected(null)}>
          ← {t('invoicesTitle')}
        </button>
        <ReceiptView
          sale={selected.sale}
          lines={selected.lines}
          canTakeOver={permissions.role === 'owner' && selected.sale.status === 'open'}
          onTakeOver={async () => {
            const sale = selected.sale;
            await takeOverSale({ saleId: sale.id, baseRev: sale.rev });
            setSelected(null);
            await load();
            navigate('/sale', { state: { takenOver: sale.receipt_no } });
          }}
          customerName={
            selected.sale.customer_id ? (names.get(selected.sale.customer_id) ?? null) : null
          }
        />
      </div>
    );
  }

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
        onChange={(event) => setSearch(event.target.value)}
      />

      <div className="invoices__filters" role="group">
        {FILTERS.map(([value, label]) => (
          <button
            key={value}
            type="button"
            className={filter === value ? 'is-active' : ''}
            onClick={() => setFilter(value)}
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
              <button type="button" className="invoices__row" onClick={() => void open(sale)}>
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

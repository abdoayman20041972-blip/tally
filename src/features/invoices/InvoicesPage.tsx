/**
 * سجل الفواتير (المرحلة 3، بند 9): بحث برقم الفاتورة أو اسم العميل، فلتر
 * الحالة، وفتح التفاصيل. زر الاستلام للمالك بس.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Loading } from '../../ui/Loading';
import { currentShopId } from '../../data/repos/op-log';
import { listInvoices, listLines, type SaleLineRow, type SaleRow } from '../../data/repos/sales';
import { listCustomers } from '../../data/repos/customers';
import { takeOverSale } from '../../app/sale-ops';
import { useNavigate } from 'react-router-dom';
import { usePermissions } from '../permissions/usePermissions';
import { InvoiceDetail } from './InvoiceDetail';
import { InvoicesList } from './InvoicesList';
import type { InvoiceFilter } from './invoice-filters';

type Filter = InvoiceFilter;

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
    const sale = selected.sale;
    return (
      <InvoiceDetail
        sale={sale}
        lines={selected.lines}
        canTakeOver={permissions.role === 'owner' && sale.status === 'open'}
        customerName={sale.customer_id ? (names.get(sale.customer_id) ?? null) : null}
        onBack={() => setSelected(null)}
        onTakeOver={async () => {
          await takeOverSale({ saleId: sale.id, baseRev: sale.rev });
          setSelected(null);
          await load();
          navigate('/sale', { state: { takenOver: sale.receipt_no } });
        }}
      />
    );
  }

  return (
    <InvoicesList
      rows={rows}
      search={search}
      filter={filter}
      onSearch={setSearch}
      onFilter={setFilter}
      onOpen={(sale) => void open(sale)}
    />
  );
}

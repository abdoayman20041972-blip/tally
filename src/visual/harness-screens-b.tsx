/**
 * شاشات إضافية في المعرض البصري (بند 7 من المرحلة 7): العملاء، المراجعة،
 * وتفاصيل الفاتورة. كلها بترسم نفس مكوّنات التطبيق (`CustomersView`،
 * `ReviewList`، `ReceiptView`) ببيانات وهمية.
 */
import { useState } from 'react';
import { CustomersView } from '../features/customers/CustomersView';
import { CustomerActionsSheet } from '../features/customers/CustomerActionsSheet';
import { DeleteCustomerDialog } from '../features/customers/DeleteCustomerDialog';
import { InvoicesList } from '../features/invoices/InvoicesList';
import { OperationsSections } from '../features/operations/OperationsSections';
import { PageHead } from '../ui/PageHead';
import { t } from '../i18n/ar';
import { ReceiptView } from '../features/invoices/ReceiptView';
import { InvoiceDetail } from '../features/invoices/InvoiceDetail';
import type { CustomerRow } from '../domain/customers';
import type { SaleLineRow, SaleRow } from '../data/repos/sales';

export { ReviewDemo } from './harness-review';

const noop = () => undefined;

const demoCustomers: CustomerRow[] = [
  {
    id: 'c1',
    name: 'أحمد محمود عبد الرحمن الطويل',
    phone: '01012345678',
    note: null,
    creditLimit: 50000,
    active: true,
    balance: 32500,
  },
  {
    id: 'c2',
    name: 'محمد سيد',
    phone: null,
    note: 'جار المحل',
    creditLimit: null,
    active: true,
    balance: 0,
  },
  {
    id: 'c3',
    name: 'سمكة النيل للتموينات',
    phone: '01198765432',
    note: null,
    creditLimit: 100000,
    active: true,
    balance: 118000,
  },
  {
    id: 'c4',
    name: 'عم صابر',
    phone: null,
    note: null,
    creditLimit: 20000,
    active: false,
    balance: -5000,
  },
];

const demoSale: SaleRow = {
  id: 's1',
  receipt_no: '1042',
  day_seq: 12,
  opened_date: '2026-12-27',
  business_date: '2026-12-27',
  status: 'final',
  customer_id: 'c1',
  owner_device_code: 'POC-4A1B',
  opened_at: '2026-12-27T09:02:00Z',
  finalized_at: '2026-12-27T09:04:00Z',
  total: 48500,
  paid_cash: 20000,
  on_credit: 28500,
  over_limit: 0,
  rev: 2,
  note: null,
  taken_over_by: null,
  taken_over_at: null,
  created_by: 'u1',
};

const demoInvoices: SaleRow[] = [
  {
    ...demoSale,
    id: 's2',
    receipt_no: '1041',
    status: 'open',
    total: 22000,
    paid_cash: 0,
    on_credit: 22000,
  },
  {
    ...demoSale,
    id: 's3',
    receipt_no: '1040',
    status: 'void',
    total: 9000,
    paid_cash: 0,
    on_credit: 0,
  },
  demoSale,
];

/** قايمة الفواتير (المرحلة 3، بند 9) — نفس مكوّن الشاشة. */
export function InvoicesDemo() {
  return (
    <InvoicesList
      rows={demoInvoices}
      search=""
      filter="all"
      onSearch={noop}
      onFilter={noop}
      onOpen={noop}
    />
  );
}

const demoOperations = [
  {
    memberId: 'u1',
    name: 'محمود',
    rows: [
      {
        id: 'o1',
        at: '2026-12-27T09:12:00Z',
        by: 'u1',
        kind: 'sale_finalize',
        summary: 'فاتورة 1042 — 485.00 ج',
        by_name: 'محمود',
        flags: null,
      },
      {
        id: 'o2',
        at: '2026-12-27T09:40:00Z',
        by: 'u1',
        kind: 'collect_debt',
        summary: 'تحصيل 150.00 ج من أحمد محمود',
        by_name: 'محمود',
        flags: null,
      },
    ],
  },
  {
    memberId: 'u2',
    name: 'سيد',
    rows: [
      {
        id: 'o3',
        at: '2026-12-27T08:20:00Z',
        by: 'u2',
        kind: 'expense_create',
        summary: 'مصروف 60.00 ج — كهربا',
        by_name: 'سيد',
        flags: null,
      },
    ],
  },
];

/** سجل العمليات (قرار 23 ديسمبر) — نفس مكوّن الشاشة. */
export function OperationsDemo() {
  return (
    <div className="page">
      <PageHead title={t('operationsTitle')} />
      <OperationsSections sections={demoOperations} />
    </div>
  );
}

export function CustomersDemo() {
  // الحذف في المعرض بيفتح التحذير الحقيقي: اللقطة المطلوبة هي الزرار وتحته
  // التحذير، وبدون حالة هنا الورقة ما كانتش هتفتح أبدًا.
  const [deleting, setDeleting] = useState<CustomerRow | null>(null);
  // ورقة كل الأفعال بتتفتح بـ`?actions=1` عشان ليها لقطة لوحدها.
  const [actions, setActions] = useState<CustomerRow | null>(() =>
    new URLSearchParams(window.location.search).get('actions') === '1'
      ? (demoCustomers[2] ?? null)
      : null,
  );
  return (
    <>
      <CustomersView
        rows={demoCustomers}
        pending={[]}
        lockedIds={['c1']}
        total={demoCustomers.length}
        query=""
        sort="name"
        status="ready"
        canAdd
        canCollect
        canVoidCollection
        onQueryChange={noop}
        onSortChange={noop}
        onAdd={noop}
        onRetry={noop}
        onCollect={noop}
        onHistory={noop}
        onMore={(row) => setActions(row)}
      />
      <CustomerActionsSheet
        row={actions}
        locked={actions?.id === 'c1'}
        openingDone={actions?.id === 'c3'}
        openingPending={false}
        cancelState={actions?.id === 'c1' ? 'ready' : 'none'}
        deletable={actions?.id === 'c2'}
        canEdit
        canSetLimit
        canCollect
        canVoidCollection
        canAdjust
        canDelete
        busyId={null}
        onClose={() => setActions(null)}
        onEdit={noop}
        onToggle={noop}
        onCreditLimit={noop}
        onOpeningBalance={noop}
        onCancelOpeningBalance={noop}
        onCollect={noop}
        onAdjust={noop}
        onHistory={noop}
        onForgive={noop}
        onDelete={noop}
      />
      <DeleteCustomerDialog
        name={deleting?.name ?? null}
        busy={false}
        onClose={() => setDeleting(null)}
        onConfirm={() => setDeleting(null)}
      />
    </>
  );
}

const demoLines: SaleLineRow[] = [
  {
    id: 'l1',
    sale_id: 's1',
    product_id: 'p1',
    name_snapshot: 'فراخ بيضاء',
    unit: 'kg',
    qty: 3500,
    original_price_snapshot: 9000,
    price_snapshot: 9000,
    price_overridden: 0,
    price_drift_minor: 0,
    line_total: 31500,
    removed_at: null,
  },
  {
    id: 'l2',
    sale_id: 's1',
    product_id: 'p2',
    name_snapshot: 'بطاطس',
    unit: 'piece',
    qty: 2,
    original_price_snapshot: 8500,
    price_snapshot: 8500,
    price_overridden: 0,
    price_drift_minor: 0,
    line_total: 17000,
    removed_at: null,
  },
];

/** تفاصيل الفاتورة: نفس مكوّن التطبيق، وزر الرجوع الموحّد فوقه. */
export function InvoiceDetailDemo() {
  return (
    <InvoiceDetail
      sale={demoSale}
      lines={demoLines}
      customerName="أحمد محمود"
      canTakeOver
      onBack={noop}
      onTakeOver={noop}
    />
  );
}

export function ReceiptDemo() {
  return (
    <div className="page">
      <ReceiptView sale={demoSale} lines={demoLines} onNew={noop} onTakeOver={noop} />
    </div>
  );
}

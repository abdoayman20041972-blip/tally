/**
 * شاشات إضافية في المعرض البصري (بند 7 من المرحلة 7): العملاء، المراجعة،
 * وتفاصيل الفاتورة. كلها بترسم نفس مكوّنات التطبيق (`CustomersView`،
 * `ReviewList`، `ReceiptView`) ببيانات وهمية.
 */
import { useState } from 'react';
import { CustomersView } from '../features/customers/CustomersView';
import { DeleteCustomerDialog } from '../features/customers/DeleteCustomerDialog';
import { InvoicesList } from '../features/invoices/InvoicesList';
import { OperationsSections } from '../features/operations/OperationsSections';
import { ReviewList } from '../features/review/ReviewList';
import { ReceiptView } from '../features/invoices/ReceiptView';
import type { CustomerRow } from '../domain/customers';
import type { ReviewItem } from '../domain/review-ops';
import type { SaleLineRow, SaleRow } from '../data/repos/sales';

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
      <OperationsSections sections={demoOperations} />
    </div>
  );
}

export function CustomersDemo() {
  // الحذف في المعرض بيفتح التحذير الحقيقي: اللقطة المطلوبة هي الزرار وتحته
  // التحذير، وبدون حالة هنا الورقة ما كانتش هتفتح أبدًا.
  const [deleting, setDeleting] = useState<CustomerRow | null>(null);
  return (
    <>
      <CustomersView
        rows={demoCustomers}
        pending={[]}
        lockedIds={['c1']}
        openingDoneIds={[]}
        openingPendingIds={[]}
        openingCancelIds={[]}
        openingCancelPendingIds={[]}
        query=""
        sort="name"
        status="ready"
        canAdd
        canEdit
        canSetLimit
        busyId={null}
        onQueryChange={noop}
        onSortChange={noop}
        onAdd={noop}
        onRetry={noop}
        onEdit={noop}
        onToggle={noop}
        onCreditLimit={noop}
        onOpeningBalance={noop}
        onCancelOpeningBalance={noop}
        canCollect
        canVoidCollection
        onCollect={noop}
        canAdjust
        onAdjust={noop}
        onHistory={noop}
        onForgive={noop}
        canDelete
        deletableIds={['c2', 'c4']}
        onDelete={(row) => setDeleting(row)}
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

const demoReview: ReviewItem[] = [
  {
    opId: 'op-1',
    kind: 'void_collection',
    reason: 'collection_already_void',
    byName: 'محمود',
    performedAt: '2026-12-27T09:15:00Z',
    state: 'open',
    note: null,
    payload: { amount: 15000 },
    before: { amount: 15000 },
  },
  {
    opId: 'op-2',
    kind: 'update_setting',
    reason: 'owner_only',
    byName: 'سيد',
    performedAt: '2026-12-27T08:40:00Z',
    state: 'stale',
    note: null,
    payload: { key: 'cashier_undo_minutes', value: 60 },
    before: { key: 'cashier_undo_minutes', value: 1440 },
  },
];

export function ReviewDemo() {
  return (
    <div className="page">
      <ReviewList items={demoReview} onApprove={noop} onReject={noop} onResetBase={noop} />
    </div>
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

export function ReceiptDemo() {
  return (
    <div className="page">
      <ReceiptView sale={demoSale} lines={demoLines} onNew={noop} onTakeOver={noop} />
    </div>
  );
}

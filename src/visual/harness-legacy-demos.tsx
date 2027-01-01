/**
 * شاشات المعرض القديمة (المرحلة 2 و5) — اتقسمت من `harness.tsx` عشان الملف
 * يفضل تحت حد الـ300 سطر لما شاشات المرحلة 7 تدخل (بند 7).
 */
import { t } from '../i18n/ar';
import { MoneyText } from '../ui/MoneyText';
import { PageHead } from '../ui/PageHead';
import { SupplierStatementLists } from '../features/suppliers/SupplierStatementLists';
import { SupplierSummaryCard } from '../features/suppliers/SupplierSummaryCard';
import {
  paidNet,
  supplierBalance,
  type LedgerRow,
  type PaymentRow,
  type PurchaseRow,
  type SupplierRow,
} from '../domain/suppliers';
import { demoExpenses, demoLedger, demoPayments, demoPurchases } from './fake-phase5';

const noop = () => undefined;

/** صفوف زيادة في اللقطة عشان الشاشة تبان بحركة حقيقية (شراء تاني، دفعة، وتعديل دين). */
const extraPurchases: PurchaseRow[] = [
  {
    id: 'p3',
    supplierId: 'a1000000-0000-4000-8000-000000000001',
    supplierName: 'الجزار',
    businessDate: '2026-12-24',
    heads: 8,
    netGrams: 96000,
    pricePerKg: 12500,
    total: 120000,
    paid: 60000,
    status: 'final',
    rev: 0,
    note: null,
  },
];

const extraPayments: PaymentRow[] = [
  {
    id: 'y2',
    supplierId: 'a1000000-0000-4000-8000-000000000001',
    purchaseId: 'p3',
    kind: 'payment',
    direction: 'out',
    amount: 60000,
    businessDate: '2026-12-24',
    note: null,
    rev: 0,
    createdBy: 'demo-cashier',
    reversed: false,
  },
];

const extraLedger: LedgerRow[] = [
  {
    id: 'l3',
    amount: 120000,
    reason: 'purchase_credit',
    reasonText: null,
    refId: 'p3',
    businessDate: '2026-12-24',
    note: null,
  },
  {
    id: 'l4',
    amount: -60000,
    reason: 'payment',
    reasonText: null,
    refId: 'y2',
    businessDate: '2026-12-24',
    note: null,
  },
  {
    id: 'l5',
    amount: 5000,
    reason: 'adjust',
    reasonText: 'خصم فرق وزن',
    refId: null,
    businessDate: '2026-12-26',
    note: null,
  },
];

const demoStatementLedger = [...demoLedger, ...extraLedger];
const demoStatementPurchases = [...demoPurchases, ...extraPurchases];
const demoStatementPayments = [...demoPayments, ...extraPayments];

const demoSupplier: SupplierRow = {
  id: 'a1000000-0000-4000-8000-000000000001',
  name: 'الجزار',
  phone: null,
  note: null,
  active: true,
  rev: 0,
  balance: supplierBalance(demoStatementLedger),
  paidNet: paidNet(demoStatementPayments),
  lastActivity: '2026-12-26',
};

/** شاشة كشف حساب المورد (المرحلة 5) بنفس مكوّنات الصفحة الحقيقية. */
export function SuppliersDemo({ openVoid }: { openVoid: boolean }) {
  return (
    <div className="page">
      <PageHead title={demoSupplier.name} />
      <SupplierSummaryCard
        supplier={demoSupplier}
        canManage
        isOwner
        onPurchase={noop}
        onPayment={noop}
        onOpening={noop}
        onAdjust={noop}
      />
      <SupplierStatementLists
        ledger={demoStatementLedger}
        purchases={demoStatementPurchases}
        payments={demoStatementPayments}
        canManage
        userId="demo-cashier"
        isOwner={false}
        busy={false}
        voidingPurchase={openVoid ? (demoPurchases[0] ?? null) : null}
        voidingPayment={null}
        onVoidPurchase={noop}
        onVoidPayment={noop}
        onVoidPurchaseSettle={noop}
        onVoidPaymentConfirm={noop}
        onEditPurchase={noop}
        onEditPayment={noop}
      />
    </div>
  );
}

/** شاشة المصروفات (المرحلة 5) — نفس صفوف القايمة الحقيقية. */
export function ExpensesDemo() {
  const total = demoExpenses
    .filter((row) => row.status === 'final')
    .reduce((sum, row) => sum + row.amount, 0);
  return (
    <div className="page">
      <PageHead title={t('expensesTitle')} />
      <section className="card">
        <p className="customers__balance">
          {t('expensesTotal')}: <MoneyText piastres={total} strong />
        </p>
      </section>
      <section className="card">
        <ul className="list">
          {demoExpenses.map((row) => (
            <li className="list__row list__row--wrap" key={row.id}>
              <div className="list__body">
                <span>
                  {row.businessDate} · {row.categoryName}
                </span>
                {row.status === 'void' ? <span className="chip">{t('expensesVoided')}</span> : null}
              </div>
              <MoneyText piastres={row.amount} strong />
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

/**
 * شاشات المعرض القديمة (المرحلة 2 و5) — اتقسمت من `harness.tsx` عشان الملف
 * يفضل تحت حد الـ300 سطر لما شاشات المرحلة 7 تدخل (بند 7).
 */
import { t } from '../i18n/ar';
import { MoneyText } from '../ui/MoneyText';
import { PageHead } from '../ui/PageHead';
import { SupplierStatementLists } from '../features/suppliers/SupplierStatementLists';
import { supplierBalance } from '../domain/suppliers';
import { demoExpenses, demoLedger, demoPayments, demoPurchases } from './fake-phase5';

const noop = () => undefined;

/** شاشة كشف حساب المورد (المرحلة 5) بنفس مكوّنات الصفحة الحقيقية. */
export function SuppliersDemo({ openVoid }: { openVoid: boolean }) {
  return (
    <div className="page">
      <section className="card">
        <h1 className="card__title">{t('statementTitle')}</h1>
        <p className="muted">{t('statementIntro')}</p>
        <p className="customers__balance">
          {t('statementBalance')}: <MoneyText piastres={supplierBalance(demoLedger)} strong />
        </p>
      </section>
      <SupplierStatementLists
        ledger={demoLedger}
        purchases={demoPurchases}
        payments={demoPayments}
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

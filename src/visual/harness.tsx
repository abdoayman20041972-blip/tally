/**
 * معرض شاشات المرحلة 2 (visual.html) — أداة عرض وإثبات بصري، مش جزء من التطبيق.
 *
 * بيرندر نفس مكوّنات الشاشات الحقيقية (`ProductsScreen` و`PricesScreen`) جوه نفس
 * هيكل الشل (هيدر + شارة مزامنة + تنقل)، بمصدر بيانات وهمي عشان يشتغل من غير
 * سيرفر ولا قاعدة ولا جلسة. الشكل والخط والثيم والـCSS كله من التطبيق نفسه.
 *
 * الاستخدام: /visual.html?screen=products|prices|suppliers|expenses&theme=light|dark
 *             &fail=1 و`&sheet=void` (بيفتح ورقة سبب الإلغاء لفحص الوصول).
 */
import { useEffect, useState } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { NavBar } from '../ui/NavBar';
import { SyncPill } from '../ui/SyncPill';
import { ToastHost } from '../ui/Toast';
import { t } from '../i18n/ar';
import { MoneyText } from '../ui/MoneyText';
import { ProductsScreen } from '../features/products/ProductsScreen';
import { SupplierStatementLists } from '../features/suppliers/SupplierStatementLists';
import { supplierBalance } from '../domain/suppliers';
import { demoExpenses, demoLedger, demoPayments, demoPurchases } from './fake-phase5';
import { NAV_MORE, NAV_PRIMARY, visibleNav } from '../app/nav-items';
import type { PermissionMap } from '../domain/permissions';
import { PricesScreen } from '../features/prices/PricesScreen';
import { SaleScreen } from '../features/sale/SaleScreen';
import { CashierDaySummary } from '../features/sale/CashierDaySummary';
import type { DayData } from '../features/sale/day-data';
import { demoSaleSource } from './fake-sale-source';
import { demoPricesSource, demoProductsSource } from './fake-source';
import { BackupCardDemo, ClientErrorsDemo } from './harness-phase7';
import {
  CustomersDemo,
  InvoicesDemo,
  OperationsDemo,
  ReceiptDemo,
  ReviewDemo,
} from './harness-screens-b';
import { MonthlyReportDemo, StatementDemo, StockCountDemo } from './harness-reports';
import { AdjustDemo, CollectDemo } from './harness-collect';
import { SuppliersListDemo } from './harness-suppliers';
import { CategoriesDemo, PaymentDemo } from './harness-sheets';
import { LoginPage } from '../features/auth/LoginPage';

type Screen =
  | 'products'
  | 'prices'
  | 'sale'
  | 'day'
  | 'suppliers'
  | 'expenses'
  | 'client-errors'
  | 'backup-card'
  | 'customers'
  | 'review'
  | 'receipt'
  | 'monthly'
  | 'stock-count'
  | 'statement'
  | 'invoices'
  | 'operations'
  | 'collection'
  | 'adjust'
  | 'suppliers-list'
  | 'categories'
  | 'supplier-payment'
  | 'login';

const noop = () => undefined;

/** شاشة كشف حساب المورد (المرحلة 5) بنفس مكوّنات الصفحة الحقيقية. */
function SuppliersDemo({ openVoid }: { openVoid: boolean }) {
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
function ExpensesDemo() {
  const total = demoExpenses
    .filter((row) => row.status === 'final')
    .reduce((sum, row) => sum + row.amount, 0);
  return (
    <div className="page">
      <section className="card">
        <h1 className="card__title">{t('expensesTitle')}</h1>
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

function useOnline(): boolean {
  const [online, setOnline] = useState(() => navigator.onLine !== false);
  useEffect(() => {
    const up = () => setOnline(true);
    const down = () => setOnline(false);
    window.addEventListener('online', up);
    window.addEventListener('offline', down);
    return () => {
      window.removeEventListener('online', up);
      window.removeEventListener('offline', down);
    };
  }, []);
  return online;
}

/** ملخص يوم للمعرض: أرقام عرض، مش نصوص واجهة. */
const demoDay = async (): Promise<DayData> => ({
  date: '2026-12-25',
  summary: {
    salesTotal: 184500,
    salesCount: 12,
    cashTotal: 120000,
    creditTotal: 64500,
    cashReturns: 5000,
    collections: 30000,
    openCount: 2,
    voidCount: 1,
  },
  pending: 1,
});

export function Harness() {
  const params = new URLSearchParams(window.location.search);
  const requested = params.get('screen') ?? '';
  const screen: Screen =
    requested === 'prices' ||
    requested === 'sale' ||
    requested === 'day' ||
    requested === 'suppliers' ||
    requested === 'expenses' ||
    requested === 'client-errors' ||
    requested === 'backup-card' ||
    requested === 'customers' ||
    requested === 'review' ||
    requested === 'receipt' ||
    requested === 'monthly' ||
    requested === 'stock-count' ||
    requested === 'statement' ||
    requested === 'invoices' ||
    requested === 'operations' ||
    requested === 'collection' ||
    requested === 'adjust' ||
    requested === 'suppliers-list' ||
    requested === 'categories' ||
    requested === 'supplier-payment' ||
    requested === 'login'
      ? (requested as Screen)
      : 'products';
  const theme = params.get('theme') === 'dark' ? 'dark' : 'light';
  const fail = params.get('fail') === '1';
  const review = params.get('review') === '1';
  // `sheet=void` بيفتح ورقة سبب الإلغاء عشان فحص الوصول يشمل الحوارات كمان،
  // مش الشاشات الساكنة بس (الحوارات هي مكان أغلب مشاكل التركيز و aria).
  const openVoid = params.get('sheet') === 'void';
  const online = useOnline();

  useEffect(() => {
    document.documentElement.dataset['theme'] = theme;
  }, [theme]);

  // نفس تنقل التطبيق لمالك بكل الصلاحيات: المعرض بيوري المداخل زي ما هي،
  // مش قايمة مكتوبة بإيد بتخفي شاشات (مراجعة مالك: الموردين والمصروفات ما كانوش ظاهرين).
  const allOn: PermissionMap = {
    daily_prices: true,
    manage_products: true,
    add_customer: true,
    set_credit_limit: true,
    manage_suppliers_purchases: true,
    manage_expenses: true,
  };
  const navInput = { signedIn: true, role: 'owner' as const, permissions: allOn };
  const nav = visibleNav(NAV_PRIMARY, navInput);
  const more = visibleNav(NAV_MORE, navInput);

  return (
    <MemoryRouter
      initialEntries={[
        screen === 'prices'
          ? '/prices'
          : screen === 'sale'
            ? '/sale'
            : screen === 'day'
              ? '/day'
              : screen === 'suppliers'
                ? '/suppliers'
                : screen === 'expenses'
                  ? '/expenses'
                  : '/products',
      ]}
    >
      <div className="shell">
        <header className="shell__header">
          <span className="shell__brand">
            <img className="shell__logo" src="/icons/favicon.svg" alt="" width={32} height={32} />
            <span>{t('appName')}</span>
            <span className="shell__phase">{t('tagline')}</span>
          </span>
          <SyncPill state={online ? 'online' : 'offline'} pendingCount={online ? 0 : 3} />
        </header>

        <main className="shell__main">
          {screen === 'products' ? (
            <ProductsScreen source={demoProductsSource({ failSave: fail })} />
          ) : null}
          {screen === 'prices' ? (
            <PricesScreen source={demoPricesSource({ failSave: fail })} />
          ) : null}
          {screen === 'sale' ? (
            <SaleScreen source={demoSaleSource({ underReview: review })} />
          ) : null}
          {screen === 'day' ? <CashierDaySummary loadData={demoDay} /> : null}
          {screen === 'suppliers' ? <SuppliersDemo openVoid={openVoid} /> : null}
          {screen === 'expenses' ? <ExpensesDemo /> : null}
          {screen === 'client-errors' ? <ClientErrorsDemo mode={params.get('mode') ?? ''} /> : null}
          {screen === 'backup-card' ? <BackupCardDemo mode={params.get('mode') ?? ''} /> : null}
          {screen === 'customers' ? <CustomersDemo /> : null}
          {screen === 'review' ? <ReviewDemo /> : null}
          {screen === 'receipt' ? <ReceiptDemo /> : null}
          {screen === 'monthly' ? <MonthlyReportDemo /> : null}
          {screen === 'stock-count' ? <StockCountDemo /> : null}
          {screen === 'statement' ? <StatementDemo /> : null}
          {screen === 'invoices' ? <InvoicesDemo /> : null}
          {screen === 'operations' ? <OperationsDemo /> : null}
          {screen === 'collection' ? <CollectDemo /> : null}
          {screen === 'adjust' ? <AdjustDemo /> : null}
          {screen === 'suppliers-list' ? <SuppliersListDemo /> : null}
          {screen === 'categories' ? <CategoriesDemo /> : null}
          {screen === 'supplier-payment' ? <PaymentDemo /> : null}
          {screen === 'login' ? <LoginPage /> : null}
        </main>

        <NavBar items={nav} more={more} label={t('navMainLabel')} moreLabel={t('navMore')} />
        <ToastHost />
      </div>
    </MemoryRouter>
  );
}

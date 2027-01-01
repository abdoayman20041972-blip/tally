/**
 * معرض شاشات المرحلة 2 (visual.html) — أداة عرض وإثبات بصري، مش جزء من التطبيق.
 *
 * بيرندر نفس مكوّنات الشاشات الحقيقية (`ProductsScreen` و`PricesScreen`) جوه نفس
 * هيكل الشل (هيدر + شارة مزامنة + تنقل)، بمصدر بيانات وهمي عشان يشتغل من غير
 * سيرفر ولا قاعدة ولا جلسة. الشكل والخط والثيم والـCSS كله من التطبيق نفسه.
 *
 * الاستخدام: /visual.html?screen=products|prices|suppliers|expenses&theme=light|dark
 *             &fail=1 و`&sheet=void` و`&update=1` لاختبار زر شريط التحديث.
 */
import { useEffect, useState } from 'react';
import { Link, MemoryRouter } from 'react-router-dom';
import { NavBar } from '../ui/NavBar';
import { SyncPill, type SyncState } from '../ui/SyncPill';
import { ToastHost } from '../ui/Toast';
import { Banner } from '../ui/Banner';
import { setUpdateState } from '../features/update/update-store';
import { t } from '../i18n/ar';
import { ProductsScreen } from '../features/products/ProductsScreen';
import { NAV_GROUPS, NAV_PRIMARY, visibleNav, visibleNavGroups } from '../app/nav-items';
import type { PermissionMap } from '../domain/permissions';
import { PricesScreen } from '../features/prices/PricesScreen';
import { SaleScreen } from '../features/sale/SaleScreen';
import { CashierDaySummary } from '../features/sale/CashierDaySummary';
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
import { HomePage } from '../features/home/HomePage';
import { AboutBuildPage } from '../features/home/AboutBuildPage';
import { demoHomeCashierStats, demoHomeOwnerStats } from './harness-home';
import { AppearanceCard } from '../features/settings/AppearanceCard';
import { SettingsPage } from '../features/settings/SettingsPage';
import { LogsPage } from '../features/logs/LogsPage';
import { MorePage } from '../features/more/MorePage';
import { WasteDemo } from './harness-waste';
import { PermissionsDemo } from './harness-permissions';
import { DeviceSetupDemo } from './harness-device';
import { ExpensesDemo, SuppliersDemo } from './harness-legacy-demos';
import { demoDay } from './harness-day-data';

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
  | 'login'
  | 'home'
  | 'home-cashier'
  | 'about'
  | 'appearance'
  | 'waste'
  | 'permissions'
  | 'devices'
  | 'settings'
  | 'logs'
  | 'more';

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
    requested === 'login' ||
    requested === 'home' ||
    requested === 'home-cashier' ||
    requested === 'about' ||
    requested === 'appearance' ||
    requested === 'waste' ||
    requested === 'permissions' ||
    requested === 'devices' ||
    requested === 'settings' ||
    requested === 'logs' ||
    requested === 'more'
      ? (requested as Screen)
      : 'products';
  const theme = params.get('theme') === 'dark' ? 'dark' : 'light';
  const authScreen = screen === 'login';
  const fail = params.get('fail') === '1';
  // `as=owner|cashier`: قسمَا الإعدادات بيتصوروا من غير جلب عضوية (1 يناير 2027).
  const as = params.get('as');
  const viewAs = as === 'owner' ? 'owner' : as === 'cashier' ? 'cashier' : undefined;
  const tab = params.get('tab') === 'owner' ? 'owner' : undefined;
  const review = params.get('review') === '1';
  // `sheet=void` بيفتح ورقة سبب الإلغاء عشان فحص الوصول يشمل الحوارات كمان،
  // مش الشاشات الساكنة بس (الحوارات هي مكان أغلب مشاكل التركيز و aria).
  const openVoid = params.get('sheet') === 'void';
  // `sheet=more` بيفتح ورقة «المزيد» عشان تتفحص وتتصور (تنقل 29 ديسمبر).
  // `menu=1` بيفتح قايمة اسم المحل عشان تتفحص وتتصور (29 ديسمبر).
  // قائمة «المزيد» اتشالت في التصميم الجديد، فمفيش `menu=1` هنا؛ اللي فضل من main
  // هو حقن حالة التحديث للقطة شاشة زر «حدّث الآن».
  const updatePrompt = params.get('update') === '1';
  const [updateApplied, setUpdateApplied] = useState(false);
  // صف التحديث في الإعدادات بيقرا نفس الحالة، فبنحقنها هنا للقطة الشاشة.
  useEffect(() => {
    setUpdateState({ available: updatePrompt, apply: () => setUpdateApplied(true) });
  }, [updatePrompt]);
  const online = useOnline();
  // `sync=` بيحقن حالة نقطة المزامنة عشان تصوير الحالات التلاتة.
  const syncParam = params.get('sync') ?? '';
  const syncState: SyncState =
    syncParam === 'syncing' ||
    syncParam === 'offline' ||
    syncParam === 'problem' ||
    syncParam === 'review'
      ? (syncParam as SyncState)
      : online
        ? 'online'
        : 'offline';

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
  const primary = visibleNav(NAV_PRIMARY, navInput);
  // نفس تقسيم التطبيق: مداخل الشريط الأساسية جو مجموعة «بيع وتحصيل».
  const groups = visibleNavGroups(NAV_GROUPS, navInput);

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
                  : screen === 'customers'
                    ? '/customers'
                    : '/products',
      ]}
    >
      <div className={`shell${authScreen ? ' shell--auth' : ''}`}>
        <header className="shell__header">
          <Link className="shell__brand" to="/">
            <img className="shell__logo" src="/icons/icon-192.png" alt="" width={28} height={28} />
            <span className="shell__name">{t('appName')}</span>
          </Link>
          <SyncPill
            state={syncState}
            pendingCount={syncParam === 'pending' ? 3 : 0}
            reviewCount={syncState === 'review' ? 2 : 0}
          />
        </header>

        <div className="shell__notices">
          {updatePrompt ? (
            <Banner
              tone="info"
              title={t('updateReady')}
              actionLabel={t('updateNow')}
              onAction={() => setUpdateApplied(true)}
            >
              {t('appName')}
            </Banner>
          ) : null}
          {updateApplied ? <p data-testid="update-applied">Update action received</p> : null}
        </div>

        <main className="shell__main">
          {screen === 'products' ? (
            <ProductsScreen source={demoProductsSource({ failSave: fail })} />
          ) : null}
          {screen === 'prices' ? (
            <PricesScreen source={demoPricesSource({ failSave: fail })} />
          ) : null}
          {screen === 'sale' ? (
            <SaleScreen
              source={demoSaleSource({
                underReview: review,
                zeroPrices: params.get('zeroprice') === '1',
              })}
            />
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
          {screen === 'home' ? <HomePage loadStats={demoHomeOwnerStats} role="owner" /> : null}
          {screen === 'home-cashier' ? (
            <HomePage loadStats={demoHomeCashierStats} role="cashier" />
          ) : null}
          {screen === 'about' ? <AboutBuildPage /> : null}
          {screen === 'settings' ? (
            <SettingsPage {...(viewAs ? { viewAs } : {})} {...(tab ? { initialTab: tab } : {})} />
          ) : null}
          {screen === 'logs' ? <LogsPage /> : null}
          {screen === 'more' ? (
            <MorePage
              groupsOverride={groups}
              {...(params.get('group') ? { initialOpen: params.get('group') ?? '' } : {})}
            />
          ) : null}
          {screen === 'appearance' ? (
            <div className="page">
              <AppearanceCard />
            </div>
          ) : null}
          {screen === 'waste' ? <WasteDemo /> : null}
          {screen === 'permissions' ? <PermissionsDemo /> : null}
          {screen === 'devices' ? <DeviceSetupDemo mode={params.get('mode') ?? ''} /> : null}
        </main>

        {!authScreen ? (
          <NavBar
            primary={primary}
            groups={groups}
            label={t('navMainLabel')}
            moreLabel={t('navMore')}
          />
        ) : null}
        <ToastHost />
      </div>
    </MemoryRouter>
  );
}

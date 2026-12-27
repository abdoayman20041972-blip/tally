/**
 * معرض شاشات المرحلة 2 (visual.html) — أداة عرض وإثبات بصري، مش جزء من التطبيق.
 *
 * بيرندر نفس مكوّنات الشاشات الحقيقية (`ProductsScreen` و`PricesScreen`) جوه نفس
 * هيكل الشل (هيدر + شارة مزامنة + تنقل)، بمصدر بيانات وهمي عشان يشتغل من غير
 * سيرفر ولا قاعدة ولا جلسة. الشكل والخط والثيم والـCSS كله من التطبيق نفسه.
 *
 * الاستخدام: /visual.html?screen=products|prices&theme=light|dark&fail=1
 */
import { useEffect, useState } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { NavBar } from '../ui/NavBar';
import { SyncPill } from '../ui/SyncPill';
import { ToastHost } from '../ui/Toast';
import { t } from '../i18n/ar';
import { ProductsScreen } from '../features/products/ProductsScreen';
import { PricesScreen } from '../features/prices/PricesScreen';
import { SaleScreen } from '../features/sale/SaleScreen';
import { CashierDaySummary } from '../features/sale/CashierDaySummary';
import type { DayData } from '../features/sale/day-data';
import { demoSaleSource } from './fake-sale-source';
import { demoPricesSource, demoProductsSource } from './fake-source';

type Screen = 'products' | 'prices' | 'sale' | 'day';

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
  const raw = params.get('screen');
  const screen: Screen = raw === 'prices' || raw === 'sale' || raw === 'day' ? raw : 'products';
  const theme = params.get('theme') === 'dark' ? 'dark' : 'light';
  const fail = params.get('fail') === '1';
  const review = params.get('review') === '1';
  const online = useOnline();

  useEffect(() => {
    document.documentElement.dataset['theme'] = theme;
  }, [theme]);

  const nav = [
    { to: '/', label: t('navHome') },
    { to: '/products', label: t('navProducts') },
    { to: '/prices', label: t('navPrices') },
    { to: '/settings', label: t('settingsTitle') },
  ];

  return (
    <MemoryRouter
      initialEntries={[screen === 'prices' ? '/prices' : screen === 'sale' ? '/sale' : '/products']}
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
          ) : screen === 'prices' ? (
            <PricesScreen source={demoPricesSource({ failSave: fail })} />
          ) : screen === 'day' ? (
            <CashierDaySummary loadData={demoDay} />
          ) : (
            <SaleScreen source={demoSaleSource({ underReview: review })} />
          )}
        </main>

        <NavBar items={nav} label={t('navMainLabel')} moreLabel={t('navMore')} />
        <ToastHost />
      </div>
    </MemoryRouter>
  );
}

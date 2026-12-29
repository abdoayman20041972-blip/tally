import { useEffect, useState } from 'react';
import { Link, BrowserRouter } from 'react-router-dom';
import { AppRoutes } from './routes';
import { SyncPill } from './ui/SyncPill';
import { resolveSyncState } from './ui/sync-state';
import { Banner } from './ui/Banner';
import { t } from './i18n/ar';
import { isSyncConfigured } from './infra/config';
import { useSyncStatus } from './features/poc/useSyncStatus';
import { startSyncSession } from './data/sync';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { readSchemaMismatch, subscribeSchemaMismatch } from './data/repos/schema-mismatch';
import { LocalResetCard } from './features/sync-status/LocalResetCard';
import { useSession } from './features/auth/useSession';
import { usePermissions } from './features/permissions/usePermissions';
import { useReviewSettle } from './features/review/useReviewSettle';
import { NAV_GROUPS, NAV_PRIMARY, visibleNav, visibleNavGroups } from './app/nav-items';
import { NavBar } from './ui/NavBar';
import { ToastHost } from './ui/Toast';
function UpdatePrompt() {
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW();

  if (!needRefresh) return null;
  return (
    <Banner
      tone="info"
      title={t('updateReady')}
      actionLabel={t('updateNow')}
      onAction={() => void updateServiceWorker(true)}
      secondaryLabel={t('updateLater')}
      onSecondary={() => setNeedRefresh(false)}
    >
      {t('appName')}
    </Banner>
  );
}

function Shell() {
  const [online, setOnline] = useState(() => navigator.onLine);
  const [schemaMismatch, setSchemaMismatch] = useState<string | null>(() => readSchemaMismatch());
  const sync = useSyncStatus();
  // تاب «تجربة المزامنة» للمالك بس (24 ديسمبر): البوابة اترجعت على المسار
  // والتاب، ودَين DEBT.md اتقفل قبل الإنتاج. الشارة لسه بتوري حالة المزامنة
  // للكاشير، بس ما بتنقلوش لسطح الاختبار.
  const session = useSession();
  const signedIn = session === 'signed-in';
  // المداخل محكومة بالدور والصلاحية: «الأصناف» للمالك، و«الأسعار» حسب daily_prices.
  const permissions = usePermissions();
  const navInput = {
    signedIn,
    role: permissions.role,
    permissions: permissions.permissions,
  };
  const primary = visibleNav(NAV_PRIMARY, navInput);
  const groups = visibleNavGroups(NAV_GROUPS, navInput);
  // الشريط ما بيترسمش قبل ما الدور والصلاحيات تحسم: قبل كده كان بيرسم ٦ مداخل
  // وبعدها ٩ في نفس الفتحة (وميض في كل تحميل).
  const navReady = session !== 'checking' && (!signedIn || permissions.status !== 'loading');

  // قرار المالك على عملية كانت `review` بيرجع مع المزامنة: اللي بيقفل عملية
  // الجهاز (موافقة = done، رفض = رجوع القيمة + سبب في «فشل رفعه») بند 9.
  useReviewSettle(signedIn);

  useEffect(() => {
    // جلسة محفوظة = اتصال مزامنة عند الفتح، وبدون كده الشارة تفضل «جاري» للأبد.
    startSyncSession();
  }, []);

  // عدم تطابق المخطط بيوصل أثناء التشغيل، فالكارت لازم يتحدّث مش يتقرا مرة واحدة.
  useEffect(() => subscribeSchemaMismatch(setSchemaMismatch), []);

  useEffect(() => {
    const goOnline = () => setOnline(true);
    const goOffline = () => setOnline(false);
    window.addEventListener('online', goOnline);
    window.addEventListener('offline', goOffline);
    return () => {
      window.removeEventListener('online', goOnline);
      window.removeEventListener('offline', goOffline);
    };
  }, []);

  const state = resolveSyncState({
    configured: isSyncConfigured(),
    signedIn: sync.signedIn,
    online,
    connected: sync.connected,
    pendingCount: sync.pendingCount,
    error: sync.error,
    transient: sync.transient,
    reviewCount: sync.reviewCount,
    problem: sync.problem,
  });

  return (
    <div className="shell">
      <header className="shell__header">
        <Link className="shell__brand" to="/">
          <img className="shell__logo" src="/icons/favicon.svg" alt="" width={32} height={32} />
          <span>{t('appName')}</span>
          <span className="shell__phase">{t('tagline')}</span>
        </Link>
        <SyncPill state={state} pendingCount={sync.pendingCount} reviewCount={sync.reviewCount} />
      </header>

      <UpdatePrompt />

      {schemaMismatch ? (
        <section className="panel" aria-live="polite">
          <h2 className="panel__title">{t('schemaMismatchTitle')}</h2>
          <p className="muted">{t('schemaMismatchBody')}</p>
          <LocalResetCard />
        </section>
      ) : null}

      <main className="shell__main">
        <AppRoutes />
      </main>

      {navReady ? (
        <NavBar
          items={primary}
          groups={groups}
          label={t('navMainLabel')}
          moreLabel={t('navMore')}
        />
      ) : null}
      <ToastHost />
    </div>
  );
}

export function App() {
  return (
    <BrowserRouter>
      <Shell />
    </BrowserRouter>
  );
}

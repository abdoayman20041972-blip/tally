import { useCallback, useEffect, useState } from 'react';
import { BrowserRouter, useLocation } from 'react-router-dom';
import { AppRoutes } from './routes';
import { Link } from 'react-router-dom';
import { SyncPill } from './ui/SyncPill';
import { resolveSyncState } from './ui/sync-state';
import { Banner } from './ui/Banner';
import { t } from './i18n/ar';
import { isSyncConfigured } from './infra/config';
import { useSyncStatus } from './features/poc/useSyncStatus';
import { connectSync, startSyncSession } from './data/sync';
import { resumePendingOps } from './data/ops-nudge';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { readSchemaMismatch, subscribeSchemaMismatch } from './data/repos/schema-mismatch';
import { LocalResetCard } from './features/sync-status/LocalResetCard';
import { useSession } from './features/auth/useSession';
import { usePermissions } from './features/permissions/usePermissions';
import { useReviewSettle } from './features/review/useReviewSettle';
import { NAV_GROUPS, NAV_PRIMARY, visibleNav, visibleNavGroups } from './app/nav-items';
import { NavBar } from './ui/NavBar';

import { ToastHost } from './ui/Toast';
import { setUpdateState } from './features/update/update-store';
function UpdatePrompt() {
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW();

  // الإعدادات بتعرض الحالة دي في صف دايم، فبتتنشر هنا مرة واحدة.
  useEffect(() => {
    setUpdateState({ available: needRefresh, apply: () => void updateServiceWorker(true) });
  }, [needRefresh, updateServiceWorker]);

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
  const location = useLocation();
  const authScreen = location.pathname === '/login';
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
  // أربع مجموعات للشريط السفلي: الرئيسية/البيع/الفواتير/العملاء بيدخلوا جو
  // مجموعة «بيع وتحصيل» بدل ما يبقوا مداخل مسطّحة.
  const primary = visibleNav(NAV_PRIMARY, navInput);
  const visibleGroups = visibleNavGroups(NAV_GROUPS, navInput);
  // الشريط السفلي بقى أربع شاشات + «المزيد»، فمفيش دمج للمداخل في أول قسم.
  const groups = visibleGroups;
  // الشريط ما بيترسمش قبل ما الدور والصلاحيات تحسم: قبل كده كان بيرسم 6 مداخل
  // وبعدها 9 في نفس الفتحة (وميض في كل تحميل).
  const navReady = session !== 'checking' && (!signedIn || permissions.status !== 'loading');

  // قرار المالك على عملية كانت `review` بيرجع مع المزامنة: اللي بيقفل عملية
  // الجهاز (موافقة = done، رفض = رجوع القيمة + سبب في «فشل رفعه») بند 9.
  useReviewSettle(signedIn);

  useEffect(() => {
    // جلسة محفوظة = اتصال مزامنة عند الفتح، وبدون كده الشارة تفضل «جاري» للأبد.
    startSyncSession();
  }, []);

  // تطبيق محل مش موقع: قايمة الضغط الطويل (نسخ/إعادة تحميل) مش لها لازمة على أي
  // شاشة، والحقول مستثناة عشان الكاشير يفضل يقدر يحدد ويعدّل جوه الخانة.
  useEffect(() => {
    const onContextMenu = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.closest('input, textarea, [contenteditable="true"]')) return;
      event.preventDefault();
    };
    document.addEventListener('contextmenu', onContextMenu);
    return () => document.removeEventListener('contextmenu', onContextMenu);
  }, []);

  // دوسة نقطة المزامنة: نوصّل لو مش متوصّل، وبعدها نرفع اللي مستني.
  const syncNow = useCallback(async () => {
    try {
      await connectSync();
    } catch {
      // الفشل بيظهر في حالة النقطة نفسها، مش هنا.
    }
    await resumePendingOps();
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
    <div className={`shell${authScreen ? ' shell--auth' : ''}`}>
      <header className="shell__header">
        {/* الهيدر: الأيقونة + اسم التطبيق + نقطة المزامنة، على سطر واحد مظبوط.
            مفيش وصف ولا قايمة من الاسم — كل التنقل في الشريط السفلي. */}
        <Link className="shell__brand" to="/">
          <img className="shell__logo" src="/icons/icon-192.png" alt="" width={28} height={28} />
          <span className="shell__name">{t('appName')}</span>
        </Link>
        <SyncPill
          state={state}
          pendingCount={sync.pendingCount}
          reviewCount={sync.reviewCount}
          onSync={syncNow}
        />
      </header>

      <div className="shell__notices">
        <UpdatePrompt />

        {schemaMismatch ? (
          <section className="panel" aria-live="polite">
            <h2 className="panel__title">{t('schemaMismatchTitle')}</h2>
            <p className="muted">{t('schemaMismatchBody')}</p>
            <LocalResetCard />
          </section>
        ) : null}
      </div>

      <main className="shell__main">
        <AppRoutes />
      </main>

      {!authScreen && navReady ? (
        <NavBar
          primary={primary}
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

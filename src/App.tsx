import { useEffect, useState } from 'react';
import { Link, NavLink, BrowserRouter, useNavigate } from 'react-router-dom';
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
  // تاب «تجربة المزامنة» مفتوح لكل دور داخل دلوقتي (قرار 23 ديسمبر): قبول
  // المرحلة 1 محتاج سطح كتابة على جهاز الكاشير. أدواته الخطرة (المسح القسري،
  // إعادة تحميل الجهاز، الدخول بإيميل وباسورد) لازم ترجع للمالك قبل الإنتاج —
  // البند والسبب في DEBT.md، والبوابة وحارسها جاهزين في features/auth/.
  const session = useSession();
  const signedIn = session === 'signed-in';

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

  const navigate = useNavigate();

  const state = resolveSyncState({
    configured: isSyncConfigured(),
    signedIn: sync.signedIn,
    online,
    connected: sync.connected,
    pendingCount: sync.pendingCount,
    error: sync.error,
    transient: sync.transient,
  });

  return (
    <div className="shell">
      <header className="shell__header">
        <Link className="shell__brand" to="/">
          <img className="shell__logo" src="/icons/favicon.svg" alt="" width={32} height={32} />
          <span>{t('appName')}</span>
          <span className="shell__phase">{t('phase')}</span>
        </Link>
        <SyncPill
          state={state}
          pendingCount={sync.pendingCount}
          onClick={signedIn ? () => navigate('/poc') : undefined}
        />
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

      <nav className="shell__nav" aria-label={t('navMore')}>
        <NavLink className="shell__nav-link" to="/" end>
          {t('navHome')}
        </NavLink>
        {signedIn ? (
          <NavLink className="shell__nav-link" to="/poc">
            {t('navPoc')}
          </NavLink>
        ) : null}
        <NavLink className="shell__nav-link" to="/settings">
          {t('settingsTitle')}
        </NavLink>
        <NavLink className="shell__nav-link" to="/logs">
          {t('logsTitle')}
        </NavLink>
      </nav>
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

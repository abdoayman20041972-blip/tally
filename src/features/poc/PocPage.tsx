import { useEffect, useState } from 'react';
import { Button } from '../../ui/Button';
import { Field } from '../../ui/Field';
import { Banner } from '../../ui/Banner';
import { t } from '../../i18n/ar';
import { isSyncConfigured } from '../../infra/config';
import { supabase } from '../../data/supabase';
import {
  clearSyncLocalState,
  connectSync,
  disconnectAndClearSync,
  prepareLocalUser,
} from '../../data/sync';
import { addNote as addNoteRow, listNotes, type PocNote } from '../../data/repos/poc-notes';
import { readCounter, setCounter as writeCounter } from '../../data/repos/receipt-counter';
import { readPendingUploadCount } from '../../data/repos/sync-status';
import { normalSignOutDecision, signOutBlockedMessage } from './sign-out-policy';
import { failedUploadCount } from '../../data/failed-uploads';
import { readDeviceCode } from '../../data/repos/device';
import { cairoBusinessDate } from '../../infra/clock';
import { logError } from '../../infra/logger';
import { SyncDetails } from './SyncDetails';
import { NotesCard } from './NotesCard';
import { noteComposerState } from './note-composer';
import { GateCard } from './GateCard';

interface SessionInfo {
  email: string | null;
  userId: string | null;
  shopId: string;
}

const EMPTY_SESSION: SessionInfo = { email: null, userId: null, shopId: '' };

type Session = { user: { email?: string | null; id: string; app_metadata?: unknown } } | null;

function readSessionInfo(session: Session): SessionInfo {
  if (!session) return EMPTY_SESSION;
  const meta = session.user.app_metadata as { shop_id?: string } | undefined;
  return {
    email: session.user.email ?? null,
    userId: session.user.id,
    shopId: meta?.shop_id ?? '',
  };
}

/** تجربة المرحلة 0: المزامنة الأوفلاين، بوابة الصلاحيات، وبقاء العداد (خطة 14). */
export function PocPage() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [info, setInfo] = useState<SessionInfo>(EMPTY_SESSION);
  const [notes, setNotes] = useState<PocNote[]>([]);
  const [body, setBody] = useState('');
  const [counter, setCounter] = useState(0);
  const [deviceCode] = useState(() => readDeviceCode());
  const [message, setMessage] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const [failedCount, setFailedCount] = useState(0);

  useEffect(() => {
    if (!isSyncConfigured() || !supabase) return;
    void supabase.auth.getSession().then(({ data }) => setInfo(readSessionInfo(data.session)));
    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      setInfo(readSessionInfo(session));
    });
    void refresh();
    const timer = window.setInterval(() => void refresh(), 2000);
    return () => {
      listener.subscription.unsubscribe();
      window.clearInterval(timer);
    };
  }, []);

  async function refresh() {
    try {
      setNotes(await listNotes());
      setCounter(await readCounter(readDeviceCode()));
      setFailedCount(failedUploadCount());
    } catch (error) {
      logError('poc.refresh', error);
    }
  }

  async function signIn() {
    if (!supabase) return;
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) {
      // رسالة Supabase إنجليزي وبتكشف تفاصيل داخلية — بنسجلها ونعرض نص عربي.
      logError('poc.signIn', error);
      setMessage(t('pocSignInFailed'));
      return;
    }
    setPassword('');
    setInfo(readSessionInfo(data.session));
    try {
      // حساب تاني على نفس الجهاز؟ بيانات الحساب القديم تتشال قبل المزامنة.
      await prepareLocalUser(data.session.user.id);
      await connectSync();
      setMessage(t('syncOnline'));
    } catch {
      setMessage(t('syncProblem'));
    }
    await refresh();
  }

  async function signOut() {
    // خطة 8.5: الخروج متوقف لحد ما العمليات المعلقة تترفع.
    const pending = await readPendingUploadCount();
    // العدد المش معروف بيمنع الخروج: لو فيه عمليات معلّقة والخروج مشي، الطابور
    // بيتمسح وبيضيع بصمت. المخرج هو «المسح القسري» في تفاصيل المزامنة.
    const blocked = signOutBlockedMessage(normalSignOutDecision(pending), pending);
    if (blocked) {
      setMessage(blocked);
      return;
    }
    try {
      // signOut بيرجّع { error } ومش بيرمي استثناء — من غير الفحص ده بنعلن نجاح
      // والجلسة لسه قايمة على الجهاز.
      const { error } = (await supabase?.auth.signOut({ scope: 'local' })) ?? { error: null };
      if (error) throw error;
      // فصل ومسح: بيانات المزامنة تتشال من الجهاز، والعداد المحلي بيفضل (خطة 8.5).
      await disconnectAndClearSync({ clearLocal: false });
    } catch (error) {
      // مفيش رسالة نجاح إلا لما المسح ينجح فعلًا.
      logError('poc.signOut', error);
      setMessage(t('pocSignOutFailed'));
      return;
    }
    const failed = failedUploadCount();
    setInfo(EMPTY_SESSION);
    setPassword('');
    setNotes([]);
    setMessage(failed > 0 ? t('pocSignedOutWithFailed', { count: failed }) : t('pocSignedOut'));
    await refresh();
  }

  async function addNote() {
    const text = body.trim();
    if (!text) return;
    if (!info.userId || !info.shopId) {
      // الكتابة من غير جلسة أو من غير shop_id بتعمل صف مرفوض بيعلّق طابور الرفع.
      setMessage(t('pocNeedSignIn'));
      return;
    }
    try {
      await addNoteRow({
        id: crypto.randomUUID(),
        shopId: info.shopId,
        body: text,
        createdBy: info.userId,
        createdAt: new Date().toISOString(),
      });
    } catch (error) {
      logError('poc.addNote', error);
      setMessage(t('pocNoteFailed'));
      return;
    }
    setBody('');
    await refresh();
  }

  async function bumpCounter() {
    const next = counter + 1;
    await writeCounter({
      id: crypto.randomUUID(),
      deviceCode,
      businessDate: cairoBusinessDate(),
      seq: next,
    });
    setCounter(next);
  }

  /** الخطوة الأولى: تحذير بعدد الصفوف اللي هتتمسح، مش تنفيذ فوري. */
  function askClearLocal() {
    setConfirmClear(true);
  }

  async function clearLocal() {
    // خروج محلي كامل: الجلسة تتشال، بيانات الجهاز كلها تتمسح، والصفحة تعيد التحميل.
    const pending = await readPendingUploadCount();
    // نفس قاعدة الخروج العادي: العدد المش معروف بيمنع، و«المسح القسري» هو المخرج.
    const blocked = signOutBlockedMessage(normalSignOutDecision(pending), pending);
    if (blocked) {
      setMessage(blocked);
      return;
    }
    try {
      const { error } = (await supabase?.auth.signOut({ scope: 'local' })) ?? { error: null };
      if (error) throw error;
      await disconnectAndClearSync({ clearLocal: true });
    } catch (error) {
      logError('poc.clearLocal', error);
      setConfirmClear(false);
      setMessage(t('pocClearFailed'));
      return;
    }
    clearSyncLocalState();
    setInfo(EMPTY_SESSION);
    setPassword('');
    setNotes([]);
    setMessage(t('pocLocalCleared'));
    window.setTimeout(() => window.location.reload(), 800);
  }

  const composer = noteComposerState(info);

  if (!isSyncConfigured()) {
    return (
      <div className="page">
        <Banner tone="warning" title={t('pocTitle')}>
          {t('pocNeedConfig')}
        </Banner>
      </div>
    );
  }

  return (
    <div className="page">
      <section className="card">
        <h1 className="card__title">{t('pocTitle')}</h1>
        <p className="muted">{t('pocIntro')}</p>
        {message ? <p className="muted">{message}</p> : null}
      </section>

      <section className="card">
        <h2 className="card__title">{t('pocSignIn')}</h2>
        {info.email ? (
          <>
            <p className="muted">{t('pocSignedInAs', { name: info.email })}</p>
            <Button variant="secondary" onClick={() => void signOut()}>
              {t('pocSignOutButton')}
            </Button>
          </>
        ) : (
          <>
            <Field label={t('pocEmail')} value={email} onChange={setEmail} type="email" dir="ltr" />
            <Field
              label={t('pocPassword')}
              value={password}
              onChange={setPassword}
              type="password"
              dir="ltr"
            />
            <Button onClick={() => void signIn()}>{t('pocSignInButton')}</Button>
          </>
        )}
      </section>

      <NotesCard
        notes={notes}
        body={body}
        onBodyChange={setBody}
        onAdd={() => void addNote()}
        disabled={composer.disabled}
        hint={composer.hint}
      />

      <GateCard />

      <SyncDetails />

      <section className="card">
        <h2 className="card__title">{t('pocCounterTitle')}</h2>
        <p className="muted">{t('pocCounterHint')}</p>
        <p>
          {t('pocCounterValue')}: <strong className="numeric">{counter}</strong>
        </p>
        <div className="row">
          <Button onClick={() => void bumpCounter()}>{t('pocCounterBump')}</Button>
          {confirmClear ? (
            <>
              <Button variant="danger" onClick={() => void clearLocal()}>
                {t('pocClearConfirm')}
              </Button>
              <Button variant="ghost" onClick={() => setConfirmClear(false)}>
                {t('pocClearCancel')}
              </Button>
            </>
          ) : (
            <Button variant="secondary" onClick={askClearLocal}>
              {t('pocCounterClear')}
            </Button>
          )}
        </div>
        {confirmClear ? (
          <p className="field__error">
            {failedCount > 0
              ? t('pocClearWarnWithFailed', { count: failedCount })
              : t('pocClearWarn')}
          </p>
        ) : null}
      </section>
    </div>
  );
}

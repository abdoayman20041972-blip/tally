import { useEffect, useState } from 'react';
import { Button } from '../../ui/Button';
import { Field } from '../../ui/Field';
import { EmptyState } from '../../ui/EmptyState';
import { Banner } from '../../ui/Banner';
import { t } from '../../i18n/ar';
import { isSyncConfigured } from '../../infra/config';
import { supabase } from '../../data/supabase';
import { getDb } from '../../data/db';
import { SupabaseConnector } from '../../data/connector';
import { logError } from '../../infra/logger';
import { SyncDetails } from './SyncDetails';

interface Note {
  id: string;
  body: string;
  created_at: string;
}

const COUNTER_KEY = 'poc-device';

async function readCounter(): Promise<number> {
  const db = getDb();
  const rows = await db.getAll<{ last_seq: number }>(
    'SELECT last_seq FROM local_receipt_counter WHERE device_code = ?',
    [COUNTER_KEY],
  );
  return rows[0]?.last_seq ?? 0;
}

/** تجربة المرحلة 0: المزامنة الأوفلاين، بوابة الصلاحيات، وبقاء العداد (خطة 14). */
export function PocPage() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [session, setSession] = useState<string | null>(null);
  const [shopId, setShopId] = useState<string>('');
  const [notes, setNotes] = useState<Note[]>([]);
  const [body, setBody] = useState('');
  const [counter, setCounter] = useState(0);
  const [anonRows, setAnonRows] = useState<number | null>(null);
  const [memberRows, setMemberRows] = useState<number | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!isSyncConfigured()) return;
    void supabase?.auth.getSession().then(({ data }) => {
      setSession(data.session?.user.email ?? null);
      const meta = data.session?.user.app_metadata as { shop_id?: string } | undefined;
      setShopId(meta?.shop_id ?? '');
    });
    void refresh();
    const timer = window.setInterval(() => void refresh(), 2000);
    return () => window.clearInterval(timer);
  }, []);

  async function refresh() {
    try {
      const db = getDb();
      const rows = await db.getAll<Note>(
        'SELECT id, body, created_at FROM poc_notes ORDER BY created_at DESC LIMIT 50',
      );
      setNotes(rows);
      setCounter(await readCounter());
    } catch (error) {
      logError('poc.refresh', error);
    }
  }

  async function signIn() {
    if (!supabase) return;
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) {
      setMessage(error.message);
      return;
    }
    setSession(data.user?.email ?? null);
    const meta = data.user?.app_metadata as { shop_id?: string } | undefined;
    setShopId(meta?.shop_id ?? '');
    try {
      await getDb().connect(new SupabaseConnector());
      setMessage(t('syncOnline'));
    } catch (error) {
      logError('poc.connect', error);
      setMessage(t('syncProblem'));
    }
    await refresh();
  }

  async function addNote() {
    if (!body.trim()) return;
    const db = getDb();
    await db.execute(
      'INSERT INTO poc_notes (id, shop_id, body, created_by, created_at) VALUES (?, ?, ?, ?, ?)',
      [crypto.randomUUID(), shopId, body.trim(), session ?? 'anon', new Date().toISOString()],
    );
    setBody('');
    await refresh();
  }

  async function bumpCounter() {
    const next = counter + 1;
    const db = getDb();
    await db.execute('DELETE FROM local_receipt_counter WHERE device_code = ?', [COUNTER_KEY]);
    await db.execute(
      'INSERT INTO local_receipt_counter (id, device_code, business_date, last_seq) VALUES (?, ?, ?, ?)',
      [crypto.randomUUID(), COUNTER_KEY, new Date().toISOString().slice(0, 10), next],
    );
    setCounter(next);
  }

  async function clearLocal() {
    await getDb().disconnectAndClear({ clearLocal: false });
    setMessage(t('pocCounterClear'));
  }

  async function checkGate() {
    if (!supabase) return;
    const anon = await supabase.from('poc_notes').select('id', { count: 'exact', head: true });
    setAnonRows(anon.error ? -1 : (anon.count ?? 0));
    const member = await supabase.from('poc_notes').select('id', { count: 'exact', head: true });
    setMemberRows(member.error ? -1 : (member.count ?? 0));
  }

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
        {session ? (
          <>
            <p className="muted">{t('pocSignedInAs', { name: session })}</p>
            <Button
              variant="secondary"
              onClick={async () => {
                await supabase?.auth.signOut({ scope: 'local' });
                setSession(null);
              }}
            >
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

      <section className="card">
        <h2 className="card__title">{t('pocNoteTitle')}</h2>
        <Field
          label={t('pocNotePlaceholder')}
          value={body}
          onChange={setBody}
          placeholder={t('pocNotePlaceholder')}
        />
        <Button onClick={() => void addNote()}>{t('pocAddNote')}</Button>
        {notes.length === 0 ? (
          <EmptyState title={t('pocNotesEmpty')} />
        ) : (
          <ul className="list">
            {notes.map((note) => (
              <li className="list__row" key={note.id}>
                <span>{note.body}</span>
                <span className="muted numeric">{note.created_at.slice(11, 19)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="card">
        <h2 className="card__title">{t('pocGateTitle')}</h2>
        <p className="muted">{t('pocGateHint')}</p>
        <div className="row">
          <Button variant="secondary" onClick={() => void checkGate()}>
            {t('pocGateTitle')}
          </Button>
        </div>
        <p className="muted">
          {t('pocGateAnonymous')}: {anonRows === null ? '-' : anonRows} · {t('pocGateMember')}:{' '}
          {memberRows === null ? '-' : memberRows}
        </p>
      </section>

      <SyncDetails />

      <section className="card">
        <h2 className="card__title">{t('pocCounterTitle')}</h2>
        <p className="muted">{t('pocCounterHint')}</p>
        <p>
          {t('pocCounterValue')}: <strong className="numeric">{counter}</strong>
        </p>
        <div className="row">
          <Button onClick={() => void bumpCounter()}>{t('pocCounterBump')}</Button>
          <Button variant="secondary" onClick={() => void clearLocal()}>
            {t('pocCounterClear')}
          </Button>
        </div>
      </section>
    </div>
  );
}

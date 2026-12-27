/**
 * شاشة أخطاء الكاشيرين عند المالك (خطة المرحلة ٧، بند ٦).
 *
 * المالك بس (المسار محروس بـ`RequireOwner`، والسياسة على السيرفر بتحرس القراءة
 * كمان). بتقرا استعلام مباشر — مفيش جدول محلي ولا استريم — فبلا نت بتقول
 * «مش معروف دلوقتي» بدل ما تعرض قايمة قديمة كأنها حالية.
 */
import { useCallback, useEffect, useState } from 'react';
import { Button } from '../../ui/Button';
import { EmptyState } from '../../ui/EmptyState';
import { Loading } from '../../ui/Loading';
import { t } from '../../i18n/ar';
import {
  deleteReadClientErrors,
  listClientErrors,
  markClientErrorsRead,
  type ClientErrorRow,
} from '../../data/repos/client-errors';

type State =
  | { kind: 'loading' }
  | { kind: 'ok'; rows: ClientErrorRow[] }
  | { kind: 'offline' }
  | { kind: 'error' };

export function ClientErrorsPage() {
  const [state, setState] = useState<State>({ kind: 'loading' });
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    setState({ kind: 'loading' });
    const result = await listClientErrors();
    if (result.status === 'ok') setState({ kind: 'ok', rows: result.rows });
    else setState({ kind: result.status });
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function markAllRead() {
    if (state.kind !== 'ok') return;
    const unread = state.rows.filter((row) => !row.read_at).map((row) => row.id);
    if (unread.length === 0) return;
    setBusy(true);
    const updated = await markClientErrorsRead(unread);
    setBusy(false);
    if (updated === null) {
      setNotice(t('ceActionFailed'));
      return;
    }
    setNotice(t('ceMarkedRead', { count: updated }));
    await load();
  }

  async function removeRead() {
    setBusy(true);
    const removed = await deleteReadClientErrors();
    setBusy(false);
    if (removed === null) {
      setNotice(t('ceActionFailed'));
      return;
    }
    setNotice(t('ceDeleted', { count: removed }));
    await load();
  }

  return (
    <div className="page">
      <section className="card">
        <h1 className="card__title">{t('ceTitle')}</h1>
        <p className="muted">{t('ceIntro')}</p>
        {state.kind === 'ok' ? (
          <p className="muted">
            {t('ceCounts', {
              total: state.rows.length,
              unread: state.rows.filter((row) => !row.read_at).length,
            })}
          </p>
        ) : null}
        <div className="row">
          <Button variant="secondary" onClick={() => void load()} disabled={busy}>
            {t('ceRefresh')}
          </Button>
          {state.kind === 'ok' ? (
            <>
              <Button onClick={() => void markAllRead()} loading={busy}>
                {t('ceMarkRead')}
              </Button>
              <Button variant="danger" onClick={() => void removeRead()} loading={busy}>
                {t('ceDeleteRead')}
              </Button>
            </>
          ) : null}
        </div>
        {notice ? (
          <p className="tag" role="status">
            {notice}
          </p>
        ) : null}
      </section>

      {state.kind === 'loading' ? <Loading /> : null}

      {state.kind === 'offline' ? (
        <section className="card">
          <p className="tag tag--warning" role="alert">
            {t('ceOffline')}
          </p>
        </section>
      ) : null}

      {state.kind === 'error' ? (
        <section className="card">
          <p className="tag tag--warning" role="alert">
            {t('ceError')}
          </p>
        </section>
      ) : null}

      {state.kind === 'ok' && state.rows.length === 0 ? (
        <section className="card">
          <EmptyState title={t('ceEmpty')} />
        </section>
      ) : null}

      {state.kind === 'ok' && state.rows.length > 0 ? (
        <section className="card">
          <ul className="list">
            {state.rows.map((row) => (
              <li className="list__row list__row--wrap" key={row.id}>
                <div className="list__body">
                  <span>
                    <strong>{row.area ?? t('ceNoArea')}</strong> — {row.message ?? ''}
                  </span>
                  <span className="muted numeric">
                    {new Date(row.created_at).toLocaleString('en-GB')}
                    {row.device_code ? ` · ${row.device_code}` : ''}
                  </span>
                </div>
                {row.read_at ? (
                  <span className="chip">{t('ceRead')}</span>
                ) : (
                  <span className="chip chip--warning">{t('ceUnread')}</span>
                )}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}

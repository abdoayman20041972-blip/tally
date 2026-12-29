/**
 * عرض أخطاء الأجهزة (خطة المرحلة 7، بند 6) — المكوّن اللي بيرسم، من غير أي
 * قراءة من السيرفر. الصفحة (`ClientErrorsPage`) هي اللي بتحضر الحالة، والمعرض
 * البصري بيرسم نفس المكوّن ده ببيانات وهمية.
 */
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Button } from '../../ui/Button';
import { EmptyState } from '../../ui/EmptyState';
import { Loading } from '../../ui/Loading';
import { t } from '../../i18n/ar';
import type { ClientErrorRow } from '../../data/repos/client-errors';

export type ClientErrorsView =
  | { kind: 'loading' }
  | { kind: 'ok'; rows: ClientErrorRow[] }
  | { kind: 'offline' }
  | { kind: 'error' };

export interface ClientErrorsScreenProps {
  state: ClientErrorsView;
  busy: boolean;
  notice: string | null;
  onRefresh: () => void;
  onMarkRead: () => void;
  onDeleteRead: () => void;
}

export function ClientErrorsScreen({
  state,
  busy,
  notice,
  onRefresh,
  onMarkRead,
  onDeleteRead,
}: ClientErrorsScreenProps) {
  // «امسح المقروء» بيمسح كل المقروء مش المعروض بس، فبيتأكد الأول (مراجعة ميوز).
  const [confirmDelete, setConfirmDelete] = useState(false);
  return (
    <div className="page">
      <section className="card">
        <h1 className="card__title">{t('ceTitle')}</h1>
        <p className="muted">{t('ceIntro')}</p>
        <p className="muted">{t('ceLocalLogHint')}</p>
        {state.kind === 'ok' ? (
          <p className="muted">
            {t('ceCounts', {
              total: state.rows.length,
              unread: state.rows.filter((row) => !row.read_at).length,
            })}
          </p>
        ) : null}
        <div className="row">
          <Button variant="secondary" onClick={onRefresh} disabled={busy}>
            {t('ceRefresh')}
          </Button>
          {/* سجل الأخطاء المحلي اتضم هنا (29 ديسمبر): كان مدخل تنقل لكل دور. */}
          <Link className="btn btn--ghost btn--md" to="/logs">
            <span>{t('ceLocalLog')}</span>
          </Link>
          {state.kind === 'ok' ? (
            <>
              <Button onClick={onMarkRead} loading={busy}>
                {t('ceMarkRead')}
              </Button>
              {confirmDelete ? (
                <>
                  <Button
                    variant="danger"
                    loading={busy}
                    onClick={() => {
                      setConfirmDelete(false);
                      onDeleteRead();
                    }}
                  >
                    {t('ceDeleteConfirm')}
                  </Button>
                  <Button variant="ghost" onClick={() => setConfirmDelete(false)}>
                    {t('ceDeleteCancel')}
                  </Button>
                </>
              ) : (
                <Button variant="danger" onClick={() => setConfirmDelete(true)}>
                  {t('ceDeleteRead')}
                </Button>
              )}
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
                  {row.stack ? (
                    <details className="list__details">
                      <summary>{t('ceStack')}</summary>
                      <pre className="list__stack">{row.stack}</pre>
                    </details>
                  ) : null}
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

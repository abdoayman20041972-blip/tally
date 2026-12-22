/** صلاحيات الكاشير — للمالك بس (بند القبول د، خطة 7.4). */
import { useEffect, useState } from 'react';
import { Navigate } from 'react-router-dom';
import { t } from '../../i18n/ar';
import {
  listPermissions,
  setPermission,
  type PermissionRow,
} from '../../data/repos/cashier-permissions';
import { isOwner, lookupMyMembership } from '../../data/repos/membership';
import { permissionLabelKey } from './permission-text';

type Screen = 'checking' | 'denied' | 'ready';

export function PermissionsPage() {
  const [screen, setScreen] = useState<Screen>('checking');
  const [rows, setRows] = useState<PermissionRow[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    void (async () => {
      const lookup = await lookupMyMembership();
      if (!alive) return;
      if (lookup.status !== 'ok' || !isOwner(lookup.membership)) {
        setScreen('denied');
        return;
      }
      try {
        const list = await listPermissions();
        if (!alive) return;
        setRows(list);
        setScreen('ready');
      } catch {
        if (!alive) return;
        setError(t('permissionsLoadFailed'));
        setScreen('ready');
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  async function toggle(row: PermissionRow) {
    setError(null);
    setBusy(row.action);
    try {
      await setPermission(row.action, !row.allowed);
      setRows((prev) =>
        prev.map((item) =>
          item.action === row.action ? { ...item, allowed: !item.allowed } : item,
        ),
      );
    } catch {
      setError(t('permissionsSaveFailed'));
    } finally {
      setBusy(null);
    }
  }

  if (screen === 'denied') return <Navigate to="/" replace />;
  if (screen === 'checking') return <p className="muted">{t('permissionsLoading')}</p>;

  return (
    <div className="page">
      <section className="card">
        <h1 className="card__title">{t('permissionsTitle')}</h1>
        <p className="muted">{t('permissionsIntro')}</p>
        {error ? (
          <p className="tag tag--warning" role="alert">
            {error}
          </p>
        ) : null}
        <ul className="list">
          {rows.map((row) => (
            <li className="list__row" key={row.action}>
              <span>{t(permissionLabelKey(row.action))}</span>
              <button
                type="button"
                className={`btn btn--sm ${row.allowed ? 'btn--secondary' : 'btn--ghost'}`}
                aria-pressed={row.allowed}
                disabled={busy === row.action}
                onClick={() => void toggle(row)}
              >
                {row.allowed ? t('permissionAllowed') : t('permissionDenied')}
              </button>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

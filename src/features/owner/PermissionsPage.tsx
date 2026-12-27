/** صلاحيات الكاشير — للمالك بس (بند القبول د، خطة 7.4). */
import { useEffect, useState } from 'react';
import { Navigate } from 'react-router-dom';
import { t } from '../../i18n/ar';
import {
  listPermissions,
  setPermission,
  type PermissionRow,
} from '../../data/repos/cashier-permissions';
import {
  listMembersForLogAccess,
  setMemberLogAccess,
  type MemberLogAccessRow,
} from '../../data/repos/op-log';
import { isOwner, lookupMyMembership } from '../../data/repos/membership';
import { isOwnerOnlyPermission } from '../../domain/permissions';
import { permissionLabelKey } from './permission-text';

type Screen = 'checking' | 'denied' | 'ready';

export function PermissionsPage() {
  const [screen, setScreen] = useState<Screen>('checking');
  const [rows, setRows] = useState<PermissionRow[]>([]);
  const [members, setMembers] = useState<MemberLogAccessRow[]>([]);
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
        // المفاتيح الـ19 عامة على المحل، وصلاحية سجل العمليات لكل كاشير لوحده.
        const [list, cashiers] = await Promise.all([
          listPermissions(),
          listMembersForLogAccess(lookup.membership.shop_id),
        ]);
        if (!alive) return;
        setRows(list);
        setMembers(cashiers);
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

  async function toggleLogAccess(member: MemberLogAccessRow) {
    setError(null);
    setBusy(`log-${member.id}`);
    try {
      await setMemberLogAccess(member.id, !member.canViewAllLogs);
      setMembers((prev) =>
        prev.map((item) =>
          item.id === member.id ? { ...item, canViewAllLogs: !item.canViewAllLogs } : item,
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
          {rows.map((row) => {
            // مفاتيح مالك-بس (0034): السيرفر بيرفض أنواعها قبل ما يبص على
            // المفتاح، فالزر بيتقفل بدل ما يوعد بحاجة مش بتتنفذ.
            const ownerOnly = isOwnerOnlyPermission(row.action);
            return (
              <li className="list__row" key={row.action}>
                <span>
                  {t(permissionLabelKey(row.action))}
                  {ownerOnly ? <span className="muted">{t('permissionOwnerOnlyHint')}</span> : null}
                  {row.action === 'manage_products' ? (
                    <span className="muted">{t('permManageProductsHint')}</span>
                  ) : null}
                </span>
                <button
                  type="button"
                  className={`btn btn--sm ${row.allowed ? 'btn--secondary' : 'btn--ghost'}`}
                  aria-pressed={ownerOnly ? undefined : row.allowed}
                  disabled={ownerOnly || busy === row.action}
                  onClick={() => void toggle(row)}
                >
                  {ownerOnly
                    ? t('permissionOwnerOnly')
                    : row.allowed
                      ? t('permissionAllowed')
                      : t('permissionDenied')}
                </button>
              </li>
            );
          })}
        </ul>
      </section>

      {/* صلاحية سجل العمليات: لكل كاشير لوحده، مش مفتاح عام على المحل. */}
      <section className="card">
        <h2 className="card__title">{t('permissionsLogAccessTitle')}</h2>
        <p className="muted">{t('permissionsLogAccessHint')}</p>
        {/* النص اللي بيقول إن المنح بيفتح مبالغ المشتريات والمصروفات كمان — قرار
            عبده إن المنح شامل، ولازم يبان قبل ما يدوس (جولة موس، متوسط مانع-4). */}
        <p className="muted">{t('permissionLogAccessMoneyHint')}</p>
        {members.length === 0 ? (
          <p className="muted">{t('permissionsLogAccessEmpty')}</p>
        ) : (
          <ul className="list">
            {members.map((member) => {
              const allowed = member.canViewAllLogs;
              return (
                <li className="list__row" key={member.id}>
                  <span>{member.displayName}</span>
                  <button
                    type="button"
                    className={`btn btn--sm ${allowed ? 'btn--secondary' : 'btn--ghost'}`}
                    aria-pressed={allowed}
                    disabled={busy === `log-${member.id}`}
                    onClick={() => void toggleLogAccess(member)}
                  >
                    {allowed ? t('permissionAllowed') : t('permissionDenied')}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}

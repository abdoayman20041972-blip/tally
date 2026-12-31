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
import { PermissionsView } from './PermissionsView';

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
    <PermissionsView
      rows={rows}
      members={members}
      busy={busy}
      error={error}
      onToggle={(row) => void toggle(row)}
      onToggleLogAccess={(member) => void toggleLogAccess(member)}
    />
  );
}

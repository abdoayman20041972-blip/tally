/**
 * صلاحيات الدور الحالي في الواجهة: الدور من العضوية، والمفاتيح من
 * `cashier_permissions` في القاعدة المحلية (الاستريم بينزّل صفوف المحل بس).
 *
 * فشل القراءة ما بيفتحش شاشات: الحالة بتطلع `error`، والكاشير بيفضل ممنوع
 * لحد ما الصلاحيات توصل. المالك مش متأثر لأن المفاتيح مش بتحكم عليه.
 */
import { useCallback, useEffect, useState } from 'react';
import { listPermissions, watchPermissions } from '../../data/repos/cashier-permissions';
import { isOwner, lookupMyMembership, readLocalMembership } from '../../data/repos/membership';
import { canDo, type PermissionKey, type PermissionMap, type Role } from '../../domain/permissions';
import { useSession } from '../auth/useSession';

export type PermissionsStatus = 'loading' | 'ready' | 'error';

export interface PermissionsState {
  status: PermissionsStatus;
  role: Role | null;
  permissions: PermissionMap;
  can: (action: PermissionKey) => boolean;
  reload: () => void;
}

interface Loaded {
  status: PermissionsStatus;
  role: Role | null;
  permissions: PermissionMap;
}

const EMPTY: Loaded = { status: 'loading', role: null, permissions: {} };

/** قراءة المفاتيح، وفشلها بيتحوّل لـ`null` بدل ما يرمي جوه الـeffect. */
async function readPermissions(): Promise<PermissionMap | null> {
  try {
    const rows = await listPermissions();
    const map: PermissionMap = {};
    for (const row of rows) map[row.action] = row.allowed;
    return map;
  } catch {
    return null;
  }
}

export function usePermissions(): PermissionsState {
  const session = useSession();
  const [loaded, setLoaded] = useState<Loaded>(EMPTY);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let alive = true;
    void (async () => {
      // الصف المحلي الأول: أوفلاين مفيش سيرفر، والدور لازم يفضل معروف وإلا كل
      // شاشات المرحلة 2 تختفي (البندان 13 و14).
      const local = await readLocalMembership();
      const [membership, permissions] = await Promise.all([
        local
          ? Promise.resolve({ status: 'ok' as const, membership: local })
          : lookupMyMembership(),
        readPermissions(),
      ]);
      if (!alive) return;
      const role: Role | null =
        membership.status === 'ok' ? (isOwner(membership.membership) ? 'owner' : 'cashier') : null;
      setLoaded({
        status: membership.status === 'ok' && permissions !== null ? 'ready' : 'error',
        role,
        permissions: permissions ?? {},
      });
    })();
    return () => {
      alive = false;
    };
  }, [attempt, session]);

  // تغيّر في المزامنة = ممكن صلاحية اتقفلت أو اتفتحت. من غير المستمع ده،
  // إغلاق «أسعار اليوم» ما بيخفيش المدخل غير بعد إعادة تحميل (البندان 13 و14).
  useEffect(() => {
    return watchPermissions(() => setAttempt((current) => current + 1));
  }, []);

  const can = useCallback(
    (action: PermissionKey) => canDo(loaded.role, loaded.permissions, action),
    [loaded.role, loaded.permissions],
  );
  const reload = useCallback(() => setAttempt((current) => current + 1), []);

  return { ...loaded, can, reload };
}

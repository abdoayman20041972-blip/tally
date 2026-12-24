/**
 * حارس الشاشة حسب الصلاحية (بند 5 و6 و7).
 *
 * نفس مصدر التنقل (`usePermissions`): المالك بيدخل كل حاجة، والكاشير بيدخل
 * الشاشات اللي صلاحيتها مفتوحة. فشل قراءة الصلاحيات = ممنوع (fail-closed)،
 * واللي بيحاول يفتح الرابط بالكتابة بيترجع للرئيسية.
 */
import type { ReactNode } from 'react';
import { Navigate } from 'react-router-dom';
import { Loading } from '../../ui/Loading';
import { usePermissions } from './usePermissions';
import type { PermissionKey } from '../../domain/permissions';

export interface ScreenGateProps {
  children: ReactNode;
  /** شاشة مالك بس (الأصناف). */
  ownerOnly?: boolean;
  /** أو صلاحية معيّنة (أسعار اليوم بـdaily_prices). */
  permission?: PermissionKey;
}

export function ScreenGate({ children, ownerOnly = false, permission }: ScreenGateProps) {
  const permissions = usePermissions();
  if (permissions.status === 'loading') return <Loading rows={2} />;

  const allowed = ownerOnly
    ? permissions.role === 'owner'
    : permission
      ? permissions.can(permission)
      : true;
  if (!allowed) return <Navigate to="/" replace />;

  return <>{children}</>;
}

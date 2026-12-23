/**
 * شاشات بند 5 المؤقتة: المداخل موجودة في التنقل عشان الصلاحية والاختفاء يتجرّبوا
 * (بند 13 المؤجل)، والشاشة نفسها بتتبني في بند 6 (الأصناف) وبند 7 (الأسعار).
 * الحارس هنا مطابق للي بيحكم على المدخل، فالكاشير ما بيوصلش للشاشة حتى بالرابط.
 */
import { Link, Navigate } from 'react-router-dom';
import { EmptyState } from '../../ui/EmptyState';
import { Loading } from '../../ui/Loading';
import { t } from '../../i18n/ar';
import type { PermissionKey } from '../../domain/permissions';
import { usePermissions } from '../permissions/usePermissions';

export interface PendingScreenProps {
  title: string;
  /** الصلاحية اللي بتحكم في الشاشة (المالك دايمًا داخل). */
  permission?: PermissionKey;
  /** شاشة مالك بس. */
  ownerOnly?: boolean;
}

export function PendingScreen({ title, permission, ownerOnly = false }: PendingScreenProps) {
  const permissions = usePermissions();
  if (permissions.status === 'loading') return <Loading rows={2} />;

  const allowed = ownerOnly
    ? permissions.role === 'owner'
    : permission
      ? permissions.can(permission)
      : true;
  if (!allowed) return <Navigate to="/" replace />;

  return (
    <div className="page">
      <section className="card">
        <h1 className="card__title">{title}</h1>
        <EmptyState
          title={t('pendingTitle')}
          hint={t('pendingHint')}
          action={
            <Link className="link" to="/">
              {t('pendingBack')}
            </Link>
          }
        />
      </section>
    </div>
  );
}

/** مدخل «الأصناف» — للمالك بس (بند 6). */
export function ProductsPendingPage() {
  return <PendingScreen title={t('navProducts')} ownerOnly />;
}

/** مدخل «الأسعار» — حسب `daily_prices` (بند 7). */
export function PricesPendingPage() {
  return <PendingScreen title={t('navPrices')} permission="daily_prices" />;
}

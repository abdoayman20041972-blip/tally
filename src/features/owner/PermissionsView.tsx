/**
 * مصفوفة الصلاحيات كمكوّن عرض (خطة 7.4، بند القبول د): مفاتيح المحل الـ19
 * وصلاحية سجل العمليات لكل كاشير. الشاشة (`PermissionsPage`) بتقرا وبتكتب؛
 * المكوّن ده بيرسم بس، فالمعرض البصري بيرسمه ببيانات ثابتة.
 */
import { t } from '../../i18n/ar';
import { isOwnerOnlyPermission } from '../../domain/permissions';
import { permissionLabelKey } from './permission-text';
import type { PermissionRow } from '../../data/repos/cashier-permissions';
import type { MemberLogAccessRow } from '../../data/repos/op-log';

export interface PermissionsViewProps {
  rows: PermissionRow[];
  members: MemberLogAccessRow[];
  busy: string | null;
  error: string | null;
  onToggle: (row: PermissionRow) => void;
  onToggleLogAccess: (member: MemberLogAccessRow) => void;
}

export function PermissionsView({
  rows,
  members,
  busy,
  error,
  onToggle,
  onToggleLogAccess,
}: PermissionsViewProps) {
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
                  onClick={() => onToggle(row)}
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
                    onClick={() => onToggleLogAccess(member)}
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

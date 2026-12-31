/**
 * شاشة «المزيد» (قرار المستخدم، 30 ديسمبر 2026).
 *
 * الشريط السفلي أربع شاشات + «المزيد»، والضغط على «المزيد» بيفتح الشاشة دي
 * كاملة — مش قايمة منسدلة. الأقسام الأربعة ظاهرة كبنود واضحة بمسافات مريحة،
 * والضغط على قسم بيفتح عناصره تحته في نفس الشاشة.
 */
import { useState } from 'react';
import { NavLink } from 'react-router-dom';
import { NAV_GROUPS, visibleNavGroups, type NavGroupLink } from '../../app/nav-items';
import { usePermissions } from '../permissions/usePermissions';
import { useSession } from '../auth/useSession';
import { t } from '../../i18n/ar';

export interface MorePageProps {
  /** للمعرض بس: أقسام جاهزة بدل حساب الصلاحيات. */
  groupsOverride?: NavGroupLink[];
  /** للمعرض بس: تفتح قسم من غير كليك عشان اللقطة. */
  initialOpen?: string;
}

export function MorePage({ groupsOverride, initialOpen }: MorePageProps = {}) {
  const session = useSession();
  const permissions = usePermissions();
  const groups =
    groupsOverride ??
    visibleNavGroups(NAV_GROUPS, {
      signedIn: session === 'signed-in',
      role: permissions.role,
      permissions: permissions.permissions,
    });
  const [open, setOpen] = useState<string | null>(initialOpen ?? null);

  return (
    <div className="page">
      <header className="page__head">
        <h1 className="page__title">{t('navMore')}</h1>
      </header>

      <ul className="more">
        {groups.map((group) => {
          const isOpen = open === group.title;
          return (
            <li className="more__item" key={group.title}>
              <button
                type="button"
                className="more__head"
                aria-expanded={isOpen}
                data-open={isOpen ? 'true' : undefined}
                onClick={() => setOpen(isOpen ? null : group.title)}
              >
                <span className="more__title">{group.title}</span>
                <span className="more__caret" aria-hidden="true">
                  ▾
                </span>
              </button>

              {isOpen ? (
                <ul className="more__links">
                  {group.items.map((item) => (
                    <li key={item.to}>
                      <NavLink className="more__link" to={item.to} end={item.to === '/'}>
                        {item.label}
                      </NavLink>
                    </li>
                  ))}
                </ul>
              ) : null}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

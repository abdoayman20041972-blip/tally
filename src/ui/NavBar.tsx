import { useState } from 'react';
import { NavLink, useLocation } from 'react-router-dom';

export interface NavItem {
  to: string;
  label: string;
}

export interface NavGroup {
  title: string;
  items: NavItem[];
}

export interface NavBarProps {
  /** أربع مجموعات: الشريط السفلي أزرارها، والقايمة بتنسدل من كل زرار. */
  groups: NavGroup[];
  label: string;
}

/**
 * التنقل (30 ديسمبر): الشريط السفلي بقى أربع مجموعات، مش مداخل مسطّحة.
 *
 * الضغط على مجموعة بيفتح قايمتها **من نفس المكان** (accordion لفوق من الشريط)،
 * مش شيت بينزل من فوق. اختيار شاشة بيقفل القايمة ويروح للشاشة.
 * على 1280 كل المجموعات مفرودة في الشريط الجانبي زي ما هي.
 */
export function NavBar({ groups, label }: NavBarProps) {
  const [open, setOpen] = useState<string | null>(null);
  const location = useLocation();

  return (
    <nav className="navbar" aria-label={label}>
      {/* ---------- موبايل: أربع مجموعات + قايمة تنسدل ---------- */}
      <div className="navbar__mobile">
        <div className="navbar__row">
          {groups.map((group) => {
            const isOpen = open === group.title;
            const isCurrent = group.items.some((item) =>
              item.to === '/' ? location.pathname === '/' : location.pathname.startsWith(item.to),
            );
            return (
              // القايمة بتترسم جوه المجموعة نفسها، فبتنسدل من زرارها مش من
              // وسط الشاشة (ملاحظة المستخدم، 30 ديسمبر).
              <div className="navbar__group-wrap" key={group.title}>
                <button
                  type="button"
                  className="navbar__group"
                  data-open={isOpen ? 'true' : undefined}
                  data-current={isCurrent ? 'true' : undefined}
                  aria-expanded={isOpen}
                  onClick={() => setOpen(isOpen ? null : group.title)}
                >
                  <span className="navbar__group-label">{group.title}</span>
                  <span className="navbar__group-caret" aria-hidden="true">
                    ▾
                  </span>
                </button>

                {isOpen ? (
                  <div className="navbar__panel" role="group" aria-label={group.title}>
                    {group.items.map((item) => (
                      <NavLink
                        key={item.to}
                        className="navbar__panel-link"
                        to={item.to}
                        end={item.to === '/'}
                        onClick={() => setOpen(null)}
                      >
                        {item.label}
                      </NavLink>
                    ))}
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      </div>

      {/* ---------- لابتوب: كل الشاشات في الشريط الجانبي ---------- */}
      <div className="navbar__side">
        {groups.map((group) => (
          <div className="navbar__side-group" key={group.title}>
            <p className="navbar__side-title">{group.title}</p>
            {group.items.map((item) => (
              <NavLink key={item.to} className="navbar__link" to={item.to} end={item.to === '/'}>
                {item.label}
              </NavLink>
            ))}
          </div>
        ))}
      </div>
    </nav>
  );
}

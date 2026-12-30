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
        {open ? (
          <div className="navbar__panel" role="group" aria-label={open}>
            {groups
              .find((group) => group.title === open)
              ?.items.map((item) => (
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

        <div className="navbar__row">
          {groups.map((group) => {
            const isOpen = open === group.title;
            const isCurrent = group.items.some((item) =>
              item.to === '/' ? location.pathname === '/' : location.pathname.startsWith(item.to),
            );
            return (
              <button
                key={group.title}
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

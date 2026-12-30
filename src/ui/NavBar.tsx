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
  /** الأربعة الأساسية في الشريط السفلي. */
  primary: NavItem[];
  /** الباقي جوه «المزيد»، مقسّم أقسام. */
  groups: NavGroup[];
  label: string;
  moreLabel: string;
}

/**
 * التنقل (30 ديسمبر): خمس عناصر جنب بعض في الشريط السفلي — أربع شاشات أساسية
 * + «المزيد».
 *
 * «المزيد» مش قايمة منسدلة: بيودّي لشاشة «المزيد» الكاملة (`MorePage`) اللي
 * فيها الأقسام الأربعة. على 1280 كل الأقسام مفرودة في الشريط الجانبي.
 */
export function NavBar({ primary, groups, label, moreLabel }: NavBarProps) {
  const location = useLocation();

  return (
    <nav className="navbar" aria-label={label}>
      {/* ---------- موبايل: أربع شاشات + «المزيد» ---------- */}
      <div className="navbar__mobile">
        <div className="navbar__row">
          {primary.map((item) => (
            <NavLink key={item.to} className="navbar__item" to={item.to} end={item.to === '/'}>
              {item.label}
            </NavLink>
          ))}
          <NavLink
            className="navbar__item"
            to="/more"
            aria-current={location.pathname === '/more' ? 'page' : undefined}
          >
            {moreLabel}
          </NavLink>
        </div>
      </div>

      {/* ---------- لابتوب: كل الشاشات في الشريط الجانبي ---------- */}
      <div className="navbar__side">
        <div className="navbar__side-group">
          {primary.map((item) => (
            <NavLink key={item.to} className="navbar__link" to={item.to} end={item.to === '/'}>
              {item.label}
            </NavLink>
          ))}
        </div>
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

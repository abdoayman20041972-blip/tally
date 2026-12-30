import { useEffect, useRef, useState } from 'react';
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
  /** للمعرض بس: تفتح قايمة «المزيد» أو قسم جواها من غير كليك. */
  defaultMoreOpen?: boolean;
  defaultGroup?: string;
}

/**
 * التنقل (30 ديسمبر): خمس عناصر جنب بعض في الشريط السفلي — أربع شاشات
 * أساسية + «المزيد».
 *
 * «المزيد» بيفتح قايمة بعرض الشريط فوقه، فيها كل الباقي مقسّم بنفس الأقسام
 * (المبيعات/المخزون/التقارير/الإدارة). الضغط على قسم بيفتح عناصره جوه نفس
 * القايمة (accordion)، والقايمة بتقفل عند التنقل أو بـEscape.
 * على 1280 كل الأقسام مفرودة في الشريط الجانبي زي ما هي.
 */
export function NavBar({
  primary,
  groups,
  label,
  moreLabel,
  defaultMoreOpen = false,
  defaultGroup,
}: NavBarProps) {
  const [moreOpen, setMoreOpen] = useState(defaultMoreOpen);
  const [openGroup, setOpenGroup] = useState<string | null>(defaultGroup ?? null);
  const location = useLocation();

  // أي تنقل بيقفل القايمة — سواء من عناصرها أو من الشريط. أول رسم مش تنقل،
  // فبنعديه عشان الحالة الابتدائية بتاعة المعرض تفضل مفتوحة.
  const firstPath = useRef(location.pathname);
  useEffect(() => {
    if (firstPath.current === location.pathname) return;
    setMoreOpen(false);
    setOpenGroup(null);
  }, [location.pathname]);

  useEffect(() => {
    if (!moreOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMoreOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [moreOpen]);

  return (
    <nav className="navbar" aria-label={label}>
      {/* ---------- موبايل: أربع شاشات + «المزيد» ---------- */}
      <div className="navbar__mobile">
        {moreOpen ? (
          <div className="navbar__more-panel" id="navbar-more" role="group" aria-label={moreLabel}>
            {groups.map((group) => {
              const isOpen = openGroup === group.title;
              return (
                <div className="navbar__more-block" key={group.title}>
                  <button
                    type="button"
                    className="navbar__more-group"
                    aria-expanded={isOpen}
                    data-open={isOpen ? 'true' : undefined}
                    onClick={() => setOpenGroup(isOpen ? null : group.title)}
                  >
                    <span>{group.title}</span>
                    <span className="navbar__more-caret" aria-hidden="true">
                      ▾
                    </span>
                  </button>
                  {isOpen ? (
                    <div className="navbar__more-items">
                      {group.items.map((item) => (
                        <NavLink
                          key={item.to}
                          className="navbar__more-link"
                          to={item.to}
                          end={item.to === '/'}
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
        ) : null}

        <div className="navbar__row">
          {primary.map((item) => (
            <NavLink key={item.to} className="navbar__item" to={item.to} end={item.to === '/'}>
              {item.label}
            </NavLink>
          ))}
          <button
            type="button"
            className="navbar__item navbar__more-btn"
            aria-expanded={moreOpen}
            aria-controls="navbar-more"
            data-open={moreOpen ? 'true' : undefined}
            onClick={() => setMoreOpen((value) => !value)}
          >
            {moreLabel}
          </button>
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

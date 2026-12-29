import { useState } from 'react';
import { NavLink } from 'react-router-dom';
import { Sheet } from './Sheet';

export interface NavItem {
  to: string;
  label: string;
}

export interface NavGroup {
  title: string;
  items: NavItem[];
}

export interface NavBarProps {
  /** المداخل اللي بتظهر في الشريط السفلي على الموبايل (٤ + «المزيد»). */
  items: NavItem[];
  /** الباقي في أقسام: ورقة «المزيد» على الموبايل، والشريط الجانبي كامل على اللابتوب. */
  groups?: NavGroup[];
  label: string;
  moreLabel: string;
  /** المعرض البصري بيفتح الورقة على طول عشان تصوير «المزيد». */
  initialMoreOpen?: boolean;
}

/**
 * التنقل (خطة 9.1 و10.3): شريط سفلي على 390px، وشريط جانبي على 1280px.
 * على الموبايل الباقي بيتجمع في «المزيد» (ورقة سفلية بأقسام)، وعلى اللابتوب
 * بتظهر كلها مفرودة — عنصر واحد في الـDOM، والـCSS هو اللي بينقل الشكل.
 */
export function NavBar({ items, groups, label, moreLabel, initialMoreOpen }: NavBarProps) {
  const [moreOpen, setMoreOpen] = useState(initialMoreOpen ?? false);
  const sections = (groups ?? []).filter((group) => group.items.length > 0);
  const extra = sections.flatMap((group) => group.items);

  return (
    <nav className="navbar" aria-label={label}>
      {items.map((item) => (
        <NavLink key={item.to} className="navbar__link" to={item.to} end={item.to === '/'}>
          {item.label}
        </NavLink>
      ))}
      {extra.map((item) => (
        <NavLink key={item.to} className="navbar__link navbar__link--extra" to={item.to}>
          {item.label}
        </NavLink>
      ))}
      {extra.length > 0 ? (
        <button type="button" className="navbar__more" onClick={() => setMoreOpen(true)}>
          {moreLabel}
        </button>
      ) : null}
      <Sheet open={moreOpen} title={moreLabel} onClose={() => setMoreOpen(false)}>
        {sections.map((group) => (
          <section className="navbar__group" key={group.title}>
            <h3 className="navbar__group-title">{group.title}</h3>
            <ul className="list">
              {group.items.map((item) => (
                <li className="list__row" key={item.to}>
                  <NavLink
                    className="navbar__more-link"
                    to={item.to}
                    onClick={() => setMoreOpen(false)}
                  >
                    {item.label}
                  </NavLink>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </Sheet>
    </nav>
  );
}

import { useState } from 'react';
import { NavLink } from 'react-router-dom';
import { Sheet } from './Sheet';

export interface NavItem {
  to: string;
  label: string;
}

export interface NavBarProps {
  /** المداخل اللي بتظهر في الشريط السفلي على الموبايل. */
  items: NavItem[];
  /** الباقي: بيتحط في «المزيد» على الموبايل، وبيظهر كامل في الشريط الجانبي. */
  more?: NavItem[];
  label: string;
  moreLabel: string;
}

/**
 * التنقل (خطة 9.1 و10.3): شريط سفلي على 390px، وشريط جانبي على 1280px.
 * على الموبايل المداخل الزيادة بتتجمع في «المزيد» (ورقة سفلية)، وعلى اللابتوب
 * بتظهر كلها مفرودة — عنصر واحد في الـDOM، والـCSS هو اللي بينقل الشكل.
 */
export function NavBar({ items, more, label, moreLabel }: NavBarProps) {
  const [moreOpen, setMoreOpen] = useState(false);
  const extra = more ?? [];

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
        <ul className="list">
          {extra.map((item) => (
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
      </Sheet>
    </nav>
  );
}

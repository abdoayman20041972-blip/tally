import { NavLink } from 'react-router-dom';

export interface NavItem {
  to: string;
  label: string;
}

export interface NavGroup {
  title: string;
  items: NavItem[];
}

export interface NavBarProps {
  /** الشريط السفلي على الموبايل: 4 مداخل بس. */
  items: NavItem[];
  /** الباقي: الشريط الجانبي كامل على اللابتوب، وقايمة الهيدر على الموبايل. */
  groups?: NavGroup[];
  label: string;
}

/**
 * التنقل (خطة 9.1 و10.3): شريط سفلي على 390px، وشريط جانبي على 1280px.
 *
 * 29 ديسمبر: الشريط السفلي بقى 4 مداخل بس — «المزيد» طلع منه وبقى قايمة من
 * اسم المحل في الهيدر (`ui/MoreMenu`). على اللابتوب كل المداخل مفرودة في
 * الشريط الجانبي زي ما هي.
 */
export function NavBar({ items, groups, label }: NavBarProps) {
  const extra = (groups ?? []).flatMap((group) => group.items);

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
    </nav>
  );
}

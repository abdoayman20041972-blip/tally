import { useEffect, useId, useRef, useState } from 'react';
import { NavLink } from 'react-router-dom';

export interface MenuGroup {
  title: string;
  items: { to: string; label: string }[];
}

export interface MoreMenuProps {
  /** أقسام القايمة: بيع وتحصيل / مخزون ومشتريات / تقارير / إدارة. */
  groups: MenuGroup[];
  /** اسم التطبيق اللي بيبان في الهيدر. */
  title: string;
  /** السطر اللي تحت الاسم — جزء من زرار القايمة زي ما هو. */
  subtitle: string;
  /** المعرض البصري بيفتح القايمة على طول عشان تتفحص وتتصور. */
  initialOpen?: boolean;
}

/**
 * قايمة «المزيد» من اسم المحل في الهيدر (29 ديسمبر).
 *
 * الشريط السفلي بقى 4 مداخل بس (الرئيسية، البيع، الفواتير، العملاء)، وكل شاشة
 * تانية بتوصل من هنا: دوس على اسم المحل في الهيدر فتفتح القايمة نازلة منه،
 * بنفس الأقسام الأربعة (بيع وتحصيل / مخزون ومشتريات / تقارير / إدارة).
 *
 * القايمة جوه الهيدر، والهيدر في طبقة أعلى من شريط التنقل وشريط إتمام البيع
 * (`ui-kit.css` — سلّم الطبقات)، فالقايمة بتغطي الشاشة كلها وهي مفتوحة.
 * الإغلاق: نفس الزرار، أو الضغط بره، أو Escape.
 */
export function MoreMenu({ groups, title, subtitle, initialOpen }: MoreMenuProps) {
  const [open, setOpen] = useState(initialOpen ?? false);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const sections = groups.filter((group) => group.items.length > 0);
  const id = useId();

  useEffect(() => {
    if (!open) return;
    panelRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open]);

  if (sections.length === 0) {
    // لسه في مرحلة التحقق من الجلسة/الصلاحيات: الاسم بيتعرض زي ما هو من غير
    // زرار، عشان الهيدر ما يتنقلش وهو بيحمّل.
    return (
      <span className="shell__brand">
        <img className="shell__logo" src="/icons/favicon.svg" alt="" width={32} height={32} />
        <span className="shell__brand-name">{title}</span>
        <span className="shell__phase">{subtitle}</span>
      </span>
    );
  }

  return (
    <div className="shell__brand-wrap">
      <button
        type="button"
        className="shell__brand shell__brand--menu"
        onClick={() => setOpen((current) => !current)}
        aria-haspopup="true"
        aria-expanded={open}
        aria-controls={id}
        aria-label={`${title} — ${subtitle}`}
      >
        <img className="shell__logo" src="/icons/favicon.svg" alt="" width={32} height={32} />
        <span className="shell__brand-name">{title}</span>
        <span className="shell__phase">{subtitle}</span>
        <span className="shell__menu-chevron" aria-hidden="true">
          ▾
        </span>
      </button>
      {open ? (
        <>
          <button
            type="button"
            className="menu__backdrop"
            aria-label={title}
            tabIndex={-1}
            onClick={() => setOpen(false)}
          />
          <div
            className="menu"
            id={id}
            ref={panelRef}
            tabIndex={-1}
            role="group"
            aria-label={title}
          >
            {sections.map((group) => (
              <section className="navbar__group" key={group.title}>
                <h3 className="navbar__group-title">{group.title}</h3>
                <ul className="list">
                  {group.items.map((item) => (
                    <li className="list__row" key={item.to}>
                      <NavLink
                        className="navbar__more-link"
                        to={item.to}
                        onClick={() => setOpen(false)}
                      >
                        {item.label}
                      </NavLink>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        </>
      ) : null}
    </div>
  );
}

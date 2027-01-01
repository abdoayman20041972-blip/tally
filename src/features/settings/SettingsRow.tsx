/**
 * صف إعدادات مضغوط (طلب المستخدم، 1 يناير 2027): عنوان + قيمة/ملخص + سهم،
 * والأفعال الخطيرة آخر القسم مفصولة. أي إعداد محتاج إدخال بيفتح ورقة.
 */
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';

export interface SettingsRowProps {
  title: string;
  /** ملخص قصير على الشمال — مش شرح تحت العنوان. */
  value?: string;
  /** تنقّل لصفحة. */
  to?: string;
  /** فعل بيفتح ورقة أو حوار. */
  onClick?: () => void;
  /** فعل جاهز (زر) بدل السهم. */
  action?: ReactNode;
  danger?: boolean;
}

export function SettingsRow({
  title,
  value,
  to,
  onClick,
  action,
  danger = false,
}: SettingsRowProps) {
  const body = (
    <>
      <span className="settings-row__title">{title}</span>
      {value ? <span className="settings-row__value">{value}</span> : null}
      {action ??
        (to || onClick ? (
          <span className="settings-row__chevron" aria-hidden="true">
            ‹
          </span>
        ) : null)}
    </>
  );

  if (to) {
    return (
      <Link className={`settings-row${danger ? ' settings-row--danger' : ''}`} to={to}>
        {body}
      </Link>
    );
  }
  if (onClick) {
    return (
      <button
        type="button"
        className={`settings-row${danger ? ' settings-row--danger' : ''}`}
        onClick={onClick}
      >
        {body}
      </button>
    );
  }
  return <div className="settings-row settings-row--static">{body}</div>;
}

export interface SettingsGroupProps {
  /** عنوان مجموعة اختياري (زي «الخطر»). */
  label?: string;
  children: ReactNode;
}

export function SettingsGroup({ label, children }: SettingsGroupProps) {
  return (
    <div className="settings-group">
      {label ? <p className="settings-group__label">{label}</p> : null}
      <div className="settings-group__rows">{children}</div>
    </div>
  );
}

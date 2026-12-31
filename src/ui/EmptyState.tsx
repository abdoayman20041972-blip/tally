import type { ReactNode } from 'react';

export interface EmptyStateProps {
  title: string;
  hint?: string;
  action?: ReactNode;
}

/**
 * الحالة الفاضية (خطة 9.5، مبسّطة 30 ديسمبر): أيقونة + عنوان + إجراء.
 *
 * الجملة التوضيحية تحت العنوان اتشالت بقرار المستخدم: «العنوان والزر يكفوا».
 * الخاصية `hint` سايبة في النوع عشان نداءاتها القديمة ما تتكسرش، ومش بتترسم.
 */
export function EmptyState({ title, action }: EmptyStateProps) {
  return (
    <div className="empty-state">
      <svg className="empty-state__icon" viewBox="0 0 48 48" aria-hidden="true" focusable="false">
        <rect x="6" y="10" width="36" height="28" rx="6" className="empty-state__frame" />
        <path d="M14 24h20" className="empty-state__line" />
      </svg>
      <p className="empty-state__title">{title}</p>
      {action}
    </div>
  );
}

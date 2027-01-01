/**
 * زر الرجوع الوحيد في التطبيق (بند 10، طلب المستخدم 1 يناير 2027:
 * «أزرار الرجوع شكلها مضايق»).
 *
 * زر واحد بنفس الحجم والشكل في كل الشاشات: مربع 48px، سهم لليمين (اتجاه
 * الرجوع في واجهة عربية)، وإطار خفيف بدل النص الملوّن اللي كان في الفواتير
 * والزر الرمادي اللي كان في تعديل الفاتورة.
 *
 * الرجوع بيستخدم تاريخ التنقّل لما يكون فيه صفحة قبلها، ويرجع للمسار الأب لو
 * المستخدم فتح الشاشة من رابط مباشر — الرجوع بالسالب في الحالة دي كان بيقفل
 * التطبيق بدل ما يرجع لشاشة.
 */
import { useLocation, useNavigate } from 'react-router-dom';
import { t } from '../i18n/ar';

export interface BackButtonProps {
  /** المسار الأب لو مفيش صفحة قبلها في تاريخ التنقّل. */
  fallback?: string | null;
  /** رجوع جوه الشاشة نفسها (تفاصيل الفاتورة): مش تنقّل بين مسارات. */
  onBack?: () => void;
}

export function BackButton({ fallback = null, onBack }: BackButtonProps) {
  const navigate = useNavigate();
  const location = useLocation();
  // `key === 'default'` معناها أول تحميل للتطبيق: مفيش صفحة قبلها.
  const canGoBack = location.key !== 'default';
  if (!onBack && !canGoBack && !fallback) return null;
  const label = t('backAction');

  return (
    <button
      type="button"
      className="back-btn"
      aria-label={label}
      title={label}
      onClick={() => {
        if (onBack) {
          onBack();
          return;
        }
        if (canGoBack) {
          navigate(-1);
          return;
        }
        if (fallback) navigate(fallback);
      }}
    >
      {/* السهم بيشاور لليمين: في RTL ده اتجاه «الرجوع». */}
      <svg className="back-btn__icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
        <path
          d="M9 5l7 7-7 7"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </button>
  );
}

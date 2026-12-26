/**
 * قايمة المراجعة: بطاقة لكل عملية معلّقة، أو الحالة الفاضية.
 *
 * مكوّن عرض بس — الشاشة بتجيب البيانات وبتنفّذ القرار، والمعرض بيرسم نفس
 * المكوّن ببيانات تجريبية عشان الإثبات البصري (390px و1280px في الثيمين).
 */
import { EmptyState } from '../../ui/EmptyState';
import { t } from '../../i18n/ar';
import type { ReviewItem } from '../../domain/review-ops';
import { ReviewCard } from './ReviewCard';

export interface ReviewListProps {
  items: ReviewItem[];
  customerNames?: Record<string, string>;
  busyOpId?: string | null;
  onApprove: (item: ReviewItem) => void;
  onReject: (item: ReviewItem) => void;
  /** «إعادة تأسيس الأساس» على بطاقة stale (بند 7). */
  onResetBase?: (item: ReviewItem) => void;
  /** تاب «محسومة»: مفيش أزرار قرار. */
  decided?: boolean;
}

export function ReviewList({
  items,
  busyOpId = null,
  onApprove,
  onReject,
  onResetBase,
  decided = false,
  customerNames,
}: ReviewListProps) {
  if (items.length === 0) {
    return <EmptyState title={t('reviewEmptyTitle')} hint={t('reviewEmptyHint')} />;
  }

  return (
    <>
      {items.map((item) => (
        <ReviewCard
          key={item.opId}
          item={item}
          busy={busyOpId === item.opId}
          onApprove={() => onApprove(item)}
          onReject={() => onReject(item)}
          {...(onResetBase ? { onResetBase: () => onResetBase(item) } : {})}
          decided={decided}
          {...(customerNames ? { customerNames } : {})}
        />
      ))}
    </>
  );
}

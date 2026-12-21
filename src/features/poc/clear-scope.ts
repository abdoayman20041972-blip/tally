/**
 * نص تحذير «المسح القسري». بيقول بالظبط إيه اللي هيتشال وإيه اللي هيفضل،
 * وبيجمع العدد الحقيقي (معلّق + فشل رفعه). العدد المش معروف بيتكتب
 * «عدد غير معروف» بدل ما يتحول صفر ويطمّن المستخدم غلط.
 */
import { t } from '../../i18n/ar';

export interface ClearScope {
  /** عدد العمليات المستنية الرفع، أو null لو القراءة فشلت. */
  pending: number | null;
  /** عدد اللي في قايمة «فشل رفعه» — دي كمان هتتمسح. */
  failed: number;
}

export function clearWarning(scope: ClearScope): string {
  if (scope.pending === null) return t('forceClearWarnUnknownCount');
  const total = scope.pending + scope.failed;
  return total > 0 ? t('forceClearWarnPending', { count: total }) : t('forceClearWarn');
}

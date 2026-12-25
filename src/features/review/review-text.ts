/**
 * نص الشاشة العربي لبطاقة المراجعة: اسم النوع، وسبب المراجعة.
 *
 * أكواد الرفض اللي بترجع من السيرفر ليها قاموس واحد في `data/admin-ops.ts`،
 * وحالات المراجعة نفسها (`member_inactive`، `server_error`، أخطاء القرار) ليها
 * قاموس هنا. أي كود مش معروف بياخد نص عام بدل ما يطلع خام على الشاشة.
 */
import { t, type Messages } from '../../i18n/ar';
import { rejectionKey } from '../../data/admin-ops';
import { REVIEW_REASON_KEYS, kindKey } from '../../domain/review-ops';

export function kindLabel(kind: string): string {
  return t(kindKey(kind) as keyof Messages);
}

export function reasonLabel(reason: string): string {
  const key = REVIEW_REASON_KEYS[reason] ?? rejectionKey(reason);
  return t(key as keyof Messages);
}

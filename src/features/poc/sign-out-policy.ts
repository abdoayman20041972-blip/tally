/**
 * سياسة الخروج: هل نمنع المستخدم من الخروج بسبب عمليات لسه ما اترفعتش؟
 *
 * عدّاد المعلّق ممكن يرجع `null` (فشل قراءة الطابور). في الخروج العادي ده
 * **مانع** مش سبب للمرور: لو فيه عمليات معلّقة فعلاً والخروج مشي، بيانات
 * المزامنة والطابور بيتمسحوا والمستخدم يشوف «خرجت» — ضياع صامت.
 * المخرج هو «المسح القسري» في تفاصيل المزامنة، وهو ما بيتقفلش أبداً.
 */
import { t } from '../../i18n/ar';

export type SignOutDecision = 'proceed' | 'blocked' | 'blocked-unknown';

export function normalSignOutDecision(pending: number | null): SignOutDecision {
  if (pending === null) return 'blocked-unknown';
  return pending > 0 ? 'blocked' : 'proceed';
}

/** رسالة المنع، أو null لو الخروج ماشي. عشان المنطق والنص يفضلوا في مكان واحد. */
export function signOutBlockedMessage(
  decision: SignOutDecision,
  pending: number | null,
): string | null {
  if (decision === 'proceed') return null;
  return decision === 'blocked-unknown'
    ? t('pocSignOutUnknown')
    : t('pocSignOutBlocked', { count: pending ?? 0 });
}

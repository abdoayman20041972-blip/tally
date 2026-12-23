/**
 * قرار بوابة المالك (مراجعة 23 ديسمبر): أدوات المالك — صفحة تجربة المزامنة
 * ومسح بيانات الجهاز — ما تفتحش للكاشير.
 *
 * فشل الفحص مش «مش مالك»: التطبيق أوفلاين أولاً، وقرار الخروج بسبب الشبكة
 * كان بيطرد المالك من شاشته (نفس عيب الحسابات).
 */
import { isOwner, type MembershipLookup } from '../../data/repos/membership';

export type OwnerGate = 'checking' | 'owner' | 'denied' | 'error';

export function ownerGate(lookup: MembershipLookup | null): OwnerGate {
  if (!lookup) return 'checking';
  if (lookup.status === 'error') return 'error';
  if (lookup.status === 'ok' && isOwner(lookup.membership)) return 'owner';
  return 'denied';
}

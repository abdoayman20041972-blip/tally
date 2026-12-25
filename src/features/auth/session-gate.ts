/** قرار بوابة الجلسة من نتيجة فحص العضوية (مراجعة 9، بند 2.3). */
import type { MembershipLookup } from '../../data/repos/membership';
import { membershipState } from '../../domain/auth';

/**
 * - `ok`: عضوية سليمة — المحتوى بيتفتح.
 * - `blocked`: مفيش صف، أو الصف موقوف/مشال — خروج قبل أي محتوى.
 * - `offline`: الفحص نفسه فشل — كمّل محليًا (تطبيق offline-first)، فرع صريح لوحده.
 */
export type SessionGate = 'ok' | 'blocked' | 'offline';

export function decideSessionGate(lookup: MembershipLookup): SessionGate {
  if (lookup.status === 'error') return 'offline';
  if (lookup.status === 'none' || lookup.status === 'duplicate') return 'blocked';
  return membershipState(lookup.membership.active, lookup.membership.removed_at) === 'ok'
    ? 'ok'
    : 'blocked';
}

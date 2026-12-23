/**
 * قواعد الدخول (المرحلة 1، بند 5) — دوال نقية عشان تتختبر من غير شبكة.
 */
export type MembershipState = 'ok' | 'disabled' | 'removed' | 'duplicate';

export function validateEmail(value: string): boolean {
  const email = value.trim();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

/** رسالة الخطأ بالعربي بدل نص Supabase الخام. */
export type SignInErrorKind = 'credentials' | 'network' | 'rate-limit' | 'unknown';

export function classifySignInError(error: unknown): SignInErrorKind {
  const text =
    error instanceof Error
      ? `${error.name} ${error.message}`
      : typeof error === 'string'
        ? error
        : '';
  if (/invalid login credentials|invalid_grant|user not found/i.test(text)) return 'credentials';
  if (/fetch|network|timeout|offline/i.test(text)) return 'network';
  if (/rate limit|too many/i.test(text)) return 'rate-limit';
  return 'unknown';
}

/** حالة العضوية: موقوف أو مشال = ممنوع يدخل، والرسالة بتفرق بينهم. */
export function membershipState(active: boolean, removedAt: string | null): MembershipState {
  if (removedAt) return 'removed';
  return active ? 'ok' : 'disabled';
}

/** هل الجلسة انتهت؟ (401/فشل refresh) — مش خروج، والمسح المحلي ما بيحصلش. */
export function isSessionExpired(error: unknown): boolean {
  const text =
    error instanceof Error
      ? `${error.name} ${error.message}`
      : typeof error === 'string'
        ? error
        : '';
  return /401|jwt expired|invalid claim|refresh.?token|session.?expired/i.test(text);
}

/** حقول العضوية اللي بتحدد «مالك نشط» — نفس شرط callerIsOwner في Edge Function. */
export interface MembershipFlags {
  role: 'owner' | 'cashier';
  active: boolean;
  removed_at: string | null;
}

/** مالك نشط = owner + active + مش مشال. أي حالة تانية = مش مالك. */
export function isOwnerMembership(membership: MembershipFlags | null): boolean {
  if (!membership) return false;
  return membership.role === 'owner' && membership.active && membership.removed_at === null;
}

/**
 * الخروج من الحساب — مسار واحد لكل الحالات (مراجعة موحّدة، حرج-6).
 *
 * قبل كده كان في مسارين: خروج عادي في `/poc` بيحرس الطابور المعلّق، وخروج
 * «موقوف» في حارس المسارات بينادي `auth.signOut` على طول — من غير رفع المعلّق
 * ولا مسح بيانات SQLite. هنا بقى المسار واحد، والفرق الوحيد هو `clearLocal`.
 */
import { supabase } from '../data/supabase';
import { readPendingUploadCount } from '../data/repos/sync-status';
import { disconnectAndClearSync } from '../data/sync';
import { normalSignOutDecision, signOutBlockedMessage } from '../features/poc/sign-out-policy';
import { refreshPin } from '../features/pin/gate-store';
import { logError } from '../infra/logger';

export type SignOutOutcome =
  { status: 'ok' } | { status: 'blocked'; message: string } | { status: 'failed' };

async function localSignOut(): Promise<boolean> {
  try {
    // signOut بيرجّع { error } ومش بيرمي — من غير الفحص بنعلن نجاح والجلسة قايمة.
    const { error } = (await supabase?.auth.signOut({ scope: 'local' })) ?? { error: null };
    if (error) throw error;
    return true;
  } catch (error) {
    logError('auth.signOut', error);
    return false;
  }
}

/** الخروج العادي: بيتوقف لو فيه عمليات معلّقة أو العدد مش معروف (خطة 8.5). */
export async function signOutGuarded(): Promise<SignOutOutcome> {
  const pending = await readPendingUploadCount();
  const message = signOutBlockedMessage(normalSignOutDecision(pending), pending);
  if (message) return { status: 'blocked', message };
  try {
    // فصل ومسح: بيانات المزامنة تتشال من الجهاز، والعداد المحلي بيفضل.
    await disconnectAndClearSync({ clearLocal: false });
  } catch (error) {
    logError('auth.signOut', error);
    return { status: 'failed' };
  }
  if (!(await localSignOut())) return { status: 'failed' };
  refreshPin();
  return { status: 'ok' };
}

/**
 * حساب موقوف أو مشال: مفيش معنى لحارس المعلّق (العمليات دي بتروح `review_queue`
 * على السيرفر)، والبيانات المحلية بتتمسح — الحساب مش هيقدر يفتح التطبيق تاني.
 */
export async function leaveBlockedAccount(): Promise<void> {
  try {
    await disconnectAndClearSync({ clearLocal: true });
  } catch (error) {
    logError('auth.leaveBlocked', error);
  }
  await localSignOut();
  refreshPin();
}

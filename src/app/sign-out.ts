/**
 * الخروج من الحساب — مسار واحد لكل الحالات (مراجعة موحّدة، حرج-6).
 *
 * قبل كده كان في مسارين: خروج عادي في `/poc` بيحرس الطابور المعلّق، وخروج
 * «موقوف» في حارس المسارات بينادي `auth.signOut` على طول — من غير رفع المعلّق
 * ولا مسح بيانات SQLite. هنا بقى المسار واحد، والفرق الوحيد هو `clearLocal`.
 */
import { supabase } from '../data/supabase';
import { readPendingUploadCount } from '../data/repos/sync-status';
import { connectSync, disconnectAndClearSync } from '../data/sync';
import { normalSignOutDecision, signOutBlockedMessage } from '../features/poc/sign-out-policy';
import { refreshPin } from '../features/pin/gate-store';
import { logError } from '../infra/logger';
import { invalidateMyMembership } from '../data/repos/membership';
import { listFailedUploads, restoreFailedUploads } from '../data/failed-uploads';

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
  // الكاش بيتلغى بعد نجاح الخروج: الحساب الجاي ما يشوفش نتيجة اللي قبله.
  invalidateMyMembership();
  refreshPin();
  return { status: 'ok' };
}

/**
 * حساب موقوف أو مشال: مفيش معنى لحارس المعلّق (العمليات دي بتروح `review_queue`
 * على السيرفر)، والبيانات المحلية بتتمسح — الحساب مش هيقدر يفتح التطبيق تاني.
 */
export async function leaveBlockedAccount(): Promise<void> {
  // «فشل رفعه» سجل الشغل اللي اترفض فعلاً، ولازم يفضل على الجهاز بعد المسح
  // المحلي: الحساب بيتشال، والصفوف دي مش هتترفع تاني لوحدها (قرار عبده، بند 20).
  const refused = listFailedUploads();
  // محاولة رفع واحدة قبل المسح: عمليات الحساب الموقوف بتروح `review_queue`،
  // ومسحها من غير محاولة = ضياع صامت لشغل أوفلاين (مراجعة 12، حرج-6 مقابل عالي-3).
  const pending = await readPendingUploadCount();
  if (pending === null || pending > 0) {
    try {
      await connectSync();
      // مهلة قصيرة تسمح للطابور يرفع اللي عليه قبل الفصل.
      await new Promise((resolve) => setTimeout(resolve, 3000));
    } catch (error) {
      logError('auth.leaveBlocked.flush', error);
    }
    const left = await readPendingUploadCount();
    if (left && left > 0) logError('auth.leaveBlocked.pending', new Error(`pending:${left}`));
  }
  try {
    await disconnectAndClearSync({ clearLocal: true });
  } catch (error) {
    // الفصل أو المسح فشل: بنخرج برضه، بس بنسجل — الحارس مش هيفضل يلف في حلقة
    // لأن الجلسة بتتشال في `localSignOut` تحت.
    logError('auth.leaveBlocked', error);
  }
  // القايمة بترجع بعد المسح: حتى لو المسح شال بيانات الجهاز كلها، اللي اترفض يفضل.
  restoreFailedUploads(refused);
  await localSignOut();
  invalidateMyMembership();
  refreshPin();
}

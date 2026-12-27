/**
 * عمليات الدخول (المرحلة 1، بند 5): دخول بالإيميل والباسورد + فحص العضوية.
 * مفيش كود عرض هنا — الشاشة بتستدعي الدالة وبتعرض النتيجة.
 */
import { supabase } from '../data/supabase';
import {
  invalidateMyMembership,
  lookupMyMembership,
  MEMBERSHIP_WATCHDOG_MS,
  type MembershipLookup,
} from '../data/repos/membership';
import { withTimeout } from '../infra/with-timeout';
import { clearPinIfSameUser } from '../data/repos/pin';
import { prepareLocalUser } from '../data/sync';
import { refreshPin } from '../features/pin/gate-store';
import { logError } from '../infra/logger';
import {
  classifySignInError,
  membershipState,
  type MembershipState,
  type SignInErrorKind,
} from '../domain/auth';

export type SignInResult =
  | { status: 'ok' }
  | { status: 'blocked'; membership: MembershipState }
  /** التبديل ما تمّش: الطابور ما اتحفظش، فما ينفعش نمسح ولا نفتح حساب جديد. */
  | { status: 'switch_failed' }
  | { status: 'error'; kind: SignInErrorKind };

export async function signIn(email: string, password: string): Promise<SignInResult> {
  if (!supabase) return { status: 'error', kind: 'unknown' };

  const { error } = await supabase.auth.signInWithPassword({
    email: email.trim(),
    password,
  });
  if (error) return { status: 'error', kind: classifySignInError(error) };

  // كاش العضوية بيتلغى قبل أي فحص في الدخول: من غير كده حساب تاني على نفس
  // الجهاز كان ياخد نتيجة الحساب السابق لمدة الكاش (مراجعة 17).
  invalidateMyMembership();
  // صف العضوية: RLS بتسمح للمستخدم يقرا صفه بس. فشل الفحص أو غياب الصف
  // معناهم مفيش جلسة عايشة (مراجعة 9، 2.3) — زي فرع الموقوف بالظبط.
  // وعد مرفوض أو مهلة = فحص فشل، زي ما الاستعلام نفسه فشل بالظبط: من غير كده
  // الاستثناء بيطلع من signIn والشاشة ما بتقولش حاجة.
  let lookup: MembershipLookup;
  try {
    lookup = await withTimeout(lookupMyMembership(), MEMBERSHIP_WATCHDOG_MS, 'signin_gate');
  } catch {
    lookup = { status: 'error' };
  }
  if (lookup.status === 'error') {
    logError('auth.membership', new Error('membership_lookup_failed'));
    await supabase.auth.signOut({ scope: 'local' });
    return { status: 'error', kind: 'unknown' };
  }
  if (lookup.status === 'none' || lookup.status === 'duplicate') {
    await supabase.auth.signOut({ scope: 'local' });
    // «مفيش صف» و«صفوف في أكتر من محل» حالتين مختلفتين عن «اتشال»: لكل واحدة
    // رسالتها، عشان أي فشل في شكل الاستعلام ما يلبسش تاني نص «مشاله المالك».
    return {
      status: 'blocked',
      membership: lookup.status === 'duplicate' ? 'duplicate' : 'removed',
    };
  }

  const row = lookup.membership;
  const state = membershipState(row.active, row.removed_at);
  // مسح الـPIN بعد التأكد من العضوية، مش قبلها (مراجعة 8، 2.3).
  if (state === 'ok') {
    const userId = await currentUserId();
    // مسح الـPIN لازم يوصل للمتجر في الذاكرة كمان، مش `localStorage` بس
    // (مراجعة هليوم، حرج-2): من غير كده الجهاز يفضل مقفول بالـPIN المنسي.
    if (userId && clearPinIfSameUser(userId)) refreshPin();
    // بيانات الحساب السابق تتمسح قبل ما الشاشة تتفتح، مش بعدها (مراجعة 12).
    if (userId) {
      try {
        await prepareLocalUser(userId);
      } catch (error) {
        // ابتلاع الخطأ كان بيسيب بيانات الحساب السابق مقروءة للحساب الجديد
        // وبلا مزامنة وبلا رسالة (مراجعة ميوز جولة 14). بنقفل الجلسة الجديدة
        // وبنرجّع حالة صريحة للشاشة.
        logError('auth.prepareUser', error);
        await supabase.auth.signOut({ scope: 'local' });
        return { status: 'switch_failed' };
      }
    }
  }
  if (state !== 'ok') {
    // الحساب الموقوف ما يقعدش داخل: بنخرج محليًا بعد ما نرفع اللي عليه (المزامنة بتتكفل بالرفع).
    await supabase.auth.signOut({ scope: 'local' });
    return { status: 'blocked', membership: state };
  }
  return { status: 'ok' };
}

export async function signOutLocal(): Promise<void> {
  invalidateMyMembership();
  if (!supabase) return;
  await supabase.auth.signOut({ scope: 'local' });
}

/** معرّف المستخدم من الجلسة المحلية (من غير شبكة). */
export async function currentUserId(): Promise<string | null> {
  if (!supabase) return null;
  const { data } = await supabase.auth.getSession();
  return data.session?.user.id ?? null;
}

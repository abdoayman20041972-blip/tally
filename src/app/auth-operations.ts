/**
 * عمليات الدخول (المرحلة 1، بند 5): دخول بالإيميل والباسورد + فحص العضوية.
 * مفيش كود عرض هنا — الشاشة بتستدعي الدالة وبتعرض النتيجة.
 */
import { supabase } from '../data/supabase';
import { clearPinIfSameUser } from '../data/repos/pin';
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
  | { status: 'error'; kind: SignInErrorKind };

export async function signIn(email: string, password: string): Promise<SignInResult> {
  if (!supabase) return { status: 'error', kind: 'unknown' };

  const { error } = await supabase.auth.signInWithPassword({
    email: email.trim(),
    password,
  });
  if (error) return { status: 'error', kind: classifySignInError(error) };

  // صف العضوية: RLS بتسمح للمستخدم يقرا صفه بس.
  const { data, error: memberError } = await supabase
    .from('shop_members')
    .select('active, removed_at')
    .maybeSingle();

  if (memberError) {
    logError('auth.membership', memberError);
    return { status: 'error', kind: classifySignInError(memberError) };
  }
  if (!data) return { status: 'blocked', membership: 'removed' };

  const row = data as { active: boolean; removed_at: string | null };
  const state = membershipState(row.active, row.removed_at);
  // مسح الـPIN بعد التأكد من العضوية، مش قبلها (مراجعة 8، 2.3).
  if (state === 'ok') {
    const userId = await currentUserId();
    if (userId) clearPinIfSameUser(userId);
  }
  if (state !== 'ok') {
    // الحساب الموقوف ما يقعدش داخل: بنخرج محليًا بعد ما نرفع اللي عليه (المزامنة بتتكفل بالرفع).
    await supabase.auth.signOut({ scope: 'local' });
    return { status: 'blocked', membership: state };
  }
  return { status: 'ok' };
}

export async function signOutLocal(): Promise<void> {
  if (!supabase) return;
  await supabase.auth.signOut({ scope: 'local' });
}

/** معرّف المستخدم من الجلسة المحلية (من غير شبكة). */
export async function currentUserId(): Promise<string | null> {
  if (!supabase) return null;
  const { data } = await supabase.auth.getSession();
  return data.session?.user.id ?? null;
}

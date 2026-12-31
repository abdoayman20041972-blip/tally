/**
 * منطق إدارة الحسابات (خطة 7.8) — نقي: من غير Deno ومن غير شبكة، عشان يتغطى
 * بـvitest زي باقي المشروع. الهاندلر (index.ts) هو اللي بيتكلم مع Supabase،
 * والملف ده هو اللي بيقرر مين يقدر يعمل إيه.
 *
 * القاعدة الحاكمة: صاحب الطلب لازم يكون owner + active + مش مشال في نفس المحل،
 * والهدف لازم يكون كاشير في نفس المحل. المفتاح الإداري ما بيوصلش للكلاينت أبداً،
 * فكل الحماية هنا وبس — مفيش RLS بتحمي الدالة دي.
 */

export type Action =
  'list' | 'create' | 'set_password' | 'reset_pin' | 'disable' | 'enable' | 'remove';

export const ACTIONS: readonly Action[] = [
  'list',
  'create',
  'set_password',
  'reset_pin',
  'disable',
  'enable',
  'remove',
];

/** أكواد الرفض اللي بترجع للكلاينت — النص العربي في i18n. */
export type Rejection =
  | 'bad_action'
  | 'bad_method'
  | 'no_session'
  | 'owner_only'
  | 'target_not_found'
  | 'target_not_cashier'
  | 'target_is_self'
  | 'bad_email'
  | 'bad_name'
  | 'bad_password'
  | 'duplicate_email'
  | 'orphan_user'
  | 'not_configured'
  | 'server_error';

export type MemberRole = 'owner' | 'cashier';

export interface Member {
  id: string;
  user_id: string;
  shop_id: string;
  display_name: string;
  role: MemberRole;
  active: boolean;
  removed_at: string | null;
}

export type MemberStatus = 'active' | 'disabled' | 'removed';

export interface PublicMember {
  id: string;
  user_id: string;
  display_name: string;
  role: MemberRole;
  status: MemberStatus;
  email: string;
}

export function isAction(value: unknown): value is Action {
  return typeof value === 'string' && (ACTIONS as readonly string[]).includes(value);
}

/** `list` و`create` مش محتاجين صف هدف؛ الباقي كله بيشتغل على كاشير موجود. */
export function needsTarget(action: Action): boolean {
  return action !== 'list' && action !== 'create';
}

/** owner + active + مش مشال. أي حالة تانية = مش مالك. */
export function callerIsOwner(member: Member | null): boolean {
  if (!member) return false;
  return member.role === 'owner' && member.active && member.removed_at === null;
}

export type Decision = { allowed: true } | { allowed: false; reason: Rejection };

export function decide(action: Action, caller: Member | null, target: Member | null): Decision {
  if (!caller || !callerIsOwner(caller)) return { allowed: false, reason: 'owner_only' };
  if (!needsTarget(action)) return { allowed: true };
  if (!target) return { allowed: false, reason: 'target_not_found' };
  // صف من محل تاني ما ينفعش يبان كأنه مش موجود وخلاص — نفس كود «مش موجود»
  // عشان ما نأكدش لحد إن الحساب ده موجود في محل تاني.
  if (target.shop_id !== caller.shop_id) return { allowed: false, reason: 'target_not_found' };
  // الفحص على النفس قبل فحص الدور: المالك اللي بيستهدف نفسه بياخد رسالة واضحة
  // («ما ينفعش تعمل ده على حسابك») بدل «ده مش كاشير».
  if (target.user_id === caller.user_id) return { allowed: false, reason: 'target_is_self' };
  if (target.role !== 'cashier') return { allowed: false, reason: 'target_not_cashier' };
  return { allowed: true };
}

export function memberStatus(member: Pick<Member, 'active' | 'removed_at'>): MemberStatus {
  if (member.removed_at !== null) return 'removed';
  return member.active ? 'active' : 'disabled';
}

export function toPublicMember(member: Member, email: string): PublicMember {
  return {
    id: member.id,
    user_id: member.user_id,
    display_name: member.display_name,
    role: member.role,
    status: memberStatus(member),
    email,
  };
}

/** الإزالة بتظبط الاتنين مع بعض: 0015 خلّت is_active_member تشترط removed_at is null. */
export function removalPatch(now: string): { active: false; removed_at: string } {
  return { active: false, removed_at: now };
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MAX_NAME = 60;

/** أقل طول للباسورد المكتوب — نفس MIN_PASSWORD_LENGTH في src/domain/password.ts. */
export const MIN_PASSWORD = 8;
/** أقصى طول مقبول: ما يخلّيش الدالة تقبل أي نص مهما كان طوله. */
export const MAX_PASSWORD = 72;

export type PasswordParse =
  { ok: true; password: string | null } | { ok: false; reason: Rejection };

/**
 * الباسورد اللي المالك كتبه (اختياري). غيابه معناه «ولّد واحد» — مش خطأ.
 * القاعدة (8 حروف على الأقل) بتتفرض هنا كمان، مش في الواجهة بس: أي حد بيقدر
 * ينادي الدالة مباشرة بالتوكن بتاعه.
 */
export function parsePassword(input: { password?: unknown }): PasswordParse {
  if (input.password === undefined || input.password === null) return { ok: true, password: null };
  if (typeof input.password !== 'string') return { ok: false, reason: 'bad_password' };
  const password = input.password;
  if (password.length < MIN_PASSWORD || password.length > MAX_PASSWORD)
    return { ok: false, reason: 'bad_password' };
  return { ok: true, password };
}

export type CreateParse =
  { ok: true; email: string; display_name: string } | { ok: false; reason: Rejection };

/** الإيميل من المالك، والباسورد المبدئي بيتولّد على السيرفر (قرار 22 ديسمبر). */
export function parseCreate(input: { email?: unknown; display_name?: unknown }): CreateParse {
  const email = typeof input.email === 'string' ? input.email.trim() : '';
  const displayName = typeof input.display_name === 'string' ? input.display_name.trim() : '';
  if (!EMAIL.test(email)) return { ok: false, reason: 'bad_email' };
  if (displayName === '' || displayName.length > MAX_NAME) return { ok: false, reason: 'bad_name' };
  return { ok: true, email, display_name: displayName };
}

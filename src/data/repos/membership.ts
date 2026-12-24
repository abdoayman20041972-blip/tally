/** عضوية المستخدم الحالي (المرحلة 1، بند 6). RLS بتسمح له يقرا صفه هو بس. */
import { supabase } from '../supabase';
import { isOwnerMembership } from '../../domain/auth';
import { createLookupCache } from '../../domain/lookup-cache';
import { clearOwnerMemory } from '../../infra/owner-memory';

export type MemberRole = 'owner' | 'cashier';

export interface MyMembership {
  shop_id: string;
  display_name: string;
  role: MemberRole;
  active: boolean;
  removed_at: string | null;
  /** آخر مرة المالك طلب PIN جديد — الجهاز بيلغي الـPIN المحلي لو أقدم من كده. */
  pin_reset_at: string | null;
}

/**
 * نتيجة فحص العضوية. «مفيش عضوية» و«الفحص نفسه فشل» حالتين مختلفتين:
 * الأولى معناها خروج، والتانية (أوفلاين أو خطأ شبكة) معناها كمّل محليًا
 * كتطبيق offline-first (مراجعة 9، 2.3).
 */
export type MembershipLookup =
  | { status: 'ok'; membership: MyMembership }
  | { status: 'none' }
  /** أكتر من صف عضوية: حالة مرفوضة في القاعدة، وبتتقفل مش بتكمّل. */
  | { status: 'duplicate' }
  | { status: 'error' };

/** مهلة فحص العضوية: طلب معلّق ما يخلّيش الشاشة واقفة على «بنتأكد من حسابك». */
const LOOKUP_TIMEOUT_MS = 10_000;
/**
 * مهلة الحرّاس حول الفحص كله (قراءة الجلسة + الاستعلام): المهلة الداخلية بتحمي
 * الاستعلام بس، وقراءة الجلسة نفسها ممكن تعلّق.
 */
export const MEMBERSHIP_WATCHDOG_MS = 15_000;
/** النتيجة صالحة 60 ثانية: التنقّل بين الشاشات ما يعملش طلب جديد كل مرة. */
const CACHE_TTL_MS = 60_000;
/** فشل الفحص ما يفضلش مخزّن 60 ثانية: 5 ثوانٍ بس عشان الإلغاء يبان بسرعة. */
const ERROR_TTL_MS = 5_000;
const cache = createLookupCache<MembershipLookup>(CACHE_TTL_MS, Date.now, (result) =>
  result.status === 'error' ? ERROR_TTL_MS : CACHE_TTL_MS,
);

/** النتيجة المخزنة لو لسه صالحة — الحرّاس بيبدأوا بيها بدل شاشة انتظار. */
export function peekMyMembership(): MembershipLookup | null {
  return cache.peek();
}

/** إبطال بعد الدخول/الخروج أو بعد أي تغيير في العضوية. */
export function invalidateMyMembership(): void {
  cache.invalidate();
  // ذاكرة بوابة المالك تمسح معاها: الحساب الجاي ما يورثش قرار اللي قبله.
  clearOwnerMemory();
}

/**
 * فحص جديد بلا كاش — لإعادة المحاولة اليدوية بعد فشل. كاش الفشل 5 ثوانٍ،
 * وزرار «حاول تاني» لازم يبقى له معنى من أول ضغطة.
 */
export async function recheckMyMembership(): Promise<MembershipLookup> {
  cache.invalidate();
  return lookupMyMembership();
}

/** فحص العضوية بنتيجة مميّزة — ده اللي الحرّاس بيستخدموه. */
export async function lookupMyMembership(): Promise<MembershipLookup> {
  return cache.get(runLookup);
}

/**
 * العضوية من صف الجهاز المحلي (المرحلة 2، البندان 13 و14).
 *
 * `lookupMyMembership` بيسأل السيرفر، فأوفلاين بيرجع `error` — ولو الدور جاي من
 * هناك بس، إعادة فتح التطبيق من غير نت بتخفي شاشات المرحلة 2 كلها (والكاشير
 * يبان كأنه مالوش صلاحيات). الصف متزامن ومخزّن على الجهاز، فبنقراه الأول،
 * والسيرفر بيفضل هو الحكم في حرّاس الجلسة والصلاحيات الحسّاسة.
 */
export async function readLocalMembership(): Promise<MyMembership | null> {
  try {
    const { getDb } = await import('../db');
    const row = await getDb().getOptional<{
      shop_id: string;
      display_name: string | null;
      role: string | null;
      active: number | boolean | null;
      removed_at: string | null;
      pin_reset_at: string | null;
    }>(
      `SELECT shop_id, display_name, role, active, removed_at, pin_reset_at
         FROM shop_members WHERE user_id = ? LIMIT 1`,
      [await currentUserId()],
    );
    if (!row || !row.shop_id) return null;
    return {
      shop_id: row.shop_id,
      display_name: row.display_name ?? '',
      role: row.role === 'owner' ? 'owner' : 'cashier',
      active: Boolean(row.active),
      removed_at: row.removed_at ?? null,
      pin_reset_at: row.pin_reset_at ?? null,
    };
  } catch {
    return null;
  }
}

async function currentUserId(): Promise<string> {
  if (!supabase) return '';
  const { data } = await supabase.auth.getSession();
  return data.session?.user.id ?? '';
}

async function runLookup(): Promise<MembershipLookup> {
  if (!supabase) return { status: 'error' };
  // الصف المطلوب هو صف المستخدم نفسه، والفلتر ده مش زيادة: سياسة القراءة
  // بتسمح للمالك يقرا صفوف محله كلها، فمن غير الفلتر maybeSingle بترجّع
  // PGRST116 (أكتر من صف) أول ما المحل يبقى فيه كاشير — والحارس بيقراها
  // «حساب مرفوض». بالتالي المالك كان بيتقفل برسالة «مشاله المالك».
  const { data: session } = await supabase.auth.getSession();
  const userId = session.session?.user.id;
  if (!userId) return { status: 'error' };
  const query = supabase
    .from('shop_members')
    .select('shop_id, display_name, role, active, removed_at, pin_reset_at')
    .eq('user_id', userId)
    .maybeSingle();
  // المهلة بتتحوّل لـ«الفحص فشل» (فرع الأوفلاين)، مش لانتظار مفتوح
  // (مراجعة هليوم/المتكيف + ملاحظة ميوز).
  // العلامة `timedOut` مقصودة: استجابة PostgREST نفسها فيها `status`، فالفحص
  // بـ`'status' in result` كان هيخلط بينهم.
  const timeout = new Promise<{ timedOut: true }>((resolve) =>
    setTimeout(() => resolve({ timedOut: true }), LOOKUP_TIMEOUT_MS),
  );
  const result = await Promise.race([query, timeout]);
  if ('timedOut' in result) return { status: 'error' };
  const { data, error } = result;
  if (error) {
    // بعد الفلتر، «أكتر من صف» معناها حساب واحد في أكتر من محل — وهي حالة
    // مرفوضة في apply_operation (مراجعة GLM، متوسط-3)، مش «أوفلاين».
    const code = (error as { code?: string }).code ?? '';
    if (code === 'PGRST116') return { status: 'duplicate' };
    return { status: 'error' };
  }
  if (!data) return { status: 'none' };
  return { status: 'ok', membership: data as MyMembership };
}

/**
 * صف عضوية المستخدم الحالي، أو null لو مفيش (أو فيه أكتر من صف — الحالة دي
 * مرفوضة أصلًا في apply_operation، وmaybeSingle بترجّع خطأ معاها).
 * اللي محتاج يفرّق بين «مفيش» و«فشل» يستخدم `lookupMyMembership`.
 */
export async function getMyMembership(): Promise<MyMembership | null> {
  const result = await lookupMyMembership();
  return result.status === 'ok' ? result.membership : null;
}

/** مالك نشط: owner + active + مش مشال. نفس شرط callerIsOwner في الدالة. */
export function isOwner(membership: MyMembership | null): boolean {
  return isOwnerMembership(membership);
}

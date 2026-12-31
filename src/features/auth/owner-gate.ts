/**
 * بوابة المالك: القرار، والذاكرة، والتنفيذ اللي ما بيتعلّقش.
 *
 * مش مربوطة بالشل دلوقتي: تاب «تجربة المزامنة» ومساره مفتوحين لكل دور داخل
 * (قرار 23 ديسمبر — قبول المرحلة 1 محتاج سطح كتابة على جهاز الكاشير). الربط
 * بيرجع قبل الإنتاج بـ`RequireOwner` على مسار `/poc` وشرط `owner` على التاب،
 * والبند والسبب في DEBT.md. الكود هنا هو اللي هيرجع بيه، ومن غير ما نعيد
 * اكتشاف نفس العيوب:
 *
 * - فشل الفحص مش «مش مالك»: التطبيق أوفلاين أولاً.
 * - ولا «بنتأكد» للأبد: أي رفض أو مهلة بينتهي بحالة معرّفة.
 * - ولا قرار بالشك: الفشل بياخد آخر قرار نهائي اتحسم، والقرار النهائي بس هو
 *   اللي بيرقّي أو بينزّل.
 */
import { isOwner, type MembershipLookup } from '../../data/repos/membership';
import { withTimeout } from '../../infra/with-timeout';

export type OwnerGate = 'checking' | 'owner' | 'denied' | 'error';

/** القرار اللي بيقفل البوابة: true مالك، false مش مالك، null يعني «ما عرفناش». */
export function definitiveOwner(lookup: MembershipLookup): boolean | null {
  if (lookup.status === 'error') return null;
  if (lookup.status === 'ok') return isOwner(lookup.membership);
  // مفيش صف، أو أكتر من صف: الحالتين مرفوضتين في القاعدة، وهما قرار نهائي.
  return false;
}

/**
 * البوابة من الفحص ومن الذاكرة:
 * - قرار نهائي (مالك/كاشير/مفيش/مكرر/موقوف) بيغلب أي ذاكرة.
 * - فشل أو انتظار: الذاكرة بتحسم لو موجودة، وإلا «خطأ» (وفيها طريق رجوع).
 */
export function resolveOwnerGate(
  lookup: MembershipLookup | null,
  remembered: boolean | null,
): OwnerGate {
  if (lookup && lookup.status !== 'error') return definitiveOwner(lookup) ? 'owner' : 'denied';
  if (remembered === true) return 'owner';
  if (remembered === false) return 'denied';
  return lookup ? 'error' : 'checking';
}

/** القرار من غير ذاكرة — الحالة الأولى قبل أي فحص. */
export function ownerGate(lookup: MembershipLookup | null): OwnerGate {
  return resolveOwnerGate(lookup, null);
}

/** أقصى مدة للبوابة كلها: بعدها «خطأ» مع إعادة محاولة، مش انتظار مفتوح. */
export const GATE_WATCHDOG_MS = 15_000;

export interface OwnerGateDeps {
  currentUserId: () => Promise<string | null>;
  peek: () => MembershipLookup | null;
  lookup: () => Promise<MembershipLookup>;
  readMemory: (userId: string) => boolean | null;
  writeMemory: (userId: string, owner: boolean) => void;
  watchdogMs?: number;
}

/**
 * تشغيل البوابة: ما بترفضش أبداً وما بتفضلش على «بنتأكد» — كل مسار بينتهي
 * بحالة معرّفة. `onSettle` بيتنادى بالحالة الأولى (من الذاكرة/الكاش) وبعدها
 * بالنهائية.
 */
export async function runOwnerGate(
  deps: OwnerGateDeps,
  onSettle: (gate: OwnerGate) => void,
): Promise<OwnerGate> {
  const watchdogMs = deps.watchdogMs ?? GATE_WATCHDOG_MS;

  let userId: string | null = null;
  let userKnown = false;
  try {
    userId = await deps.currentUserId();
    userKnown = true;
  } catch {
    userKnown = false;
  }
  // فشل قراءة الجلسة نفسها «ما عرفناش»، مش «مش مالك»: المالك لازم يلاقي طريق رجوع.
  if (!userKnown) {
    onSettle('error');
    return 'error';
  }
  // مفيش جلسة خالص: مفيش مالك ومفيش تاب، ومن غير إزعاج بطاقة إعادة محاولة.
  if (!userId) {
    onSettle('denied');
    return 'denied';
  }

  let remembered: boolean | null = null;
  try {
    remembered = deps.readMemory(userId);
  } catch {
    remembered = null;
  }
  onSettle(resolveOwnerGate(deps.peek(), remembered));

  let lookup: MembershipLookup;
  try {
    lookup = await withTimeout(
      Promise.resolve().then(() => deps.lookup()),
      watchdogMs,
      'owner_gate',
    );
  } catch {
    // وعد مرفوض أو مهلة: الفحص فشل، ومش معناها إن اللي قدامنا كاشير.
    lookup = { status: 'error' };
  }

  const definitive = definitiveOwner(lookup);
  if (definitive !== null) {
    try {
      deps.writeMemory(userId, definitive);
    } catch {
      /* الذاكرة تحسين مش شرط: الفشل ما يمنعش القرار */
    }
  }
  const gate = resolveOwnerGate(lookup, definitive === null ? remembered : definitive);
  onSettle(gate);
  return gate;
}

/**
 * قواعد الـPIN (خطة 8.4) — نقي: من غير تخزين ومن غير تشفير، عشان يتغطى بالاختبارات.
 * التخزين والتشفير في `src/data/repos/pin.ts`، والواجهة في `src/features/pin/`.
 */

export type PinRole = 'owner' | 'cashier';

/** خيارات القفل بعد الخمول (خطة 8.4): 5 / 15 / 30 دقيقة. */
export const IDLE_OPTIONS = [5, 15, 30] as const;
export type IdleMinutes = (typeof IDLE_OPTIONS)[number];
export const DEFAULT_IDLE_MINUTES: IdleMinutes = 15;

/** بعد كام محاولة غلط يبدأ القفل (خطة 8.4: 5 محاولات). */
export const ATTEMPTS_BEFORE_LOCK = 5;
const LOCK_BASE_SECONDS = 30;
const LOCK_MAX_SECONDS = 900;

export type PinProblem = 'empty' | 'too_short' | 'too_long' | 'not_digits';

/** الكاشير من 4 لـ6 أرقام، والمالك من 6 لـ8 (خطة 8.4). */
export function pinLengthRange(role: PinRole): { min: number; max: number } {
  return role === 'owner' ? { min: 6, max: 8 } : { min: 4, max: 6 };
}

// الأرقام العربي هي U+0660..U+0669، والفارسية U+06F0..U+06F9.
// مكتوبة كأكواد مش كحروف، لأن قاعدة الـlint بتمنع أي رقم عربي في كود `src`
// (التحويل بيحصل في الدومين) — والجدول ده هو التحويل نفسه.
const ARABIC_INDIC_ZERO = 0x0660;
const EXTENDED_ARABIC_INDIC_ZERO = 0x06f0;

function digitValue(char: string, zero: number): number {
  const code = char.codePointAt(0);
  if (code === undefined) return -1;
  const offset = code - zero;
  return offset >= 0 && offset <= 9 ? offset : -1;
}

/**
 * أرقام عربي أو فارسية أو مسافات أو شرطات → أرقام ASCII متلزقة.
 * أي حرف تاني بيترجّع زي ما هو مع `invalid` عشان `validatePin` يرفضه بدل ما
 * يشيله بصمت (مراجعة ميوز 8، 2.7).
 */
export function normalizePin(raw: string): string {
  let out = '';
  for (const char of raw) {
    if (char >= '0' && char <= '9') {
      out += char;
      continue;
    }
    const arabic = digitValue(char, ARABIC_INDIC_ZERO);
    if (arabic >= 0) {
      out += String(arabic);
      continue;
    }
    const extended = digitValue(char, EXTENDED_ARABIC_INDIC_ZERO);
    if (extended >= 0) out += String(extended);
  }
  return out;
}

export type PinCheck = { ok: true; pin: string } | { ok: false; reason: PinProblem };

/** حروف غير مسموحة في الـPIN — بترفض بدل ما تتشال بصمت. */
export function hasInvalidPinChars(raw: string): boolean {
  for (const char of raw) {
    if (char >= '0' && char <= '9') continue;
    if (char === ' ' || char === '-') continue;
    if (digitValue(char, ARABIC_INDIC_ZERO) >= 0) continue;
    if (digitValue(char, EXTENDED_ARABIC_INDIC_ZERO) >= 0) continue;
    return true;
  }
  return false;
}

export function validatePin(raw: string, role: PinRole): PinCheck {
  const pin = normalizePin(raw);
  const { min, max } = pinLengthRange(role);
  if (hasInvalidPinChars(raw)) return { ok: false, reason: 'not_digits' };
  if (pin === '') return { ok: false, reason: 'empty' };
  if (pin.length < min) return { ok: false, reason: 'too_short' };
  if (pin.length > max) return { ok: false, reason: 'too_long' };
  return { ok: true, pin };
}

/** الـPIN بيتكتب مرتين، والمقارنة بعد التطبيع. */
export function pinsMatch(first: string, second: string): boolean {
  return normalizePin(first) !== '' && normalizePin(first) === normalizePin(second);
}

export interface AttemptState {
  wrong: number;
  lockedUntil: number;
}

export const CLEAN_ATTEMPTS: AttemptState = { wrong: 0, lockedUntil: 0 };

/** 30 ثانية عند المحاولة الخامسة، وبتتضاعف بعدها، وبحد أقصى 15 دقيقة. */
export function lockoutSeconds(wrongAttempts: number): number {
  if (wrongAttempts < ATTEMPTS_BEFORE_LOCK) return 0;
  const step = wrongAttempts - ATTEMPTS_BEFORE_LOCK;
  return Math.min(LOCK_BASE_SECONDS * 2 ** step, LOCK_MAX_SECONDS);
}

export function lockRemainingSeconds(state: AttemptState, now: number): number {
  if (state.lockedUntil <= now) return 0;
  return Math.ceil((state.lockedUntil - now) / 1000);
}

export function isLocked(state: AttemptState, now: number): boolean {
  return lockRemainingSeconds(state, now) > 0;
}

export function registerFailure(state: AttemptState, now: number): AttemptState {
  const wrong = state.wrong + 1;
  const seconds = lockoutSeconds(wrong);
  return { wrong, lockedUntil: seconds === 0 ? 0 : now + seconds * 1000 };
}

export function registerSuccess(): AttemptState {
  return { ...CLEAN_ATTEMPTS };
}

export interface PinGateInput {
  hasPin: boolean;
  /** آخر لحظة كان التطبيق مفتوح فيها، أو null لو لسه ما اتفتحش بعد القفل. */
  unlockedAt: number | null;
  idleMinutes: IdleMinutes;
  now: number;
  locked: boolean;
}

/** هل نطلب الـPIN دلوقتي؟ (عند الفتح، وبعد الخمول، وبعد القفل اليدوي) */
export function shouldAskForPin(input: PinGateInput): boolean {
  if (!input.hasPin) return false;
  if (input.locked) return true;
  if (input.unlockedAt === null) return true;
  return input.now - input.unlockedAt >= input.idleMinutes * 60_000;
}

/** `reset_pin` من المالك بيلغي الـPIN المحلي لو أحدث من وقت إنشائه (خطة 8.4). */
export function ownerResetPin(pinCreatedAt: string | null, pinResetAt: string | null): boolean {
  if (!pinCreatedAt || !pinResetAt) return false;
  const created = Date.parse(pinCreatedAt);
  const reset = Date.parse(pinResetAt);
  if (Number.isNaN(created) || Number.isNaN(reset)) return false;
  return reset > created;
}

export function normalizeIdle(value: unknown): IdleMinutes {
  const num = typeof value === 'number' ? value : Number(value);
  return (IDLE_OPTIONS as readonly number[]).includes(num)
    ? (num as IdleMinutes)
    : DEFAULT_IDLE_MINUTES;
}

/**
 * تخزين الـPIN على الجهاز (خطة 8.4): hash بـPBKDF2-SHA256 مع salt عشوائي،
 * مش نص صريح. القفل بعد المحاولات الغلط بيتحفظ كمان عشان ما يتفاداش بإعادة تحميل.
 */
import { normalizeIdle, type AttemptState, type IdleMinutes } from '../../domain/pin';

const PIN_KEY = 'tally.pin.v1';
const ATTEMPTS_KEY = 'tally.pin_attempts.v1';
/** مدة الخمول المختارة من الإعدادات، مستقلة عن حفظ الـPIN (مراجعة هليوم، متوسط). */
const IDLE_KEY = 'tally.pin_idle.v1';
/** المستخدم قال «تخطي» لموجه الـPIN — السؤال ما يتكررش. */
const PROMPT_KEY = 'tally.pin_prompt_skipped.v1';
const ITERATIONS = 120_000;

export interface PinRecord {
  salt: string;
  hash: string;
  iterations: number;
  createdAt: string;
  idleMinutes: IdleMinutes;
  /** صاحب الـPIN — الدخول بنفس الحساب هو اللي بيلغيه (خطة 8.4). */
  userId: string;
  /**
   * قيمة `pin_reset_at` وقت إنشاء الـPIN. المقارنة بالقيمة دي بدل مقارنة
   * ساعة السيرفر بساعة الجهاز (مراجعة هليوم، متوسط): ساعة كاشير متقدمة كانت
   * تخلّي طلب الإلغاء يفوت.
   */
  resetAt?: string | null;
}

function toBase64(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function fromBase64(value: string): Uint8Array {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

async function derive(pin: string, salt: Uint8Array, iterations: number): Promise<string> {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) throw new Error('crypto-unavailable');
  const key = await subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, [
    'deriveBits',
  ]);
  const bits = await subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: salt as BufferSource, iterations },
    key,
    256,
  );
  return toBase64(new Uint8Array(bits));
}

export function readPin(): PinRecord | null {
  try {
    const raw = localStorage.getItem(PIN_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PinRecord>;
    if (!parsed.salt || !parsed.hash || !parsed.createdAt) return null;
    return {
      salt: parsed.salt,
      hash: parsed.hash,
      iterations: parsed.iterations ?? ITERATIONS,
      createdAt: parsed.createdAt,
      idleMinutes: normalizeIdle(parsed.idleMinutes),
      userId: typeof parsed.userId === 'string' ? parsed.userId : '',
      resetAt: typeof parsed.resetAt === 'string' ? parsed.resetAt : null,
    };
  } catch {
    return null;
  }
}

export function readPinPromptSkipped(): boolean {
  try {
    return localStorage.getItem(PROMPT_KEY) === '1';
  } catch {
    return false;
  }
}

export function writePinPromptSkipped(): void {
  try {
    localStorage.setItem(PROMPT_KEY, '1');
  } catch {
    /* التخزين ممنوع */
  }
}

/** مدة الخمول المختارة (مستقلة عن وجود PIN). */
export function readIdleOverride(): IdleMinutes | null {
  try {
    const raw = localStorage.getItem(IDLE_KEY);
    if (!raw) return null;
    return normalizeIdle(Number(raw));
  } catch {
    return null;
  }
}

export function writeIdleOverride(minutes: IdleMinutes): void {
  try {
    localStorage.setItem(IDLE_KEY, String(minutes));
  } catch {
    /* التخزين ممنوع */
  }
}

export function clearPin(): void {
  try {
    localStorage.removeItem(PIN_KEY);
    localStorage.removeItem(ATTEMPTS_KEY);
  } catch {
    /* التخزين ممنوع — مفيش PIN محفوظ أصلًا */
  }
}

export async function savePin(
  pin: string,
  idleMinutes: IdleMinutes,
  userId: string,
  resetAt: string | null = null,
): Promise<PinRecord | null> {
  const salt = new Uint8Array(16);
  globalThis.crypto.getRandomValues(salt);
  const hash = await derive(pin, salt, ITERATIONS);
  const record: PinRecord = {
    salt: toBase64(salt),
    hash,
    iterations: ITERATIONS,
    createdAt: new Date().toISOString(),
    idleMinutes,
    userId,
    resetAt,
  };
  try {
    localStorage.setItem(PIN_KEY, JSON.stringify(record));
    localStorage.removeItem(ATTEMPTS_KEY);
  } catch {
    // التخزين ممنوع أو ممتلئ: بنقول للمستخدم إن الحفظ فشل بدل نجاح كاذب.
    return null;
  }
  return record;
}

export async function verifyPin(pin: string): Promise<boolean> {
  const record = readPin();
  if (!record) return false;
  try {
    const hash = await derive(pin, fromBase64(record.salt), record.iterations);
    return hash === record.hash;
  } catch {
    return false;
  }
}

export function readAttempts(): AttemptState {
  try {
    const raw = localStorage.getItem(ATTEMPTS_KEY);
    if (!raw) return { wrong: 0, lockedUntil: 0 };
    const parsed = JSON.parse(raw) as Partial<AttemptState>;
    // عدّاد فاسد (نص غير رقمي) كان بيبقى NaN فيعطّل القفل التصاعدي كله
    // (مراجعة هليوم، متوسط). أي قيمة مش رقم منتهي بترجع لصفر.
    const wrong = Number(parsed.wrong ?? 0);
    const lockedUntil = Number(parsed.lockedUntil ?? 0);
    return {
      wrong: Number.isFinite(wrong) && wrong > 0 ? wrong : 0,
      lockedUntil: Number.isFinite(lockedUntil) && lockedUntil > 0 ? lockedUntil : 0,
    };
  } catch {
    return { wrong: 0, lockedUntil: 0 };
  }
}

export function writeAttempts(state: AttemptState): void {
  try {
    localStorage.setItem(ATTEMPTS_KEY, JSON.stringify(state));
  } catch {
    /* مش مشكلة: القفل هيفضل في الذاكرة للجلسة دي */
  }
}

/**
 * «نسيت الـPIN»: الدخول بنفس الحساب هو اللي بيلغيه (خطة 8.4).
 * ممنوع نمسحه قبل التحقق — كده أي حد يفتح الجهاز يضغط «نسيت» ويعدّي.
 */
export function clearPinIfSameUser(currentUserId: string): boolean {
  const record = readPin();
  if (!record) return false;
  if (record.userId === '' || record.userId !== currentUserId) return false;
  clearPin();
  return true;
}

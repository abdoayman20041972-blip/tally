/**
 * ذاكرة بوابة المالك: آخر قرار نهائي اتحسم للجلسة.
 *
 * ليه؟ بوابة المالك كانت بترجع «مش مالك» مع أي فشل شبكة أو مهلة، فالمالك كان
 * بيخسر تاب «تجربة المزامنة» من غير ما يعرف ليه. القرار النهائي بيتحفظ مربوط
 * بمعرّف المستخدم: إعادة الفحص أو خطأ عابر بياخدوه بدل «مش مالك»، وفشل عمره ما
 * بيرقّي كاشير لمالك — الترقية بتحصل بقرار نهائي واحد بس.
 */
const STORAGE_KEY = 'tally.owner_gate.v1';
/** أطول من أي جلسة جهاز معقولة، وأقصر من إن قرار قديم يفضل للأبد. */
const MAX_AGE_MS = 12 * 60 * 60 * 1000;

interface StoredOwnerMemory {
  userId: string;
  owner: boolean;
  savedAt: number;
}

/** لو التخزين ممنوع (تصفح خاص أو مساحة مقفولة) الذاكرة تفضل هنا للجلسة. */
let fallback: StoredOwnerMemory | null = null;

function safeStorage(): Storage | null {
  try {
    return typeof window === 'undefined' ? null : window.sessionStorage;
  } catch {
    return null;
  }
}

function parse(raw: string | null): StoredOwnerMemory | null {
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    const entry = parsed as Partial<Record<keyof StoredOwnerMemory, unknown>>;
    if (
      typeof entry.userId !== 'string' ||
      typeof entry.owner !== 'boolean' ||
      typeof entry.savedAt !== 'number'
    ) {
      return null;
    }
    return { userId: entry.userId, owner: entry.owner, savedAt: entry.savedAt };
  } catch {
    return null;
  }
}

function stored(): StoredOwnerMemory | null {
  const storage = safeStorage();
  if (storage) {
    try {
      const entry = parse(storage.getItem(STORAGE_KEY));
      if (entry) return entry;
    } catch {
      /* التخزين اتمنع في نص الجلسة: نكمل بالنسخة اللي في الذاكرة */
    }
  }
  return fallback;
}

/** آخر قرار للمستخدم ده، أو null لو مفيش قرار صالح (أو القرار لحساب تاني). */
export function readOwnerMemory(userId: string | null, now: number = Date.now()): boolean | null {
  if (!userId) return null;
  const entry = stored();
  if (!entry || entry.userId !== userId) return null;
  if (now - entry.savedAt > MAX_AGE_MS) return null;
  return entry.owner;
}

export function writeOwnerMemory(userId: string, owner: boolean, now: number = Date.now()): void {
  const entry: StoredOwnerMemory = { userId, owner, savedAt: now };
  fallback = entry;
  const storage = safeStorage();
  if (!storage) return;
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(entry));
  } catch {
    /* يفضل في الذاكرة بس */
  }
}

/** عند الدخول والخروج وتغيير العضوية: الحساب الجاي ما يورثش قرار اللي قبله. */
export function clearOwnerMemory(): void {
  fallback = null;
  const storage = safeStorage();
  if (!storage) return;
  try {
    storage.removeItem(STORAGE_KEY);
  } catch {
    /* مفيش حاجة تتعمل */
  }
}

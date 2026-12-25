/**
 * عدم تطابق مخطط قاعدة الجهاز مع مخطط التطبيق (بند 2 من المرحلة 1).
 * PowerSync بيرفض الاتصال لما المخطط يتغيّر، والخطأ ده لو اتبلع بيخلي التطبيق
 * يفضل «جاري المزامنة» للأبد من غير أي مخرج. بنسجّله هنا ونعرض كارت التصفير.
 */
const STORAGE_KEY = 'tally.schema_mismatch.v1';

type Listener = (value: string | null) => void;
const listeners = new Set<Listener>();

function notify(value: string | null): void {
  for (const listener of listeners) listener(value);
}

export function subscribeSchemaMismatch(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function markSchemaMismatch(message: string): void {
  const value = message.slice(0, 300);
  try {
    localStorage.setItem(STORAGE_KEY, value);
  } catch {
    /* التخزين ممكن يكون ممنوع */
  }
  notify(value);
}

export function clearSchemaMismatch(): void {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    /* ignore */
  }
  notify(null);
}

export function readSchemaMismatch(): string | null {
  try {
    return localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

/**
 * هل الخطأ ده عدم تطابق مخطط؟ (PowerSync بيرمي أسماء/رسائل مختلفة بين الإصدارات)
 * الـregex مقصود إنه ضيّق: أي رسالة فيها كلمة «schema» لوحدها مش سبب لمسح بيانات
 * الجهاز، فبنقبل أكواد/صيغ PowerSync المعروفة بس.
 */
const MISMATCH_PATTERN =
  /PSYNC_S_SCHEMA|SCHEMA_MISMATCH|SchemaMismatch|schema mismatch|schema_mismatch|mismatched schema|schema version/i;

export function isSchemaMismatchError(error: unknown): boolean {
  const text = error instanceof Error ? `${error.name} ${error.message}` : String(error);
  return MISMATCH_PATTERN.test(text);
}

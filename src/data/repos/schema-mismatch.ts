/**
 * عدم تطابق مخطط قاعدة الجهاز مع مخطط التطبيق (بند 2 من المرحلة 1).
 * PowerSync بيرفض الاتصال لما المخطط يتغيّر، والخطأ ده لو اتبلع بيخلي التطبيق
 * يفضل «جاري المزامنة» للأبد من غير أي مخرج. بنسجّله هنا ونعرض كارت التصفير.
 */
const STORAGE_KEY = 'tally.schema_mismatch.v1';

export function markSchemaMismatch(message: string): void {
  try {
    localStorage.setItem(STORAGE_KEY, message.slice(0, 300));
  } catch {
    /* التخزين ممكن يكون ممنوع */
  }
}

export function clearSchemaMismatch(): void {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    /* ignore */
  }
}

export function readSchemaMismatch(): string | null {
  try {
    return localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

/** هل الخطأ ده عدم تطابق مخطط؟ (PowerSync بيرمي أسماء/رسائل مختلفة بين الإصدارات) */
export function isSchemaMismatchError(error: unknown): boolean {
  const text = error instanceof Error ? `${error.name} ${error.message}` : String(error);
  return /schema|PSYNC_S_SCHEMA|mismatch/i.test(text);
}

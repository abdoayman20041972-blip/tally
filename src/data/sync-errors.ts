/**
 * آخر مشكلة رفع اتصادت في الـconnector (خطأ بيانات دائم أو جدول غير متوقع).
 * بتتخزن محلياً عشان تظهر في «تفاصيل المزامنة» بدل ما الكتابة تضيع بصمت.
 */
const STORAGE_KEY = 'tally.sync_issue.v1';

export interface SyncIssue {
  at: string;
  message: string;
}

export function recordSyncIssue(message: string): void {
  try {
    const row: SyncIssue = { at: new Date().toISOString(), message: message.slice(0, 300) };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(row));
  } catch {
    /* التخزين ممكن يكون ممنوع — المشكلة اتسجلت في اللوج على أي حال */
  }
}

/** بيمسح آخر مشكلة — بيتنادى في المسح القسري بس. */
export function clearSyncIssue(): void {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    /* التخزين ممكن يكون ممنوع */
  }
}

export function readSyncIssue(): SyncIssue | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    const { at, message } = parsed as Partial<SyncIssue>;
    if (typeof at !== 'string' || typeof message !== 'string') return null;
    return { at, message };
  } catch {
    return null;
  }
}

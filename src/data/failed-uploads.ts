/**
 * قائمة «فشل رفعه» المحلية (مراجعة ميوز — حرج-2): الصفوف اللي استنفدت محاولاتها
 * أو رجعت بخطأ بيانات دائم. بتتعرض في «تفاصيل المزامنة» لحد ما المستخدم
 * يختار «حاول تاني» أو «تجاهل».
 */
const STORAGE_KEY = 'tally.failed_uploads.v1';
const MAX_ENTRIES = 50;

export interface FailedUpload {
  /** مفتاح فريد: الجدول + معرّف الصف. */
  key: string;
  at: string;
  op: string;
  table: string;
  rowId: string;
  data: Record<string, unknown>;
  message: string;
  attempts: number;
}

/** المفتاح: الجدول + الصف + نوع العملية، لأن PUT كامل وPATCH جزئي حاجتين مختلفتين. */
export function failedUploadKey(table: string, rowId: string, op = ''): string {
  return op ? `${table}:${rowId}:${op}` : `${table}:${rowId}`;
}

function isEntry(value: unknown): value is FailedUpload {
  if (!value || typeof value !== 'object') return false;
  const entry = value as Partial<Record<keyof FailedUpload, unknown>>;
  return (
    typeof entry.key === 'string' &&
    typeof entry.at === 'string' &&
    typeof entry.op === 'string' &&
    typeof entry.table === 'string' &&
    typeof entry.rowId === 'string' &&
    typeof entry.message === 'string' &&
    typeof entry.attempts === 'number' &&
    Boolean(entry.data) &&
    typeof entry.data === 'object'
  );
}

export function listFailedUploads(): FailedUpload[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter(isEntry) : [];
  } catch {
    return [];
  }
}

function write(entries: FailedUpload[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(entries.slice(0, MAX_ENTRIES)));
  } catch {
    /* التخزين ممكن يكون ممنوع */
  }
}

/** بيضيف صف للقائمة (أو بيحدّثه لو موجود بنفس المفتاح). */
export function recordFailedUpload(
  entry: Omit<FailedUpload, 'key' | 'at'> & { at?: string },
): FailedUpload {
  const existing = listFailedUploads().find(
    (item) => item.table === entry.table && item.rowId === entry.rowId && item.op === entry.op,
  );
  const full: FailedUpload = {
    ...entry,
    // الدمج مش الاستبدال: PUT كامل بعديه PATCH جزئي لنفس الصف لازم يحتفظوا بالحمولتين.
    data: { ...existing?.data, ...entry.data },
    key: failedUploadKey(entry.table, entry.rowId, entry.op),
    at: entry.at ?? existing?.at ?? new Date().toISOString(),
    message: entry.message.slice(0, 300),
  };
  write([full, ...listFailedUploads().filter((item) => item.key !== full.key)]);
  return full;
}

export function removeFailedUpload(key: string): void {
  write(listFailedUploads().filter((item) => item.key !== key));
}

/**
 * بيرجّع صفوف «فشل رفعه» اللي كانت موجودة قبل مسح محلي.
 * الخروج من حساب موقوف بيمسح بيانات الجهاز، والقايمة دي سجل الشغل اللي اترفض —
 * فبتتاخد نسخة قبل المسح وتترجع بعده. اللي اتسجل بعد النسخة بيفضل زي ما هو.
 */
export function restoreFailedUploads(entries: FailedUpload[]): void {
  if (entries.length === 0) return;
  const byKey = new Map<string, FailedUpload>();
  for (const entry of entries) byKey.set(entry.key, entry);
  for (const entry of listFailedUploads()) byKey.set(entry.key, entry);
  write([...byKey.values()].sort((a, b) => b.at.localeCompare(a.at)));
}

/** بتمسح القائمة كلها (بيتندى لما بيانات الجهاز تتمسح). */
export function clearFailedUploads(): void {
  // إزالة المفتاح مش كتابة []: بعد المسح القسري ما يفضلش أثر للقايمة.
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    /* التخزين ممكن يكون ممنوع */
  }
}

export function failedUploadCount(): number {
  return listFailedUploads().length;
}

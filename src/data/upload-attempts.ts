/**
 * عدّاد محاولات الرفع لكل صف (مراجعة ميوز — حرج-2).
 * الصف اللي بيفضل يفشل بخطأ مؤقت بيتحسب هنا؛ لما يوصل للحد بيتحول لقائمة
 * «فشل رفعه» والطابور بيكمّل بدل ما يعلّق للأبد.
 */
const STORAGE_KEY = 'tally.upload_attempts.v1';
const MAX_KEYS = 200;

type Attempts = Record<string, number>;

function read(): Attempts {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return {};
    const out: Attempts = {};
    for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof value === 'number' && Number.isFinite(value) && value > 0) out[key] = value;
    }
    return out;
  } catch {
    return {};
  }
}

function write(all: Attempts): void {
  try {
    const keys = Object.keys(all).slice(-MAX_KEYS);
    const trimmed: Attempts = {};
    for (const key of keys) trimmed[key] = all[key] as number;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(trimmed));
  } catch {
    /* التخزين ممكن يكون ممنوع — العدّاد بيضيع والمحاولة بتفضل شغالة */
  }
}

/** مفتاح الصف: الجدول + المعرّف. */
export function attemptKey(table: string, rowId: string): string {
  return `${table}:${rowId}`;
}

export function readAttempts(key: string): number {
  return read()[key] ?? 0;
}

/** بيزوّد المحاولة ويرجّع العدد الجديد. */
export function bumpUploadAttempt(key: string): number {
  const all = read();
  const next = (all[key] ?? 0) + 1;
  all[key] = next;
  write(all);
  return next;
}

export function clearAllUploadAttempts(): void {
  // إزالة المفتاح مش كتابة {} — المسح القسري المفروض مايسيبش أثر للعدّاد.
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    /* التخزين ممكن يكون ممنوع */
  }
}

export function clearUploadAttempt(key: string): void {
  const all = read();
  if (!(key in all)) return;
  delete all[key];
  write(all);
}

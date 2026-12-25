/**
 * تصنيف أخطاء رفع العمليات (خطة 7.9).
 * خطأ دائم = البيانات نفسها غلط، فإعادة المحاولة مش هتنجح أبداً → «فشل رفعه» فوراً.
 * الشبكة و5xx و401/403/408/429 مؤقتة: بتتعاد من غير حد، لأنها بترجع لوحدها.
 * صلاحيات (42501) / جدول ناقص (42P01) / مفتاح أجنبي (23503) مش «مؤقتة»: بتتحسب
 * بحد محاولات وبعدها «فشل رفعه» — الإعادة مش هتغيّر صلاحية ولا جدول، وكانت
 * بتعلّق رأس الطابور والمستخدم معاه.
 */
import { isAdminTable } from './admin-ops';

/**
 * أكواد Postgres اللي معناها إن الصف نفسه غلط.
 * 23503 (مفتاح أجنبي) مش هنا بقصد: ممكن الصف الأب لسه ما اترفعش، فالمحاولة تنجح بعدين.
 */
const PERMANENT_CODES = new Set(['23502', '23505', '23514', '22P02', '22001', '22003', 'PGRST204']);

/**
 * أكواد بتوصل غالباً مع 401/403/404 — ولو سيبنا فحص الحالة قبلها بتتحسب «مؤقتة»
 * وتتعاد للأبد. دي مش مشكلة توكن (PGRST301) ولا شبكة: نفس الصلاحية أو نفس الجدول
 * مش هيتغير بإعادة المحاولة، فبتتحسب بحد محاولات وبعدها «فشل رفعه».
 */
const BOUNDED_CODES = new Set(['42501', '42P01', '23503']);

/** حالات HTTP اللي بتبان 4xx بس معناها «جرّب تاني» مش «الصف غلط». */
const RETRYABLE_STATUSES = new Set([401, 403, 408, 425, 429]);

interface PostgrestLikeError {
  code?: string;
  message?: string;
  status?: number;
}

/** تصنيف ثلاثي: دائم، مؤقت (ما بيحرقش محاولات)، أو مش معروف (بيتحسب ويتحدد بعد 5). */
export type UploadErrorKind = 'permanent' | 'transient' | 'unknown';

/** أكواد SQLSTATE اللي معناها مشكلة اتصال/سيرفر مش بيانات. */
const TRANSIENT_CODE_PREFIXES = ['08', '40', '53', '57'];

/**
 * الأخطاء المؤقتة ما تحرقش عدّاد المحاولات: عطل نت نص دقيقة كان بيحوّل كل الصفوف
 * المعلقة لقائمة «فشل رفعه» والمستخدم يعيدها بإيده.
 */
export function classifyUploadError(error: unknown): UploadErrorKind {
  if (!error || typeof error !== 'object') return 'transient';
  const { code, status } = error as PostgrestLikeError;
  if (code && PERMANENT_CODES.has(code)) return 'permanent';
  // لازم قبل فحص الحالة: 42501 بييجي مع 401، و401 في القايمة «جرّب تاني».
  if (code && BOUNDED_CODES.has(code)) return 'unknown';
  if (typeof status === 'number') {
    if (status >= 500) return 'transient';
    if (RETRYABLE_STATUSES.has(status)) return 'transient';
    // 4xx من غير code = رفض نهائي (413، WAF، بوابة) — كان بيتعاد للأبد وبيعلّق رأس الطابور.
    if (status >= 400 && status < 500 && !code) return 'permanent';
  }
  // خطأ من غير status (شبكة أو مهلة): مؤقت.
  if (!code) return 'transient';
  // 42501/42P01/23503 كانت «مؤقتة» فبتتعاد للأبد وبتعلّق رأس الطابور والمستخدم معاه.
  // بقت «مش معروفة» = بتتحسب، وبعد 5 محاولات بتروح «فشل رفعه» بمخرج للمستخدم.
  if (TRANSIENT_CODE_PREFIXES.some((prefix) => code.startsWith(prefix))) return 'transient';
  if (code.startsWith('PGRST3')) return 'transient';
  return 'unknown';
}

/** قرار الرفع بعد فشل: نعيد، ولا نحوّل الصف لقائمة «فشل رفعه»؟ */
export type UploadDecision = 'retry' | 'dead-letter';

/**
 * المؤقت بيتعاد من غير حد (الشبكة بترجع لوحدها)، والدائم بيروح dead-letter فورًا،
 * والمش معروف بيتحسب: بعد `maxAttempts` بيروح dead-letter عشان مايحبسش الطابور.
 */
export function decideUploadFailure(
  kind: UploadErrorKind,
  attempts: number,
  maxAttempts = 5,
): UploadDecision {
  if (kind === 'transient') return 'retry';
  if (kind === 'permanent') return 'dead-letter';
  return attempts >= maxAttempts ? 'dead-letter' : 'retry';
}

export function isPermanentUploadError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const { code, status } = error as PostgrestLikeError;
  if (code && PERMANENT_CODES.has(code)) return true;
  if (typeof status !== 'number') return false;
  if (RETRYABLE_STATUSES.has(status)) return false;
  return status >= 400 && status < 500;
}

/** جدول التجربة الوحيد المسموح بالرفع في المرحلة 0. */
export const POC_TABLE = 'poc_notes';

/**
 * العمليات المسموحة في المرحلة 0: upsert وupdate بس.
 * الحذف ممنوع على أي جدول (خطة 5.1: التصحيح بقيد عكسي)، فلو وصلت عملية delete
 * بتبقى خطأ برمجي — بنوقف الطابور بدل ما نبلعها ونكمّل كأنها اتنفذت.
 */
export function rejectUploadOp(op: { op: string; table: string; id: string }): string | null {
  // الجداول الإدارية (أجهزة/إعدادات/صلاحيات) بتروح `apply_operation` في الـconnector.
  const allowed = op.table === POC_TABLE || isAdminTable(op.table);
  if (!allowed) return `unexpected-table:${op.table}`;
  if (op.op === 'DELETE') return `unexpected-delete:${op.table}:${op.id}`;
  return null;
}

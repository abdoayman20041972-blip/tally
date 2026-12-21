/**
 * تصنيف أخطاء رفع العمليات (خطة 7.9).
 * خطأ دائم = البيانات نفسها غلط، فإعادة المحاولة مش هتنجح أبداً.
 * أي خطأ تاني — شبكة، 403، 408، 429، صلاحيات (42501)، جدول مش موجود (42P01) —
 * بيتعاد: الصف بيفضل في الطابور بدل ما يتشال من غير ما يوصل السيرفر.
 */

/**
 * أكواد Postgres اللي معناها إن الصف نفسه غلط.
 * 23503 (مفتاح أجنبي) مش هنا بقصد: ممكن الصف الأب لسه ما اترفعش، فالمحاولة تنجح بعدين.
 */
const PERMANENT_CODES = new Set(['23502', '23505', '23514', '22P02', '22001', '22003', 'PGRST204']);

/** حالات HTTP اللي بتبان 4xx بس معناها «جرّب تاني» مش «الصف غلط». */
const RETRYABLE_STATUSES = new Set([401, 403, 408, 425, 429]);

interface PostgrestLikeError {
  code?: string;
  message?: string;
  status?: number;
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
  if (op.table !== POC_TABLE) return `unexpected-table:${op.table}`;
  if (op.op === 'DELETE') return `unexpected-delete:${op.table}:${op.id}`;
  return null;
}

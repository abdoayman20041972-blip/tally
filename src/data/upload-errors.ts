/**
 * تصنيف أخطاء رفع العمليات (خطة 7.9).
 * خطأ دائم = البيانات نفسها غلط، فإعادة المحاولة مش هتنجح أبداً.
 * أي خطأ تاني — شبكة، 403، 408، 429، صلاحيات (42501)، جدول مش موجود (42P01) —
 * بيتعاد: الصف بيفضل في الطابور بدل ما يتشال من غير ما يوصل السيرفر.
 */

/** أكواد Postgres اللي معناها إن الصف نفسه غلط. */
const PERMANENT_CODES = new Set(['23502', '23503', '23505', '23514', '22P02']);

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

/**
 * إشارة آخر فشل رفع: مؤقت (شبكة) ولا مشكلة حقيقية.
 *
 * PowerSync بيحط نص آخر خطأ في `currentStatus.uploadError` لأي فشل، والشارة كانت
 * بتترجم ده على طول لـ«مشكلة» — فنت واقف يرجع، أول محاولة رفع ترمي
 * `TypeError: Failed to fetch`، الشارة تنقلب «مشكلة» لحظة وبعدين ترجع «متزامنة»
 * لوحدها. الفشل المؤقت مش مشكلة محتاجة تدخّل: الشارة تفضل «بتزامن» لحد ما تنجح.
 *
 * الـconnector هو اللي بيصنّف (شوف upload-errors.ts)، والواجهة بتقرا من هنا.
 */
export type UploadLevel = 'clear' | 'transient' | 'problem';

let level: UploadLevel = 'clear';
const listeners = new Set<() => void>();

function setLevel(next: UploadLevel): void {
  if (level === next) return;
  level = next;
  for (const listener of listeners) listener();
}

/** فشل شبكة/سيرفر مؤقت — بيتشال أول ما رفع ينجح. */
export function markTransientUploadFailure(): void {
  setLevel('transient');
}

/** فشل محتاج تدخّل: بيانات غلط، صف مرفوض، dead-letter. */
export function markUploadProblem(): void {
  setLevel('problem');
}

/** رفع ناجح — بيرجّع الشارة لحالتها الطبيعية. */
export function markUploadOk(): void {
  setLevel('clear');
}

export function readUploadLevel(): UploadLevel {
  return level;
}

/** للمسح القسري: الحالة المحلية دي مش جزء من بيانات الجهاز، بس بنصفّرها معاه. */
export function resetUploadLevel(): void {
  setLevel('clear');
}

export function watchUploadLevel(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

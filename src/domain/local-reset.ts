/**
 * قرار تصفير البيانات المحلية (بند 2 من المرحلة 1).
 * التصفير بيمسح الطابور غير المرفوع، فممنوع يحصل قبل ما الطابور يترفع بالكامل.
 * الدالة نقية: بتاخد عدد العمليات المعلّقة وبترجّع القرار والسبب.
 */
export type PendingCount = number | 'unknown';

export type LocalResetDecision =
  { allowed: true } | { allowed: false; reason: 'pending' | 'unknown'; pending: PendingCount };

export function decideLocalReset(pending: PendingCount): LocalResetDecision {
  if (pending === 'unknown') return { allowed: false, reason: 'unknown', pending };
  if (pending > 0) return { allowed: false, reason: 'pending', pending };
  return { allowed: true };
}

/** نص التحذير قبل التصفير: بيقول بالظبط إيه اللي هيتمسح وإيه اللي هيفضل. */
export function localResetWarning(pending: PendingCount): string {
  if (pending === 'unknown') {
    return 'مش قادرين نتأكد إن كل حاجة اترفعت. استنى النت وجرّب تاني قبل التحديث.';
  }
  if (pending > 0) {
    return `فيه ${pending} عملية لسه ما اترفعتش. التحديث بيتمسحها، فاستنى النت الأول.`;
  }
  return 'كل حاجة اترفعت. التحديث هيعيد تحميل البيانات من السيرفر، وعداد الفواتير وكود الجهاز بيترجعوا زي ما هما.';
}

/**
 * حالة كارت التصفير في الواجهة — دالة نقية عشان تتختبر من غير React.
 * تلات حالات: مسموح، معلّق بعدد، والعدد مش معروف.
 */
export type ResetCardState = {
  canReset: boolean;
  tone: 'success' | 'warning';
  message: string;
};

export function resetCardState(pending: PendingCount): ResetCardState {
  const decision = decideLocalReset(pending);
  return {
    canReset: decision.allowed,
    tone: decision.allowed ? 'success' : 'warning',
    message: localResetWarning(pending),
  };
}

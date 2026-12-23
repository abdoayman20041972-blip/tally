/**
 * قرار تصفير البيانات المحلية (بند 2 من المرحلة 1).
 * التصفير بيمسح الطابور غير المرفوع، فممنوع يحصل قبل ما الطابور يترفع بالكامل.
 * الدالة نقية: بتاخد عدد العمليات المعلّقة وبترجّع القرار والسبب.
 */
export type PendingCount = number | 'unknown';

/** العداد ضاع في تصفير سابق: مفيش تصفير تاني لحد ما المالك يتصرف. */
export type ResetBlocker = 'pending' | 'unknown' | 'counter_lost';

export type LocalResetDecision =
  { allowed: true } | { allowed: false; reason: ResetBlocker; pending: PendingCount };

export function decideLocalReset(pending: PendingCount, counterLost = false): LocalResetDecision {
  if (counterLost) return { allowed: false, reason: 'counter_lost', pending };
  if (pending === 'unknown') return { allowed: false, reason: 'unknown', pending };
  if (pending > 0) return { allowed: false, reason: 'pending', pending };
  return { allowed: true };
}

/** نص التحذير قبل التصفير: بيقول بالظبط إيه اللي هيتمسح وإيه اللي هيفضل. */
export function localResetWarning(pending: PendingCount, counterLost = false): string {
  if (counterLost) {
    return 'عداد الفواتير ضاع في تصفير سابق. ما تعملش تصفير تاني — كلّم المالك.';
  }
  if (pending === 'unknown') {
    return 'مش قادرين نتأكد إن كل حاجة اترفعت. استنى النت وجرّب تاني قبل إعادة التحميل.';
  }
  if (pending > 0) {
    return `فيه ${pending} عملية لسه ما اترفعتش. إعادة التحميل بتتمسحها، فاستنى النت الأول.`;
  }
  return 'كل حاجة اترفعت. إعادة التحميل بتجيب البيانات من السيرفر من جديد، وعداد الفواتير وكود الجهاز بيرجعوا زي ما هما.';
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

export function resetCardState(pending: PendingCount, counterLost = false): ResetCardState {
  const decision = decideLocalReset(pending, counterLost);
  return {
    canReset: decision.allowed,
    tone: decision.allowed ? 'success' : 'warning',
    message: localResetWarning(pending, counterLost),
  };
}

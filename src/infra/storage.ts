/**
 * تخزين دائم للبيانات المحلية (خطة 11.1): من غير `persist()` المتصفح ممكن يمسح
 * قاعدة الجهاز تحت ضغط المساحة، والكاشير يخسر فواتيره الأوفلاين.
 */
export async function requestPersistentStorage(): Promise<boolean> {
  try {
    if (typeof navigator === 'undefined' || !navigator.storage?.persist) return false;
    if (await navigator.storage.persisted()) return true;
    return await navigator.storage.persist();
  } catch {
    return false;
  }
}

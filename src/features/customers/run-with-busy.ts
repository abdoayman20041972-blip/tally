/**
 * تنفيذ إجراء من الشاشة مع مؤشر انشغال ورسالة نجاح/فشل — مقسومة من
 * `CustomersPage` عشان الملف يفضل تحت حد الـ300 سطر.
 */
import { t } from '../../i18n/ar';
import { toastStore } from '../../ui/toast-store';

export async function runWithBusy(
  key: string,
  work: () => Promise<unknown>,
  done: string,
  setBusyId: (key: string | null) => void,
  reload: () => void,
): Promise<void> {
  setBusyId(key);
  try {
    await work();
    toastStore.push(done, { tone: 'success' });
    reload();
  } catch {
    toastStore.push(t('customerSaveFailed'), { tone: 'danger' });
  } finally {
    setBusyId(null);
  }
}

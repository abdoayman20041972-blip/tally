/** نص عربي لأكواد رفض apply_operation (بند 3، ملاحظة 7). */
import { t } from '../i18n/ar';
import { rejectionKey } from '../data/admin-ops';

const ARABIC = /[\u0600-\u06FF]/;

export function rejectionText(message: string): string {
  // رسائل قديمة/غير معروفة بنعرضها زي ما هي، وأكواد الرفض بتتحول لنص عربي.
  if (ARABIC.test(message)) return message;
  const key = rejectionKey(message);
  return t(key as Parameters<typeof t>[0]);
}

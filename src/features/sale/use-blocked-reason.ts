/**
 * سبب منع إضافة السطر في شاشة البيع — بيتقال للمستخدم، مش بيتبلع.
 *
 * أشهر حالة: صنف سعره صفر (كل أصناف المحل لسه من غير سعر) — والحمولة كانت
 * بترفض قبل أي كتابة، فما كانش بيوصل للسيرفر ولا عملية. والتانية: رفض من
 * السيرفر على آخر عملية (زي «الفاتورة مش مفتوحة»).
 */
import { t } from '../../i18n/ar';
import type { ProductRow } from '../../data/repos/products';
import { errorCodeKey } from './sale-errors';

export interface BlockedReason {
  text: string | null;
  /** السبب سعر ناقص ⇒ الشاشة بتعرض طريق لشاشة الأسعار. */
  noPrice: boolean;
}

export function useBlockedReason(
  selected: ProductRow | null,
  rejectReason: string | null,
): BlockedReason {
  const noPrice = selected !== null && selected.price <= 0;
  if (noPrice && selected) return { text: t('saleErrNoPrice', { name: selected.name }), noPrice };
  if (rejectReason) return { text: t(errorCodeKey(rejectReason)), noPrice: false };
  return { text: null, noPrice: false };
}

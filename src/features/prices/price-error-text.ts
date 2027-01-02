/** نص خطأ إدخال السعر — مشترك بين شاشة الأسعار وورقة تعديل سعر الصنف. */
import { t } from '../../i18n/ar';
import type { PriceError } from '../../domain/prices';

export function priceErrorText(error: PriceError): string {
  if (error === 'empty') return t('pricesErrorEmpty');
  if (error === 'ambiguous') return t('pricesErrorAmbiguous');
  if (error === 'shape') return t('pricesErrorShape');
  if (error === 'min') return t('pricesErrorMin');
  return t('pricesErrorMax');
}

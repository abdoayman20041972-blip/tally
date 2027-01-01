/** مسار /sale — الحارس (صلاحية sale_open) والشاشة (بند 6). */
import { ScreenGate } from '../permissions/ScreenGate';
import { usePermissions } from '../permissions/usePermissions';
import { SaleScreen } from './SaleScreen';
import { saleSource } from './sale-source';

/**
 * مفيش بوابة جهاز قبل البيع: الهوية بالإيميل وكلمة السر (قرار المستخدم
 * 30 ديسمبر 2026)، ومفيش كود جهاز بيمنع أي بيع. تتبّع الجهاز باقي للتشخيص
 * وترقيم الفواتير بس.
 */
export function SalePage() {
  // تعديل سعر الصنف من شاشة البيع عملية `set_prices`، ومسموحة لصاحب
  // `daily_prices` بس (المالك دايمًا). غير كده الخانة للعرض والزر مش موجود.
  const permissions = usePermissions();

  return (
    <ScreenGate permission="sale_open">
      <SaleScreen source={saleSource} canEditPrice={permissions.can('daily_prices')} />
    </ScreenGate>
  );
}

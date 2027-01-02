/** مسار /sale — الحارس (صلاحية sale_open) والشاشة (بند 6). */
import { ScreenGate } from '../permissions/ScreenGate';
import { SaleScreen } from './SaleScreen';
import { saleSource } from './sale-source';
import { usePermissions } from '../permissions/usePermissions';

/**
 * مفيش بوابة جهاز قبل البيع: الهوية بالإيميل وكلمة السر (قرار المستخدم
 * 30 ديسمبر 2026)، ومفيش كود جهاز بيمنع أي بيع. تتبّع الجهاز باقي للتشخيص
 * وترقيم الفواتير بس.
 */
export function SalePage() {
  // تعديل السعر من الشاشة نفس صلاحية شاشة الأسعار (`daily_prices`): الكاشير
  // من غيرها ما يشوفش الزر، والبوابة والسيرفر بيرفضوا العملية أصلًا.
  const permissions = usePermissions();
  return (
    <ScreenGate permission="sale_open">
      <SaleScreen source={saleSource} canEditPrice={permissions.can('daily_prices')} />
    </ScreenGate>
  );
}

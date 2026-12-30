/**
 * مسار /sale — الحارس (صلاحية sale_open) والشاشة.
 *
 * بوابة الجهاز اتشالت (قرار المستخدم، 30 ديسمبر): مفيش تسجيل أجهزة خالص،
 * والهوية بالإيميل وكلمة السر. الكاشير بيدخل ويبيع من أي جهاز.
 */
import { ScreenGate } from '../permissions/ScreenGate';
import { SaleScreen } from './SaleScreen';
import { saleSource } from './sale-source';

export function SalePage() {
  return (
    <ScreenGate permission="sale_open">
      <SaleScreen source={saleSource} />
    </ScreenGate>
  );
}

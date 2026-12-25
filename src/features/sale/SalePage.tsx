/** مسار /sale — الحارس (صلاحية sale_open) والشاشة (بند 6). */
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

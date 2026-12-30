/** مسار /sale — الحارس (صلاحية sale_open) والشاشة (بند 6). */
import { ScreenGate } from '../permissions/ScreenGate';
import { SaleDeviceGate } from './SaleDeviceGate';
import { SaleScreen } from './SaleScreen';
import { saleSource } from './sale-source';

export function SalePage() {
  return (
    <ScreenGate permission="sale_open">
      <SaleDeviceGate>
        <SaleScreen source={saleSource} />
      </SaleDeviceGate>
    </ScreenGate>
  );
}

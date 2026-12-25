/** مسار /sale — الحارس (صلاحية sale_open)، بوابة الجهاز، والشاشة (بند 6). */
import { ScreenGate } from '../permissions/ScreenGate';
import { SaleDeviceGate } from './SaleDeviceGate';
import { SaleScreen } from './SaleScreen';
import { saleSource } from './sale-source';
import { useDeviceGate } from './use-device-gate';

export function SalePage() {
  const { gate } = useDeviceGate();
  if (gate !== 'ready') return <SaleDeviceGate gate={gate} />;
  return (
    <ScreenGate permission="sale_open">
      <SaleScreen source={saleSource} />
    </ScreenGate>
  );
}

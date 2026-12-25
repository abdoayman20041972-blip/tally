/** مسار /prices — الحارس (صلاحية daily_prices) والشاشة (بند 7). */
import { ScreenGate } from '../permissions/ScreenGate';
import { PricesScreen } from './PricesScreen';
import { pricesSource } from './prices-source';

export function PricesPage() {
  return (
    <ScreenGate permission="daily_prices">
      <PricesScreen source={pricesSource} />
    </ScreenGate>
  );
}

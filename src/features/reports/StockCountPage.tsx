/** مسار /reports/count — الجرد، للمالك بس (بند 3): الكاشير ممنوع من الشاشة والرابط. */
import { ScreenGate } from '../permissions/ScreenGate';
import { StockCountScreen } from './StockCountScreen';
import { reportsSource } from './reports-source';

export function StockCountPage() {
  return (
    <ScreenGate ownerOnly>
      <StockCountScreen source={reportsSource} />
    </ScreenGate>
  );
}

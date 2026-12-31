/** مسار /prices — الحارس (صلاحية daily_prices) والشاشة (بند 7). */
import { useLocation } from 'react-router-dom';
import { ScreenGate } from '../permissions/ScreenGate';
import { PricesScreen } from './PricesScreen';
import { pricesSource } from './prices-source';

export function PricesPage() {
  // جاي من تفاصيل دفعة الأسعار في سجل العمليات: الصنف بيتعلّم ويتظبط عليه.
  const state = useLocation().state as { highlight?: string } | null;
  return (
    <ScreenGate permission="daily_prices">
      <PricesScreen source={pricesSource} highlightId={state?.highlight ?? null} />
    </ScreenGate>
  );
}

/** مسار /reports/day — ملخص اليوم، للمالك بس (بند 4). */
import { ScreenGate } from '../permissions/ScreenGate';
import { DailySummaryScreen } from './DailySummaryScreen';
import { reportsSource } from './reports-source';

export function DailySummaryPage() {
  return (
    <ScreenGate ownerOnly>
      <DailySummaryScreen source={reportsSource} />
    </ScreenGate>
  );
}

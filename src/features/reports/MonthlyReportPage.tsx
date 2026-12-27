/** مسار /reports/month — التقرير الشهري، للمالك بس (بند 5). */
import { ScreenGate } from '../permissions/ScreenGate';
import { MonthlyReportScreen } from './MonthlyReportScreen';
import { reportsSource } from './reports-source';

export function MonthlyReportPage() {
  return (
    <ScreenGate ownerOnly>
      <MonthlyReportScreen source={reportsSource} />
    </ScreenGate>
  );
}

/**
 * شاشات التقارير في المعرض البصري (بند 7 من المرحلة 7): التقرير الشهري،
 * الجرد، وكشف الحساب — بنفس مكوّنات التطبيق ومصدر بيانات ثابت.
 */
import { MonthlyReportScreen } from '../features/reports/MonthlyReportScreen';
import { StockCountScreen } from '../features/reports/StockCountScreen';
import { StatementSheet } from '../features/reports/StatementSheet';
import { demoReportsSource } from './fake-reports';

export function MonthlyReportDemo() {
  return (
    <div className="page">
      <MonthlyReportScreen source={demoReportsSource} />
    </div>
  );
}

export function StockCountDemo() {
  return (
    <div className="page">
      <StockCountScreen source={demoReportsSource} />
    </div>
  );
}

export function StatementDemo() {
  return (
    <div className="page">
      <StatementSheet source={demoReportsSource} />
    </div>
  );
}

import { Route } from 'react-router-dom';
import { RequireSession } from '../features/auth/RequireSession';
import { DailySummaryPage } from '../features/reports/DailySummaryPage';
import { MonthlyReportPage } from '../features/reports/MonthlyReportPage';
import { StockCountPage } from '../features/reports/StockCountPage';
import { StatementPage } from '../features/reports/StatementPage';

/**
 * مسارات المرحلة 6 (التقارير والجرد). منفصلة عن `routes.tsx` عشان الملف يفضل
 * تحت حد الـ300 سطر (`tests/unit/rules.test.ts`)، والحارس جوه كل صفحة
 * (`ScreenGate`): الجرد والتقارير للمالك، وكشف الحساب لأي عضو نشط.
 */
export function ReportRoutes() {
  return (
    <>
      <Route
        path="/reports/day"
        element={
          <RequireSession>
            <DailySummaryPage />
          </RequireSession>
        }
      />
      <Route
        path="/reports/month"
        element={
          <RequireSession>
            <MonthlyReportPage />
          </RequireSession>
        }
      />
      <Route
        path="/reports/count"
        element={
          <RequireSession>
            <StockCountPage />
          </RequireSession>
        }
      />
      <Route
        path="/reports/statement"
        element={
          <RequireSession>
            <StatementPage />
          </RequireSession>
        }
      />
    </>
  );
}

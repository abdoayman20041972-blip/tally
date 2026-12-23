import { Route, Routes } from 'react-router-dom';
import { HomePage } from './features/home/HomePage';
import { PocPage } from './features/poc/PocPage';
import { LogsPage } from './features/logs/LogsPage';
import { NotFoundPage } from './features/home/NotFoundPage';
import { LoginPage } from './features/auth/LoginPage';
import { RequireSession } from './features/auth/RequireSession';
import { RequireOwner } from './features/auth/RequireOwner';
import { PermissionsPage } from './features/owner/PermissionsPage';
import { CashiersPage } from './features/owner/CashiersPage';
import { SettingsPage } from './features/settings/SettingsPage';

/** مسارات المرحلة 0 + الدخول (المرحلة 1، بند 5). */
export function AppRoutes() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route
        path="/"
        element={
          <RequireSession>
            <HomePage />
          </RequireSession>
        }
      />
      {/* أدوات المالك (مسح بيانات الجهاز، بوابة الصلاحيات) — الكاشير ما يدخلش. */}
      <Route
        path="/poc"
        element={
          <RequireSession>
            <RequireOwner>
              <PocPage />
            </RequireOwner>
          </RequireSession>
        }
      />
      <Route
        path="/settings"
        element={
          <RequireSession>
            <SettingsPage />
          </RequireSession>
        }
      />
      <Route
        path="/cashiers"
        element={
          <RequireSession>
            <CashiersPage />
          </RequireSession>
        }
      />
      <Route
        path="/permissions"
        element={
          <RequireSession>
            <PermissionsPage />
          </RequireSession>
        }
      />
      <Route
        path="/logs"
        element={
          <RequireSession>
            <LogsPage />
          </RequireSession>
        }
      />
      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  );
}

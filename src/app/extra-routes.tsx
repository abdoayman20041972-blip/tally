import { lazy, Suspense } from 'react';
import { Route } from 'react-router-dom';
import { RequireSession } from '../features/auth/RequireSession';
import { RequireOwner } from '../features/auth/RequireOwner';
import { LogsPage } from '../features/logs/LogsPage';
import { AboutBuildPage } from '../features/home/AboutBuildPage';

/**
 * مسارات المالك والأسطح التطويرية (29 ديسمبر). منفصلة عن `routes.tsx` بنفس
 * سبب `report-routes.tsx`: الملف يفضل تحت حد الـ300 سطر.
 *
 * «تجربة المزامنة» مسار تطوير بس — الفرع الميت بيتشال من بناء الإنتاج،
 * والشاشة مش في التنقل ولا في الإعدادات. «سجل الأخطاء» اتضم لأخطاء الأجهزة
 * (مالك بس)، و«عن النسخة» شاشة معلومات البناء للمالك.
 */
const DevPocPage = import.meta.env.DEV
  ? lazy(() => import('../features/poc/PocPage').then((mod) => ({ default: mod.PocPage })))
  : null;

export function extraRoutes() {
  return (
    <>
      {DevPocPage ? (
        <Route
          path="/poc"
          element={
            <RequireSession>
              <RequireOwner>
                <Suspense fallback={null}>
                  <DevPocPage />
                </Suspense>
              </RequireOwner>
            </RequireSession>
          }
        />
      ) : null}
      <Route
        path="/logs"
        element={
          <RequireSession>
            <RequireOwner>
              <LogsPage />
            </RequireOwner>
          </RequireSession>
        }
      />
      <Route
        path="/about"
        element={
          <RequireSession>
            <RequireOwner>
              <AboutBuildPage />
            </RequireOwner>
          </RequireSession>
        }
      />
    </>
  );
}

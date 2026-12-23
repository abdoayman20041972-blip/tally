import { Route, Routes } from 'react-router-dom';
import { HomePage } from './features/home/HomePage';
import { PocPage } from './features/poc/PocPage';
import { LogsPage } from './features/logs/LogsPage';
import { NotFoundPage } from './features/home/NotFoundPage';
import { LoginPage } from './features/auth/LoginPage';
import { RequireSession } from './features/auth/RequireSession';
import { PermissionsPage } from './features/owner/PermissionsPage';
import { CashiersPage } from './features/owner/CashiersPage';
import { SettingsPage } from './features/settings/SettingsPage';
import { OperationsPage } from './features/operations/OperationsPage';
import { PricesPendingPage, ProductsPendingPage } from './features/phase2/pending-pages';
import { UiGalleryPage } from './features/ui-gallery/UiGalleryPage';
import { CustomersPage } from './features/customers/CustomersPage';
import { CustomersPreviewPage } from './features/customers/CustomersPreviewPage';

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
      {/* تجربة المزامنة مفتوحة لكل دور داخل دلوقتي (قرار 23 ديسمبر): قبول
          المرحلة 1 محتاج سطح كتابة على جهاز الكاشير. أدواتها الخطرة لازم ترجع
          للمالك قبل الإنتاج — البند والسبب في DEBT.md. */}
      <Route
        path="/poc"
        element={
          <RequireSession>
            <PocPage />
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
      {/* سجل العمليات: متاح لكل دور من الإعدادات، واللي بيشوفه محكوم بالصلاحية
          على السيرفر (0028) — الكاشير صفوفه هو، والمالك أو الممنوح الكل. */}
      <Route
        path="/operations"
        element={
          <RequireSession>
            <OperationsPage />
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
      {/* مداخل المرحلة 2: «الأصناف» للمالك بس و«الأسعار» حسب daily_prices.
          الحارس جوه الصفحة نفسها عشان يقرا نفس مصدر التنقل. */}
      <Route
        path="/products"
        element={
          <RequireSession>
            <ProductsPendingPage />
          </RequireSession>
        }
      />
      <Route
        path="/prices"
        element={
          <RequireSession>
            <PricesPendingPage />
          </RequireSession>
        }
      />
      {/* العملاء: للدورين (القراءة والإضافة حسب add_customer)، وحد الدين
          والرصيد الافتتاحي للمالك بس جوه الشاشة. */}
      <Route
        path="/customers"
        element={
          <RequireSession>
            <CustomersPage />
          </RequireSession>
        }
      />
      {/* معرض شاشة العملاء للمطورين: نفس مكوّن العرض ببيانات ثابتة. */}
      <Route path="/customers-preview" element={<CustomersPreviewPage />} />
      {/* معرض مكتبة الواجهة للمطورين: مفيش بيانات محل ومفيش جلسة مطلوبة. */}
      <Route path="/ui" element={<UiGalleryPage />} />
      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  );
}

import { lazy, Suspense } from 'react';
import { Route, Routes } from 'react-router-dom';
import { HomePage } from './features/home/HomePage';
import { AboutBuildPage } from './features/home/AboutBuildPage';
import { LogsPage } from './features/logs/LogsPage';
import { ClientErrorsPage } from './features/logs/ClientErrorsPage';
import { NotFoundPage } from './features/home/NotFoundPage';
import { LoginPage } from './features/auth/LoginPage';
import { RequireSession } from './features/auth/RequireSession';
import { RequireOwner } from './features/auth/RequireOwner';
import { PermissionsPage } from './features/owner/PermissionsPage';
import { CashiersPage } from './features/owner/CashiersPage';
import { SettingsPage } from './features/settings/SettingsPage';
import { OperationsPage } from './features/operations/OperationsPage';
import { PricesPage } from './features/prices/PricesPage';
import { ProductsPage } from './features/products/ProductsPage';
import { ReviewPage } from './features/review/ReviewPage';
import { CustomersPage } from './features/customers/CustomersPage';
import { SalePage } from './features/sale/SalePage';
import { InvoicesPage } from './features/invoices/InvoicesPage';
import { CashierDaySummary } from './features/sale/CashierDaySummary';
import { DeviceSetupPage } from './features/device/DeviceSetupPage';
import { SuppliersPage } from './features/suppliers/SuppliersPage';
import { SupplierStatementPage } from './features/suppliers/SupplierStatementPage';
import { ExpensesPage } from './features/expenses/ExpensesPage';
import { WastePage } from './features/waste/WastePage';
import { EditSalePage } from './features/sale/EditSalePage';
import { AuditFlagsPage } from './features/audit/AuditFlagsPage';
import { reportRoutes } from './app/report-routes';

/**
 * معارض التطوير (`/ui` و`/customers-preview`): مسارات للمطورين بس.
 *
 * `import.meta.env.DEV` بيبقى `false` وقت البناء، فالفرع ده بيتشال وموديولات
 * المعارض ما بتدخلش `dist` خالص (تحميل ديناميكي جوّه فرع ميت). في التطوير
 * بتفضل شغالة زي ما هي. `scripts/check-dist.mjs` بيتأكد من ده بعد البناء.
 */
const DevPocPage = import.meta.env.DEV
  ? lazy(() =>
      import('./features/poc/PocPage').then((mod) => ({ default: mod.PocPage })),
    )
  : null;
const DevUiGallery = import.meta.env.DEV
  ? lazy(() =>
      import('./features/ui-gallery/UiGalleryPage').then((mod) => ({ default: mod.UiGalleryPage })),
    )
  : null;
const DevCustomersPreview = import.meta.env.DEV
  ? lazy(() =>
      import('./features/customers/CustomersPreviewPage').then((mod) => ({
        default: mod.CustomersPreviewPage,
      })),
    )
  : null;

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
      {/* تجربة المزامنة: مسار تطوير بس (٢٩ ديسمبر). الشاشة اتشالت من التنقل ومن
          الإعدادات، والمسح القسري/إعادة التحميل بقوا في كارت الإعدادات للمالك
          وبوابة المخطط. الفرع الميت ده بيتشال من بناء الإنتاج. */}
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
        path="/about"
        element={
          <RequireSession>
            <RequireOwner>
              <AboutBuildPage />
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
      {/* سجل الأخطاء المحلي: اتشال من التنقل واتضم لأخطاء الأجهزة — المالك بس. */}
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
      {/* أخطاء الأجهزة (المرحلة 7ب، بند 6): المالك بس — المسار والسياسة على
          السيرفر (0090) الاتنين بيحرسوا القراءة. */}
      <Route
        path="/client-errors"
        element={
          <RequireSession>
            <RequireOwner>
              <ClientErrorsPage />
            </RequireOwner>
          </RequireSession>
        }
      />
      {/* مداخل المرحلة 2: «الأصناف» للمالك بس و«الأسعار» حسب daily_prices.
          الحارس جوه الصفحة نفسها عشان يقرا نفس مصدر التنقل. */}
      <Route
        path="/products"
        element={
          <RequireSession>
            <ProductsPage />
          </RequireSession>
        }
      />
      <Route
        path="/prices"
        element={
          <RequireSession>
            <PricesPage />
          </RequireSession>
        }
      />
      {/* مراجعة العمليات (بند 9): قرار المالك على اللي راح review. الحارس جوه
          الصفحة نفسها — المالك بس، والكاشير بيرجع للرئيسية. */}
      <Route
        path="/review"
        element={
          <RequireSession>
            <ReviewPage />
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
      {/* المرحلة 3: البيع (صلاحية sale_open)، الفواتير (كل الأدوار)، وإعداد
          الجهاز (أول دخول — الشاشة نفسها بتقترح الكود). */}
      <Route
        path="/sale"
        element={
          <RequireSession>
            <SalePage />
          </RequireSession>
        }
      />
      <Route
        path="/invoices"
        element={
          <RequireSession>
            <InvoicesPage />
          </RequireSession>
        }
      />
      {/* ملخص اليوم (بند 11): كان مبني ومش موصول بأي مسار — كاشير من غير
          إجمالي يومه ما يقدرش يقفل وردية بأمانة. */}
      <Route
        path="/day"
        element={
          <RequireSession>
            <CashierDaySummary />
          </RequireSession>
        }
      />
      <Route
        path="/device"
        element={
          <RequireSession>
            <DeviceSetupPage />
          </RequireSession>
        }
      />
      {/* المرحلة 5: الموردين وكشف الحساب، المصروفات، والهالك. القراءة والكتابة
          محكومة بالصلاحية على السيرفر (0064) وفي المدخل نفسه. */}
      <Route
        path="/suppliers"
        element={
          <RequireSession>
            <SuppliersPage />
          </RequireSession>
        }
      />
      <Route
        path="/suppliers/:supplierId"
        element={
          <RequireSession>
            <SupplierStatementPage />
          </RequireSession>
        }
      />
      <Route
        path="/expenses"
        element={
          <RequireSession>
            <ExpensesPage />
          </RequireSession>
        }
      />
      <Route
        path="/waste"
        element={
          <RequireSession>
            <WastePage />
          </RequireSession>
        }
      />
      {/* تعديل الفاتورة (المرحلة 4، بند 5): الحارس جوه الصفحة — الملكية
          والصلاحيات والمهلة محسومة على السيرفر. */}
      <Route
        path="/invoices/:id/edit"
        element={
          <RequireSession>
            <EditSalePage />
          </RequireSession>
        }
      />
      {/* «ملغية ومعدلة» (بند 8): أربع تابات، والصفوف اللي بتوصل محكومة بسياسة
          السيرفر (0078) — الكاشير مش بيشوف تاريخ غيره. */}
      <Route
        path="/audit"
        element={
          <RequireSession>
            <AuditFlagsPage />
          </RequireSession>
        }
      />
      {/* معارض التطوير: مابتتبنيش في الإنتاج (شوف DevUiGallery فوق). */}
      {DevCustomersPreview ? (
        <Route
          path="/customers-preview"
          element={
            <Suspense fallback={null}>
              <DevCustomersPreview />
            </Suspense>
          }
        />
      ) : null}
      {DevUiGallery ? (
        <Route
          path="/ui"
          element={
            <Suspense fallback={null}>
              <DevUiGallery />
            </Suspense>
          }
        />
      ) : null}
      {reportRoutes()}
      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  );
}

import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { initUiPrefs } from './app/ui-prefs';
import { logError } from './infra/logger';
import { installStyleGuard } from './infra/style-guard';
import { startClientErrorUpload } from './data/client-errors-boot';
import { requestPersistentStorage } from './infra/storage';
import './theme/tokens.css';
import './styles/base.css';
import './styles/components.css';
import './styles/page-head.css';
import './styles/forms.css';
import './styles/auth.css';
import './styles/panels.css';
import './styles/ui-kit.css';
import './styles/ui-kit-states.css';
import './styles/phase2-screens.css';
import './styles/review.css';
import './styles/customers.css';
import './styles/phase3-screens.css';
import './styles/phase3-sale-entry.css';
import './styles/sale-simple.css';
import './styles/price-edit.css';
import './styles/sale-simple-invoice.css';
import './styles/sale-refine.css';
import './styles/phase3-sale-extra.css';
import './styles/phase3-ops-detail.css';
import './styles/phase3-invoices.css';
import './styles/receipt-cols.css';
import './styles/users.css';
import './styles/statement.css';
import './styles/blocks.css';
import './styles/pay.css';
import './styles/home-dashboard.css';
import './styles/menu.css';
import './styles/more.css';
import './styles/sync-dot.css';
import './styles/settings.css';
import './styles/settings-rows.css';
/* «دفتر الذهب»: طبقة التمييز الذهبي — آخر ملف عشان قواعده تكسب عند التساوي. */
import './styles/ledger-gold.css';

// حارس الستايل قبل أي حاجة: صفحة من غير CSS تتصلّح لوحدها (2 يناير 2027).
installStyleGuard();
initUiPrefs();
// تخزين دائم: من غير كده المتصفح ممكن يمسح بيانات أوفلاين تحت ضغط المساحة.
void requestPersistentStorage();

window.addEventListener('error', (event) => {
  logError('window', event.error ?? event.message);
});
window.addEventListener('unhandledrejection', (event) => {
  logError('promise', event.reason);
});
// 7ب: ربط الـlogger بطابور الرفع — من غير السطر ده مفيش خطأ بيوصل للمالك.
startClientErrorUpload();

const container = document.getElementById('root');
if (!container) {
  throw new Error('root element missing');
}

createRoot(container).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

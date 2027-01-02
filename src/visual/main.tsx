import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Harness } from './harness';
import { saveDeviceCode } from '../data/repos/device';
import '../theme/tokens.css';
import '../styles/base.css';
import '../styles/components.css';
import '../styles/page-head.css';
import '../styles/forms.css';
import '../styles/auth.css';
import '../styles/panels.css';
import '../styles/ui-kit.css';
import '../styles/ui-kit-states.css';
import '../styles/phase2-screens.css';
import '../styles/review.css';
import '../styles/customers.css';
import '../styles/phase3-screens.css';
import '../styles/phase3-sale-entry.css';
import '../styles/sale-simple.css';
import '../styles/price-edit.css';
import '../styles/sale-simple-invoice.css';
import '../styles/sale-refine.css';
import '../styles/phase3-sale-extra.css';
import '../styles/phase3-ops-detail.css';
import '../styles/phase3-invoices.css';
import '../styles/receipt-cols.css';
import '../styles/users.css';
import '../styles/statement.css';
import '../styles/blocks.css';
import '../styles/pay.css';
import '../styles/home-dashboard.css';
import '../styles/menu.css';
import '../styles/more.css';
import '../styles/sync-dot.css';
import '../styles/settings.css';
import '../styles/settings-rows.css';

// المعرض بيعرض شاشة البيع كاملة، فلازم جهاز بيع مسجّل زي التطبيق الحقيقي —
// من غير كده شاشة البيع بترجع لكارت «إعداد الجهاز» (حارس `hasSaleDevice`).
saveDeviceCode('A1');

// بذور سجل الأخطاء للمعرض (1 يناير 2027): صفّان بإصدار، وصفّ قديم من غير
// إصدار — عشان اللقطة تبيّن التاريخ والإصدار و«قبل تتبّع الإصدار».
localStorage.setItem(
  'tally.error_log.v1',
  JSON.stringify([
    {
      id: 'seed-1',
      at: '2027-01-01T13:58:00.000Z',
      level: 'error',
      area: 'sale',
      message: 'تعذر حفظ الفاتورة: انتهت مهلة الاتصال',
      stack: '',
      version: '0.1.0',
      build: '2027-01-01T09:12:00.000Z',
    },
    {
      id: 'seed-2',
      at: '2026-12-30T18:20:00.000Z',
      level: 'warn',
      area: 'sync',
      message: 'انقطعت المزامنة ثم استؤنفت',
      stack: '',
      version: '0.1.0',
      build: '2026-12-30T08:00:00.000Z',
    },
    {
      id: 'seed-3',
      at: '2026-12-24T20:05:00.000Z',
      level: 'error',
      area: 'customers',
      message: 'لم يتم تحميل كشف الحساب',
      stack: '',
    },
  ]),
);

const container = document.getElementById('visual-root');
if (!container) throw new Error('visual-root missing');

createRoot(container).render(
  <StrictMode>
    <Harness />
  </StrictMode>,
);

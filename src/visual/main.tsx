import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Harness } from './harness';
import { saveDeviceCode } from '../data/repos/device';
import '../theme/tokens.css';
import '../styles/base.css';
import '../styles/components.css';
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
import '../styles/sale-simple-invoice.css';
import '../styles/sale-compact.css';
import '../styles/phase3-sale-extra.css';
import '../styles/phase3-ops-detail.css';
import '../styles/phase3-invoices.css';
import '../styles/blocks.css';
import '../styles/pay.css';
import '../styles/home-dashboard.css';
import '../styles/menu.css';
import '../styles/more.css';
import '../styles/sync-dot.css';

// المعرض بيعرض شاشة البيع كاملة، فلازم جهاز بيع مسجّل زي التطبيق الحقيقي —
// من غير كده شاشة البيع بترجع لكارت «إعداد الجهاز» (حارس `hasSaleDevice`).
saveDeviceCode('A1');

const container = document.getElementById('visual-root');
if (!container) throw new Error('visual-root missing');

createRoot(container).render(
  <StrictMode>
    <Harness />
  </StrictMode>,
);

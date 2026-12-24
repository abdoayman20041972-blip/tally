import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Harness } from './harness';
import '../theme/tokens.css';
import '../styles/base.css';
import '../styles/components.css';
import '../styles/panels.css';
import '../styles/ui-kit.css';
import '../styles/ui-kit-states.css';
import '../styles/phase2-screens.css';

const container = document.getElementById('visual-root');
if (!container) throw new Error('visual-root missing');

createRoot(container).render(
  <StrictMode>
    <Harness />
  </StrictMode>,
);

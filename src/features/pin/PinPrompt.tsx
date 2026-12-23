/** موجه «عايز تعمل PIN؟» بعد أول دخول (خطة 8.2، بند القبول ب). */
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Button } from '../../ui/Button';
import { t } from '../../i18n/ar';
import { usePinGate } from './usePinGate';
import { readPinPromptSkipped, writePinPromptSkipped } from '../../data/repos/pin';

export function PinPrompt() {
  const gate = usePinGate();
  const [skipped, setSkipped] = useState(() => readPinPromptSkipped());
  if (gate.hasPin || skipped) return null;

  return (
    <section className="card">
      <h2 className="card__title">{t('pinPromptTitle')}</h2>
      <p className="muted">{t('pinPromptHint')}</p>
      <div className="row">
        <Link className="btn btn--secondary btn--md" to="/settings">
          <span>{t('pinPromptCreate')}</span>
        </Link>
        <Button
          variant="ghost"
          onClick={() => {
            writePinPromptSkipped();
            setSkipped(true);
          }}
        >
          {t('pinPromptSkip')}
        </Button>
      </div>
    </section>
  );
}

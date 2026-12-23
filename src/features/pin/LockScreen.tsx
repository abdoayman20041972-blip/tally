/** شاشة القفل بالـPIN (خطة 8.4). */
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button } from '../../ui/Button';
import { Field } from '../../ui/Field';
import { t } from '../../i18n/ar';
import { lockRemainingSeconds } from '../../domain/pin';
import type { PinGate } from './usePinGate';

export function LockScreen({ gate }: { gate: PinGate }) {
  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [remaining, setRemaining] = useState(0);
  const navigate = useNavigate();

  useEffect(() => {
    const update = () => setRemaining(lockRemainingSeconds(gate.attempts, Date.now()));
    update();
    const id = window.setInterval(update, 1000);
    return () => window.clearInterval(id);
  }, [gate.attempts]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (remaining > 0) return;
    setBusy(true);
    setError(null);
    try {
      const outcome = await gate.submit(pin);
      setPin('');
      if (outcome === 'wrong') setError(t('pinWrong'));
      if (outcome === 'locked') setError(t('pinLocked'));
    } finally {
      setBusy(false);
    }
  }

  function forgot() {
    // ما بنمسحش الـPIN هنا: الدخول بنفس الحساب هو اللي بيلغيه (خطة 8.4).
    // المسح قبل التحقق كان هيبقى تجاوز بكبسة واحدة.
    navigate('/login');
  }

  return (
    <section className="panel">
      <h1 className="panel__title">{t('pinLockTitle')}</h1>
      <p className="muted">{t('pinLockHint')}</p>
      <form onSubmit={(event) => void submit(event)} noValidate>
        <Field
          label={t('pinLabel')}
          type="password"
          inputMode="numeric"
          numeric
          value={pin}
          onChange={setPin}
          autoComplete="off"
        />
        {remaining > 0 ? (
          <p className="tag tag--warning" role="alert">
            {t('pinLockedFor', { seconds: remaining })}
          </p>
        ) : null}
        {error && remaining === 0 ? (
          <p className="tag tag--warning" role="alert">
            {error}
          </p>
        ) : null}
        <Button type="submit" loading={busy} disabled={remaining > 0}>
          {t('pinUnlock')}
        </Button>
        <Button variant="ghost" onClick={forgot}>
          {t('pinForgot')}
        </Button>
      </form>
    </section>
  );
}

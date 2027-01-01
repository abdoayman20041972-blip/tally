/**
 * «تسجيل الخروج» في الإعدادات (طلب المستخدم، 1 يناير 2027): صف أحمر بيفتح
 * ورقة تأكيد — مش كارت بزرار مكشوف. لو فيه عمليات لم تُرفع، الورقة بتقول
 * السبب وبتفضل مقفولة.
 */
import { useState } from 'react';
import { Button } from '../../ui/Button';
import { Sheet } from '../../ui/Sheet';
import { t } from '../../i18n/ar';
import { signOutGuarded } from '../../app/sign-out';
import { SettingsRow } from './SettingsRow';

export function SignOutCard() {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function leave() {
    setError(null);
    setBusy(true);
    try {
      const outcome = await signOutGuarded();
      if (outcome.status === 'blocked') setError(outcome.message);
      if (outcome.status === 'failed') setError(t('pocSignOutFailed'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <SettingsRow title={t('settingsSignOutNew')} danger onClick={() => setOpen(true)} />
      <Sheet open={open} title={t('settingsSignOutNew')} onClose={() => setOpen(false)}>
        <p className="settings__confirm-text">{t('settingsSignOutConfirm')}</p>
        {error ? (
          <p className="tag tag--warning" role="alert">
            {error}
          </p>
        ) : null}
        <div className="row">
          <Button variant="danger" loading={busy} onClick={() => void leave()}>
            {t('settingsSignOutNew')}
          </Button>
          <Button variant="secondary" onClick={() => setOpen(false)}>
            {t('logsClearCancel')}
          </Button>
        </div>
      </Sheet>
    </>
  );
}

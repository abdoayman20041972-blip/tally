/** الخروج من الحساب (كان جوّه شاشة الإعدادات، اتفصل 1 يناير 2027). */
import { useState } from 'react';
import { Button } from '../../ui/Button';
import { t } from '../../i18n/ar';
import { signOutGuarded } from '../../app/sign-out';

export function SignOutCard() {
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
    <section className="card settings__card">
      <h2 className="card__title">{t('settingsSignOut')}</h2>
      <p className="muted">{t('settingsSignOutHint')}</p>
      {error ? (
        <p className="tag tag--warning" role="alert">
          {error}
        </p>
      ) : null}
      <div className="row">
        <Button variant="secondary" loading={busy} onClick={() => void leave()}>
          {t('settingsSignOutButton')}
        </Button>
      </div>
    </section>
  );
}

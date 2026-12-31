/** شاشة الدخول (المرحلة 1، بند 5). */
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button } from '../../ui/Button';
import { EmailField, Field } from '../../ui/Field';
import { t } from '../../i18n/ar';
import { validateEmail } from '../../domain/auth';
import { signIn } from '../../app/auth-operations';

export function LoginPage() {
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    if (!validateEmail(email)) {
      setError(t('authInvalidEmail'));
      return;
    }
    setBusy(true);
    try {
      const result = await signIn(email, password);
      if (result.status === 'blocked') {
        setError(
          result.membership === 'removed'
            ? t('authRemoved')
            : result.membership === 'duplicate'
              ? t('authDuplicate')
              : t('authDisabled'),
        );
        return;
      }
      if (result.status === 'switch_failed') {
        setError(t('authSwitchFailed'));
        return;
      }
      if (result.status === 'error') {
        setError(
          result.kind === 'credentials'
            ? t('authBadCredentials')
            : result.kind === 'network'
              ? t('authNetwork')
              : result.kind === 'rate-limit'
                ? t('authRateLimit')
                : t('authUnknown'),
        );
      }
      // النجاح: منتقلش بنفسنا — onAuthStateChange بيحدّث الحالة، والمسار
      // ما بيتغيرش لوحده (مراجعة هليوم، حرج-1).
      if (result.status === 'ok') navigate('/', { replace: true });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="panel">
      <img className="panel__logo" src="/icons/icon-512.png" alt="" width={96} height={96} />
      <h1 className="panel__title">{t('authTitle')}</h1>
      <p className="muted">{t('authSubtitle')}</p>
      <form onSubmit={(event) => void submit(event)} noValidate>
        <EmailField label={t('authEmail')} value={email} onChange={setEmail} />
        <Field label={t('authPassword')} type="password" value={password} onChange={setPassword} />
        {error ? (
          <p className="tag tag--warning" role="alert">
            {error}
          </p>
        ) : null}
        <Button type="submit" disabled={busy}>
          {busy ? t('authSigningIn') : t('authSignIn')}
        </Button>
      </form>
    </section>
  );
}

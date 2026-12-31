import { useEffect, useState } from 'react';
import { Button } from '../../ui/Button';
import { t } from '../../i18n/ar';

interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

function isStandalone(): boolean {
  return (
    typeof window !== 'undefined' &&
    (window.matchMedia('(display-mode: standalone)').matches ||
      (navigator as { standalone?: boolean }).standalone === true)
  );
}

/** تعليمات تثبيت التطبيق (خطة 11.1): زرار لو المتصفح سمح، وإلا خطوات مكتوبة. */
export function InstallCard() {
  const [installed, setInstalled] = useState(() => isStandalone());
  const [prompt, setPrompt] = useState<InstallPromptEvent | null>(null);

  useEffect(() => {
    const onPrompt = (event: Event) => {
      event.preventDefault();
      setPrompt(event as InstallPromptEvent);
    };
    window.addEventListener('beforeinstallprompt', onPrompt);
    const onInstalled = () => setInstalled(true);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  async function install() {
    if (!prompt) return;
    await prompt.prompt();
    const choice = await prompt.userChoice;
    if (choice.outcome === 'accepted') setInstalled(true);
    setPrompt(null);
  }

  return (
    <section className="card">
      <h2 className="card__title">{t('installTitle')}</h2>
      {installed ? (
        <p className="muted">{t('installInstalled')}</p>
      ) : (
        <>
          <p className="muted">{t('installInstructions')}</p>
          {prompt ? <Button onClick={() => void install()}>{t('installButton')}</Button> : null}
        </>
      )}
    </section>
  );
}

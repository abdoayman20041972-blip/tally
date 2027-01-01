/**
 * شريط التحديث في المعرض: نفس مكوّنات التطبيق، وبيحقن الحالة في
 * `update-store` عشان صف التحديث في الإعدادات يتلقط في الحالتين.
 */
import { useEffect, useState } from 'react';
import { Banner } from '../ui/Banner';
import { t } from '../i18n/ar';
import { setUpdateState } from '../features/update/update-store';

export function HarnessUpdate({ available }: { available: boolean }) {
  const [applied, setApplied] = useState(false);

  useEffect(() => {
    setUpdateState({ available, apply: () => setApplied(true) });
  }, [available]);

  return (
    <>
      {available ? (
        <Banner
          tone="info"
          title={t('updateReady')}
          actionLabel={t('updateNow')}
          onAction={() => setApplied(true)}
        >
          {t('appName')}
        </Banner>
      ) : null}
      {applied ? <p data-testid="update-applied">Update action received</p> : null}
    </>
  );
}

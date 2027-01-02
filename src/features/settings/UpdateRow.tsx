/**
 * صف التحديث في الإعدادات (طلب المستخدم، 1 يناير 2027): صف **دايم** فيه نسخة
 * البناء والحالة وزر «ريلود»، و«تحديث الآن» بيظهر بس لما فيه نسخة جديدة فعلًا.
 * مفيش أي بانر أو قايمة بتظهر لوحدها بره الشاشة.
 */
import { useEffect, useState } from 'react';
import { Button } from '../../ui/Button';
import { t } from '../../i18n/ar';
import { applyUpdate, checkForUpdate } from '../../infra/update-check';
import { useUpdateState } from '../update/update-store';

export function UpdateRow() {
  const { available: workerReady, apply } = useUpdateState();
  const [bundleReady, setBundleReady] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    void checkForUpdate().then((result) => {
      if (alive) setBundleReady(result.available);
    });
    return () => {
      alive = false;
    };
  }, []);

  const available = workerReady || bundleReady;

  return (
    <div className="settings-update">
      <span className="settings-update__title">{t('settingsRefreshTitle')}</span>
      <span className="settings-update__line">
        <span className="settings-update__state">
          {available ? t('updateStatusAvailable') : t('updateStatusCurrent')}
        </span>
      </span>
      <div className="settings-update__actions">
        <Button
          variant="secondary"
          loading={busy}
          onClick={() => {
            setBusy(true);
            void applyUpdate().then((reloaded) => {
              if (!reloaded) setBusy(false);
            });
          }}
        >
          {t('updateReload')}
        </Button>
        {available ? (
          <Button
            variant="primary"
            loading={busy}
            onClick={() => {
              setBusy(true);
              if (workerReady) {
                apply();
                return;
              }
              void applyUpdate().then((reloaded) => {
                if (!reloaded) setBusy(false);
              });
            }}
          >
            {t('updateNowAction')}
          </Button>
        ) : null}
      </div>
    </div>
  );
}

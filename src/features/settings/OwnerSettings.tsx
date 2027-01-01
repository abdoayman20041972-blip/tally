/**
 * «إعدادات المالك» (طلب المستخدم، 1 يناير 2027): صفوف مضغوطة زي إعدادات
 * النظام — عنوان وقيمة وسهم، والأفعال الخطيرة آخر القسم مفصولة.
 */
import { useEffect, useState } from 'react';
import { Sheet } from '../../ui/Sheet';
import { t } from '../../i18n/ar';
import { readLog } from '../../infra/logger';
import { readUndoMinutes } from '../../data/repos/undo-window';
import { DeviceDataCard } from './DeviceDataCard';
import { ErrorLogCard } from './ErrorLogCard';
import { LastBackupCard } from './LastBackupCard';
import { UndoWindowCard } from './UndoWindowCard';
import { SettingsGroup, SettingsRow } from './SettingsRow';

export function OwnerSettings() {
  const [errors, setErrors] = useState(0);
  const [undo, setUndo] = useState<number | null>(null);
  const [logsOpen, setLogsOpen] = useState(false);
  const [undoOpen, setUndoOpen] = useState(false);
  const [backupOpen, setBackupOpen] = useState(false);
  const [deviceOpen, setDeviceOpen] = useState(false);

  useEffect(() => {
    setErrors(readLog().length);
    void readUndoMinutes().then(setUndo);
  }, []);

  return (
    <section
      className="settings__panel"
      id="settings-panel-owner"
      role="tabpanel"
      aria-labelledby="settings-tab-owner"
    >
      <SettingsGroup>
        <SettingsRow title={t('settingsPermissions')} to="/permissions" />
        <SettingsRow title={t('settingsAccounts')} to="/cashiers" />
        <SettingsRow title={t('settingsOperations')} to="/operations" />
        <SettingsRow title={t('navAbout')} to="/about" />
      </SettingsGroup>

      <SettingsGroup>
        <SettingsRow
          title={t('errorLogTitle')}
          value={t('settingsErrorsCount', { count: errors })}
          onClick={() => setLogsOpen(true)}
        />
        <SettingsRow
          title={t('undoTitle')}
          value={
            undo === null
              ? ''
              : undo % 60 === 0 && undo >= 60
                ? t('settingsHoursValue', { count: undo / 60 })
                : t('settingsMinutesValue', { count: undo })
          }
          onClick={() => setUndoOpen(true)}
        />
        <SettingsRow title={t('backupCardTitle')} onClick={() => setBackupOpen(true)} />
      </SettingsGroup>

      <SettingsGroup label={t('settingsDangerZone')}>
        <SettingsRow title={t('settingsDeviceData')} danger onClick={() => setDeviceOpen(true)} />
      </SettingsGroup>

      <Sheet open={logsOpen} title={t('errorLogTitle')} onClose={() => setLogsOpen(false)}>
        <ErrorLogCard />
      </Sheet>
      <Sheet open={undoOpen} title={t('undoTitle')} onClose={() => setUndoOpen(false)}>
        <UndoWindowCard />
      </Sheet>
      <Sheet open={backupOpen} title={t('backupCardTitle')} onClose={() => setBackupOpen(false)}>
        <LastBackupCard />
      </Sheet>
      <Sheet open={deviceOpen} title={t('settingsDeviceData')} onClose={() => setDeviceOpen(false)}>
        <DeviceDataCard />
      </Sheet>
    </section>
  );
}

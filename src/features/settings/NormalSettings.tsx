/**
 * «الإعدادات العادية» (طلب المستخدم، 1 يناير 2027): صفوف مضغوطة — عنوان وقيمة
 * وسهم. أي إعداد محتاج إدخال بيفتح ورقة، والأفعال الخطيرة آخر القسم مفصولة.
 */
import { useState } from 'react';
import { Sheet } from '../../ui/Sheet';
import { t } from '../../i18n/ar';
import type { PinRole } from '../../domain/pin';
import { useUiPrefs } from '../../app/ui-prefs';
import { AppearanceCard } from './AppearanceCard';
import { PinCard } from './PinCard';
import { SignOutCard } from './SignOutCard';
import { SettingsGroup, SettingsRow } from './SettingsRow';
import { UpdateRow } from './UpdateRow';

export interface NormalSettingsProps {
  role: PinRole;
  roleKnown: boolean;
  resetAt: string | null;
  owner: boolean;
}

export function NormalSettings({ role, roleKnown, resetAt, owner }: NormalSettingsProps) {
  const theme = useUiPrefs((state) => state.theme);
  const fontSize = useUiPrefs((state) => state.fontSize);
  const [appearanceOpen, setAppearanceOpen] = useState(false);
  const [pinOpen, setPinOpen] = useState(false);

  const appearance = `${t(theme === 'light' ? 'themeLight' : theme === 'dark' ? 'themeDark' : 'themeSystem')} · ${t(fontSize === 'small' ? 'fontSmall' : fontSize === 'large' ? 'fontLarge' : 'fontMedium')}`;

  return (
    <section
      className="settings__panel"
      id="settings-panel-normal"
      role="tabpanel"
      aria-labelledby="settings-tab-normal"
    >
      <SettingsGroup>
        <SettingsRow
          title={t('settingsAppearance')}
          value={appearance}
          onClick={() => setAppearanceOpen(true)}
        />
        <SettingsRow title={t('settingsPin')} onClick={() => setPinOpen(true)} />
        <SettingsRow title={t('settingsOperations')} to="/operations" />
      </SettingsGroup>

      <SettingsGroup label={t('settingsRefreshTitle')}>
        <div className="settings-row settings-row--static settings-row--stack">
          <UpdateRow />
        </div>
      </SettingsGroup>

      <SettingsGroup label={t('settingsDangerZone')}>
        <SignOutCard />
      </SettingsGroup>

      <Sheet
        open={appearanceOpen}
        title={t('settingsAppearance')}
        onClose={() => setAppearanceOpen(false)}
      >
        <AppearanceCard />
      </Sheet>
      <Sheet open={pinOpen} title={t('settingsPin')} onClose={() => setPinOpen(false)}>
        <PinCard role={role} roleKnown={roleKnown} resetAt={resetAt} owner={owner} />
      </Sheet>
    </section>
  );
}

/**
 * تبويبات أقسام الإعدادات (طلب المستخدم، 1 يناير 2027).
 *
 * قسمان واضحان: «الإعدادات العادية» و«إعدادات المالك». التبويب بيشتغل بلوحة
 * مفاتيح (role=tablist) عشان يتقرأ بقارئ الشاشة زي أي تبويبات معروفة.
 */
import { t } from '../../i18n/ar';
import type { SettingsSection, SettingsSectionSpec } from '../../domain/settings';

export interface SettingsTabsProps {
  sections: SettingsSectionSpec[];
  active: SettingsSection;
  onChange: (section: SettingsSection) => void;
}

export function SettingsTabs({ sections, active, onChange }: SettingsTabsProps) {
  return (
    <div className="settings__tabs" role="tablist" aria-label={t('settingsSectionsLabel')}>
      {sections.map((section) => {
        const selected = section.id === active;
        return (
          <button
            key={section.id}
            type="button"
            role="tab"
            id={`settings-tab-${section.id}`}
            aria-selected={selected}
            aria-controls={`settings-panel-${section.id}`}
            className="settings__tab"
            data-active={selected ? 'true' : undefined}
            data-section={section.id}
            onClick={() => onChange(section.id)}
          >
            {t(section.titleKey)}
          </button>
        );
      })}
    </div>
  );
}

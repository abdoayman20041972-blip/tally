/**
 * كارت «المظهر وحجم الخط» في الإعدادات (29 ديسمبر).
 *
 * كان على الرئيسية جوه بطاقة، واتنقل هنا عشان الرئيسية تبقى لوحة أرقام بس.
 * نفس التفضيل المحفوظ زي ما هو (`app/ui-prefs`)، ونفس الاختيارات، فمفيش أي
 * تغيير في السلوك — مكان العرض بس.
 */
import { Chip } from '../../ui/Chip';
import { t } from '../../i18n/ar';
import { useUiPrefs, type FontSizePreference, type ThemePreference } from '../../app/ui-prefs';

const themes: ThemePreference[] = ['light', 'dark', 'system'];
const sizes: FontSizePreference[] = ['small', 'medium', 'large'];

const themeLabel: Record<ThemePreference, string> = {
  light: t('themeLight'),
  dark: t('themeDark'),
  system: t('themeSystem'),
};

const sizeLabel: Record<FontSizePreference, string> = {
  small: t('fontSmall'),
  medium: t('fontMedium'),
  large: t('fontLarge'),
};

export function AppearanceCard() {
  const theme = useUiPrefs((state) => state.theme);
  const fontSize = useUiPrefs((state) => state.fontSize);
  const setTheme = useUiPrefs((state) => state.setTheme);
  const setFontSize = useUiPrefs((state) => state.setFontSize);

  return (
    <section className="card">
      <h2 className="card__title">{t('settingsAppearance')}</h2>
      <p className="muted">{t('settingsAppearanceHint')}</p>
      <h3 className="card__title card__title--spaced">{t('theme')}</h3>
      <div className="row">
        {themes.map((option) => (
          <Chip key={option} active={theme === option} onClick={() => setTheme(option)}>
            {themeLabel[option]}
          </Chip>
        ))}
      </div>
      <h3 className="card__title card__title--spaced">{t('fontSize')}</h3>
      <div className="row">
        {sizes.map((option) => (
          <Chip key={option} active={fontSize === option} onClick={() => setFontSize(option)}>
            {sizeLabel[option]}
          </Chip>
        ))}
      </div>
    </section>
  );
}

import { Chip } from '../../ui/Chip';
import { t } from '../../i18n/ar';
import { useUiPrefs, type FontSizePreference, type ThemePreference } from '../../app/ui-prefs';
import { ContrastPanel } from './ContrastPanel';
import { EnvPanel } from './EnvPanel';
import { Checklist } from './Checklist';
import { InstallCard } from './InstallCard';
import { PinPrompt } from '../pin/PinPrompt';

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

export function HomePage() {
  const theme = useUiPrefs((state) => state.theme);
  const fontSize = useUiPrefs((state) => state.fontSize);
  const setTheme = useUiPrefs((state) => state.setTheme);
  const setFontSize = useUiPrefs((state) => state.setFontSize);

  return (
    <div className="page">
      <section className="card">
        <h1 className="card__title">{t('homeTitle')}</h1>
        <p className="muted">{t('homeIntro')}</p>
      </section>

      <PinPrompt />
      <InstallCard />

      <section className="card">
        <h2 className="card__title">{t('theme')}</h2>
        <div className="row">
          {themes.map((option) => (
            <Chip key={option} active={theme === option} onClick={() => setTheme(option)}>
              {themeLabel[option]}
            </Chip>
          ))}
        </div>
        <h2 className="card__title card__title--spaced">{t('fontSize')}</h2>
        <div className="row">
          {sizes.map((option) => (
            <Chip key={option} active={fontSize === option} onClick={() => setFontSize(option)}>
              {sizeLabel[option]}
            </Chip>
          ))}
        </div>
      </section>

      <ContrastPanel />
      <EnvPanel />
      <Checklist />
    </div>
  );
}

/**
 * الرئيسية (29 ديسمبر): لوحة أرقام بدل صفحة حالة البناء.
 *
 * اللي اتشال من هنا: جملة «دي نسخة المرحلة 2»، جدول الباليت والتباين، لوحة
 * إعداد البيئة، قايمة قبول المرحلة 0، وكارت التثبيت — الأولين اتنقلوا لشاشة
 * «عن النسخة» (للمالك)، والتثبيت بقى نص إرشادي هناك، وقايمة القبول اتشالت
 * لأن المرحلة 0 عدّت خلاص.
 */
import { useEffect, useState } from 'react';
import { Chip } from '../../ui/Chip';
import { t } from '../../i18n/ar';
import { useUiPrefs, type FontSizePreference, type ThemePreference } from '../../app/ui-prefs';
import type { Role } from '../../domain/permissions';
import { PinPrompt } from '../pin/PinPrompt';
import { usePermissions } from '../permissions/usePermissions';
import { HomeDashboard } from './HomeDashboard';
import { loadHomeStats, type HomeStats } from './home-data';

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

export interface HomePageProps {
  /** المعرض البصري بيحقن محمّل بديل من غير قاعدة. */
  loadStats?: () => Promise<HomeStats | null>;
  /** المعرض بيحقن الدور عشان يرسم اللوحتين. */
  role?: Role | null;
}

export function HomePage({ loadStats = loadHomeStats, role }: HomePageProps = {}) {
  const theme = useUiPrefs((state) => state.theme);
  const fontSize = useUiPrefs((state) => state.fontSize);
  const setTheme = useUiPrefs((state) => state.setTheme);
  const setFontSize = useUiPrefs((state) => state.setFontSize);
  const permissions = usePermissions();
  const effectiveRole = role ?? permissions.role;
  const [stats, setStats] = useState<HomeStats | null>(null);

  useEffect(() => {
    let alive = true;
    void loadStats().then((loaded) => {
      if (alive) setStats(loaded);
    });
    return () => {
      alive = false;
    };
  }, [loadStats]);

  return (
    <div className="page">
      <HomeDashboard role={effectiveRole} stats={stats} />

      <PinPrompt />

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
    </div>
  );
}

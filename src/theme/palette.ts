/**
 * الباليت الوحيد للتطبيق (خطة 10.1). ممنوع أي لون (hex / rgb / hsl) في أي ملف تاني.
 * أي لون جديد يدخل هنا الأول، وبعده يتولد في tokens.css.
 */
export type ThemeName = 'light' | 'dark';

export type ColorToken =
  | 'bg'
  | 'surface'
  | 'surfaceAlt'
  | 'border'
  | 'text'
  | 'textMuted'
  | 'primary'
  | 'primaryPress'
  | 'primarySoft'
  | 'onPrimary'
  | 'danger'
  | 'dangerSoft'
  | 'success'
  | 'successSoft'
  | 'warning'
  | 'warningSoft';

/** اسم متغير الـ CSS المقابل لكل رمز لون. */
export const cssVarByToken: Record<ColorToken, string> = {
  bg: '--bg',
  surface: '--surface',
  surfaceAlt: '--surface-alt',
  border: '--border',
  text: '--text',
  textMuted: '--text-muted',
  primary: '--primary',
  primaryPress: '--primary-press',
  primarySoft: '--primary-soft',
  onPrimary: '--on-primary',
  danger: '--danger',
  dangerSoft: '--danger-soft',
  success: '--success',
  successSoft: '--success-soft',
  warning: '--warning',
  warningSoft: '--warning-soft',
};

export const palette: Record<ThemeName, Record<ColorToken, string>> = {
  light: {
    bg: '#F1F4F8',
    surface: '#FFFFFF',
    surfaceAlt: '#E6EBF1',
    border: '#C7D0DB',
    text: '#1A2029',
    textMuted: '#4E5A68',
    primary: '#1F5FBF',
    primaryPress: '#174A95',
    primarySoft: '#E3ECFA',
    onPrimary: '#FFFFFF',
    danger: '#B02A2A',
    dangerSoft: '#FBE8E8',
    success: '#176B3A',
    successSoft: '#E4F5EC',
    warning: '#8F5700',
    warningSoft: '#FFF3DC',
  },
  dark: {
    bg: '#0F141A',
    surface: '#171E26',
    surfaceAlt: '#202934',
    border: '#2E3A48',
    text: '#F0F4F8',
    textMuted: '#9FAAB8',
    primary: '#4D8AF0',
    // اتفتحت في الجولة 0: onPrimary على primaryPress كان 4.04، وprimary على primarySoft 4.15
    primaryPress: '#4A82E0',
    primarySoft: '#152438',
    onPrimary: '#0F141A',
    danger: '#F26D6D',
    dangerSoft: '#3B1B1B',
    success: '#4CC38A',
    successSoft: '#153124',
    warning: '#F0B44C',
    warningSoft: '#352811',
  },
};

/** ألوان الأيقونة (10.4) مشتقة من الباليت نفسه. */
export const iconColors = {
  background: palette.light.primary,
  mark: palette.light.onPrimary,
  accent: palette.light.danger,
} as const;

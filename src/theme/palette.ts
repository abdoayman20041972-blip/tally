/**
 * الباليت الوحيد للتطبيق (خطة 10.1). ممنوع أي لون (hex / rgb / hsl) في أي ملف تاني.
 * أي لون جديد يدخل هنا الأول، وبعده يتولد في tokens.css.
 *
 * جولة 30 ديسمبر (نظام التصميم): الباليت بقت «ورق وحبر» — محايد دافي بدل
 * الرمادي الأزرق، وأكسنت واحد أخضر صنوبري غامق بدل الأزرق المتوسط. السبب:
 * التطبيق بيقعد مفتوح طول اليوم في محل، والأزرق البارد على رمادي بارد كان
 * بيخلي كل الشاشات شبه بعضها ومفيش هرمية غير «الغامق/العادي».
 *
 * جولة 31 ديسمبر («دفتر الذهب»): إضافة الذهب كتمييز بس — قواعد رفيعة وأرقام
 * مميزة وحدّ عنصر مختار — مش فعل ولا نص عادي. الذهب الخام #C9A227 كنص على
 * الكريمي 2.18:1 (يفشل 4.5:1)، فالنص الذهبي لازم يبقى --gold-text #7A6410
 * (5.18:1). الأحمر للخطر والإشارة المرجعية بس.
 */
export type ThemeName = 'light' | 'dark';

export type ColorToken =
  | 'bg'
  | 'surface'
  | 'surfaceAlt'
  | 'border'
  | 'borderStrong'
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
  | 'warningSoft'
  | 'gold'
  | 'goldSoft'
  | 'goldText'
  | 'goldBorder';

/** اسم متغير الـ CSS المقابل لكل رمز لون. */
export const cssVarByToken: Record<ColorToken, string> = {
  bg: '--bg',
  surface: '--surface',
  surfaceAlt: '--surface-alt',
  border: '--border',
  borderStrong: '--border-strong',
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
  gold: '--gold',
  goldSoft: '--gold-soft',
  goldText: '--gold-text',
  goldBorder: '--gold-border',
};

export const palette: Record<ThemeName, Record<ColorToken, string>> = {
  light: {
    bg: '#F6F3EC',
    surface: '#FFFFFF',
    surfaceAlt: '#EFEAE0',
    border: '#DFD8CB',
    borderStrong: '#C4BAA8',
    text: '#1A1713',
    textMuted: '#675F53',
    primary: '#17565A',
    primaryPress: '#0F4044',
    primarySoft: '#E1EFEE',
    onPrimary: '#FFFFFF',
    danger: '#A3271F',
    dangerSoft: '#FBEAE7',
    success: '#1F6B45',
    successSoft: '#E5F3EA',
    warning: '#8A5300',
    warningSoft: '#FBEFDA',
    gold: '#C9A227',
    goldSoft: '#F7F0D8',
    goldText: '#7A6410',
    goldBorder: '#C9A227',
  },
  dark: {
    bg: '#14110D',
    surface: '#1C1915',
    surfaceAlt: '#272219',
    border: '#3A332A',
    borderStrong: '#544B3E',
    text: '#F4EFE6',
    textMuted: '#B0A695',
    primary: '#5FBDB2',
    primaryPress: '#7ACFC5',
    primarySoft: '#102B2A',
    onPrimary: '#101410',
    danger: '#F09184',
    dangerSoft: '#3A1D19',
    success: '#6FCE93',
    successSoft: '#12301F',
    warning: '#E9B45F',
    warningSoft: '#33260F',
    gold: '#D9B84A',
    goldSoft: '#2E2410',
    goldText: '#D9B84A',
    goldBorder: '#D9B84A',
  },
};

/** ألوان الأيقونة (10.4) مشتقة من الباليت نفسه. */
export const iconColors = {
  background: palette.light.primary,
  mark: palette.light.onPrimary,
  accent: palette.light.gold,
} as const;

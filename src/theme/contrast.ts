/**
 * حساب التباين (WCAG 2.1) للباليت — الأساس اللي بيتأكد إن النص >= 4.5:1 (خطة 10.1).
 */
import { palette, type ColorToken, type ThemeName } from './palette';

export type Rgb = { r: number; g: number; b: number };

export function hexToRgb(hex: string): Rgb {
  const clean = hex.replace('#', '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean;
  const value = Number.parseInt(full, 16);
  return { r: (value >> 16) & 255, g: (value >> 8) & 255, b: value & 255 };
}

function channelLuminance(channel: number): number {
  const c = channel / 255;
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

export function relativeLuminance(hex: string): number {
  const { r, g, b } = hexToRgb(hex);
  return (
    0.2126 * channelLuminance(r) + 0.7152 * channelLuminance(g) + 0.0722 * channelLuminance(b)
  );
}

export function contrastRatio(foreground: string, background: string): number {
  const a = relativeLuminance(foreground);
  const b = relativeLuminance(background);
  const light = Math.max(a, b);
  const dark = Math.min(a, b);
  return (light + 0.05) / (dark + 0.05);
}

export interface ContrastPair {
  id: string;
  label: string;
  foreground: ColorToken;
  background: ColorToken;
  min: number;
}

/** كل ثنائيات النص/الخلفية اللي لازم تتقاس. */
export const contrastPairs: ContrastPair[] = [
  { id: 'text-bg', label: 'النص على خلفية الصفحة', foreground: 'text', background: 'bg', min: 4.5 },
  {
    id: 'text-surface',
    label: 'النص على البطاقة',
    foreground: 'text',
    background: 'surface',
    min: 4.5,
  },
  {
    id: 'muted-bg',
    label: 'النص الثانوي على خلفية الصفحة',
    foreground: 'textMuted',
    background: 'bg',
    min: 4.5,
  },
  {
    id: 'muted-surface',
    label: 'النص الثانوي على البطاقة',
    foreground: 'textMuted',
    background: 'surface',
    min: 4.5,
  },
  {
    id: 'on-primary',
    label: 'النص على الزر الأساسي',
    foreground: 'onPrimary',
    background: 'primary',
    min: 4.5,
  },
  {
    id: 'danger-soft',
    label: 'الخطر على خلفيته',
    foreground: 'danger',
    background: 'dangerSoft',
    min: 4.5,
  },
  {
    id: 'success-soft',
    label: 'النجاح على خلفيته',
    foreground: 'success',
    background: 'successSoft',
    min: 4.5,
  },
  {
    id: 'warning-soft',
    label: 'التحذير على خلفيته',
    foreground: 'warning',
    background: 'warningSoft',
    min: 4.5,
  },
  {
    id: 'primary-surface',
    label: 'الأساسي على البطاقة',
    foreground: 'primary',
    background: 'surface',
    min: 4.5,
  },
];

export interface ContrastResult extends ContrastPair {
  ratio: number;
  passes: boolean;
}

export function measureTheme(theme: ThemeName): ContrastResult[] {
  return contrastPairs.map((pair) => {
    const ratio = contrastRatio(palette[theme][pair.foreground], palette[theme][pair.background]);
    return { ...pair, ratio, passes: ratio >= pair.min };
  });
}

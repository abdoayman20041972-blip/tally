/**
 * مولّد tokens.css من palette.ts (خطة 10.1 و10.2).
 * مفيش أي قيمة لون مكتوبة هنا: كلها بتتقرأ من الباليت.
 */
import { cssVarByToken, palette, type ColorToken, type ThemeName } from './palette';

const tokenOrder: ColorToken[] = [
  'bg',
  'surface',
  'surfaceAlt',
  'border',
  'text',
  'textMuted',
  'primary',
  'primaryPress',
  'primarySoft',
  'onPrimary',
  'danger',
  'dangerSoft',
  'success',
  'successSoft',
  'warning',
  'warningSoft',
];

function block(theme: ThemeName, selector: string): string {
  const lines = tokenOrder.map(
    (token) => `  ${cssVarByToken[token]}: ${palette[theme][token]};`,
  );
  return `${selector} {\n${lines.join('\n')}\n}\n`;
}

const scale = `  /* سلّم المقاسات (rem بيتغير مع إعداد حجم الخط) */
  --font-size-root: 16px;
  --text-screen-title: 1.5rem;
  --text-card-title: 1.125rem;
  --text-body: 1rem;
  --text-helper: 0.875rem;
  --text-invoice-total: 2.75rem;
  --text-sale-input: 3.5rem;
  --weight-regular: 400;
  --weight-semibold: 600;
  --weight-extrabold: 800;

  /* المسافات والأهداف (شبكة 4px) */
  --space-1: 4px;
  --space-2: 8px;
  --space-3: 12px;
  --space-4: 16px;
  --space-6: 24px;
  --space-8: 32px;
  --tap-min: 48px;
  --tap-sale: 56px;
  --tap-sale-lg: 64px;

  /* الحواف */
  --radius-sm: 8px;
  --radius-md: 12px;
  --radius-lg: 16px;
  --radius-pill: 9999px;

  /* الظل الوحيد المسموح */
  --shadow-1: 0 1px 2px rgba(0, 0, 0, 0.08), 0 2px 8px rgba(0, 0, 0, 0.06);
`;

export function buildTokensCss(): string {
  return `/* مولّد آلياً من src/theme/palette.ts — ممنوع التعديل بالإيد. */
${block('light', ':root,\n[data-theme="light"]')}
${block('dark', '[data-theme="dark"]')}
:root {
${scale}}
`;
}

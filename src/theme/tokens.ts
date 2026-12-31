/**
 * مولّد tokens.css من palette.ts (خطة 10.1 و10.2).
 * مفيش أي قيمة لون مكتوبة هنا: كلها بتتقرأ من الباليت.
 *
 * جولة 30 ديسمبر: ده ملف نظام التصميم الوحيد للأرقام — سلّم خطوط من 6 درجات،
 * مسافات على شبكة 4، أنصاف أقطار 4 مستويات، ظلّين بس، وحركة بتوكنز.
 * أي مقاس جديد في أي ملف CSS لازم ياخد توكن من هنا، مش رقم مكتوب بالإيد.
 */
import { cssVarByToken, palette, type ColorToken, type ThemeName } from './palette';

const tokenOrder: ColorToken[] = [
  'bg',
  'surface',
  'surfaceAlt',
  'border',
  'borderStrong',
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
  'gold',
  'goldSoft',
  'goldText',
  'goldBorder',
];

function block(theme: ThemeName, selector: string): string {
  const lines = tokenOrder.map(
    (token) => `  ${cssVarByToken[token]}: ${palette[theme][token]};`,
  );
  return `${selector} {\n${lines.join('\n')}\n}\n`;
}

/**
 * الظلال: طبقتين بس، وكل واحدة بتخفّ في الغامق.
 * الظل في الثيم الغامق ما بيعملش «رفع» بالأسود — بيعمل حافة أوضح، عشان
 * الكروت السودا على خلفية سودا كان الظل فيها بيبان كأنه بقع.
 */
const shadows = `  /* ظل واحد للكروت، وظل واحد للطبقات (ورقة/حوار/قايمة) */
  --shadow-1: 0 1px 1px rgba(26, 23, 19, 0.04), 0 1px 3px rgba(26, 23, 19, 0.05);
  --shadow-2: 0 2px 6px rgba(26, 23, 19, 0.08), 0 12px 32px rgba(26, 23, 19, 0.12);
  --shadow-dark-1: 0 1px 2px rgba(0, 0, 0, 0.4);
  --shadow-dark-2: 0 4px 12px rgba(0, 0, 0, 0.5), 0 16px 40px rgba(0, 0, 0, 0.45);
`;

const scale = `  /* ---------- سلّم الخطوط ----------
     ست درجات، مش أكتر: عنوان شاشة، عنوان كارت، نص، مساعد، صغير، ورقم كبير.
     الأرقام الكبيرة (المبلغ في البيع، الإجمالي في الفاتورة) ليها توكنات لوحدها
     عشان تكبر مع إعداد حجم الخط بدل ما تفضل px ثابتة. */
  --font-size-root: 16px;
  --text-display: 2.25rem;
  --text-screen-title: 1.375rem;
  --text-card-title: 1.0625rem;
  --text-body: 1rem;
  --text-helper: 0.875rem;
  --text-micro: 0.75rem;
  --text-money: 1.5rem;
  --text-invoice-total: 2.25rem;
  --text-sale-input: 3.25rem;
  --weight-regular: 400;
  --weight-medium: 500;
  --weight-semibold: 600;
  --weight-bold: 700;
  --weight-extrabold: 800;
  --leading-tight: 1.15;
  --leading-snug: 1.35;
  --leading-body: 1.6;
  --tracking-tight: -0.01em;
  --tracking-wide: 0.02em;

  /* ---------- المسافات ----------
     شبكة 4px. الأسماء القديمة (space-1..8) زي ما هي عشان مفيش ملف يتكسر،
     وزيادة 5 و10 و12 للمسافات اللي كانت بتتكتب بالإيد. */
  --space-1: 4px;
  --space-2: 8px;
  --space-3: 12px;
  --space-4: 16px;
  --space-5: 20px;
  --space-6: 24px;
  --space-8: 32px;
  --space-10: 40px;
  --space-12: 48px;

  /* ---------- أهداف اللمس ---------- */
  --tap-min: 48px;
  --tap-sale: 56px;
  --tap-sale-lg: 64px;

  /* ---------- الحواف ---------- */
  --radius-xs: 4px;
  --radius-sm: 8px;
  --radius-md: 10px;
  --radius-lg: 14px;
  --radius-xl: 20px;
  --radius-pill: 9999px;

  /* ---------- الحركة ---------- */
  --motion-fast: 120ms;
  --motion-base: 200ms;
  --motion-slow: 320ms;
  --ease-standard: cubic-bezier(0.2, 0.6, 0.2, 1);
  --ease-out: cubic-bezier(0.16, 1, 0.3, 1);

  /* ---------- حلقة الفوكس ---------- */
  --focus-width: 2px;
  --focus-offset: 2px;
`;

export function buildTokensCss(): string {
  return `/* مولّد آلياً من src/theme/palette.ts — ممنوع التعديل بالإيد. */
${block('light', ':root,\n[data-theme="light"]')}
${block('dark', '[data-theme="dark"]')}
:root {
${shadows}${scale}}

[data-theme="dark"] {
  --shadow-1: var(--shadow-dark-1);
  --shadow-2: var(--shadow-dark-2);
}
`;
}

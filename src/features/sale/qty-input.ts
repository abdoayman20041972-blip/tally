/**
 * مدخل الكمية في شاشة البيع (الاتجاه 1): نص واحد، وأزرار −/+ بتعدّل عليه،
 * والكاشير يقدر يكتب وزنًا بالكسور زي «1.25» من كيبورد الجهاز.
 *
 * نقي من غير React عشان يتختبر لوحده (زي `ui/numpad-state.ts`). التحويل لكمية
 * مقبولة يفضل في `sale-add-qty.ts` — هنا تنقية النص وخطوة واحدة بس.
 */
import type { Unit } from '../../domain/sale';

/** أقصى طول: 7 خانات كفاية لأي وزن (100 كجم) وأي مبلغ (9999 جنيه). */
const MAX_LENGTH = 7;

/** الوزن بالكيلو بيتخزن بالجرام، فالخطوة والكسور بتتحسب لثلاث خانات. */
const KG_SCALE = 1000;

/** أرقام عربية/فارسية ← لاتينية: كيبورد الجهاز بالعربي بيكتب 0-9 (زي `amount-input`). */
function asciiDigits(text: string): string {
  return text.replace(/[\u0660-\u0669\u06f0-\u06f9]/g, (char) => {
    const code = char.codePointAt(0) ?? 0;
    const base = code >= 0x06f0 ? 0x06f0 : 0x0660;
    return String(code - base);
  });
}

/** تنقية اللي اتكتب: أرقام وفاصلة عشرية واحدة، وبحد أقصى 7 خانات. */
export function sanitizeQtyText(raw: string): string {
  const cleaned = asciiDigits(raw).replace(/[^0-9.]/g, '');
  const [whole = '', ...rest] = cleaned.split('.');
  const text = rest.length > 0 ? `${whole}.${rest.join('')}` : whole;
  return text.slice(0, MAX_LENGTH);
}

/** خطوة −/+: تحوّل النص لرقم، تجمع، وترجع نص من غير كسور زايدة. */
export function stepQty(text: string, delta: number, unit: Unit | string): string {
  const current = Number(text);
  const base = Number.isFinite(current) && current > 0 ? current : 0;
  const raw = base + delta;
  // الوحدة بالقطعة/الرأس عدد صحيح، والكيلو بكسور حتى 3 خانات.
  const next =
    unit === 'kg'
      ? Math.max(0, Math.round(raw * KG_SCALE) / KG_SCALE)
      : Math.max(0, Math.round(raw));
  return String(next);
}

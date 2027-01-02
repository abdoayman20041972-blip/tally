/**
 * قراءة السعر اللي الكاشير بيكتبه (المرحلة 2، بند 7).
 *
 * تلات مشاكل بتتحل هنا قبل ما أي رقم يوصل للبوابة:
 * 1. **الأرقام العربية**: الكيبورد العربي بيكتب 0-9 بأشكالها العربية (U+0660..U+0669
 *    وU+06F0..U+06F9)،
 *    والتخزين بالقروش بأرقام إنجليزية. التحويل هنا، مرة واحدة.
 * 2. **الفاصلة الملتبسة**: «1,200» ممكن تكون ألف ومئتين أو 1.200 جنيه. ممنوع
 *    التخمين: أي فاصلة آلاف بترفض برسالة تقول يكتبها من غير فاصلة.
 * 3. **القروش**: التحويل بحساب صحيح (whole * 100 + frac)، مفيش كسور عشرية
 *    عائمة ولا `toFixed` (خطة 4.3)، فمفيش خطأ 100×.
 */

/** حدود عقد 0031 (`PRICE_MIN` و`PRICE_MAX` في data/ops/limits.ts) — الاختبار بيقارنهم. */
export const PRICE_MIN_PIASTRES = 1;
export const PRICE_MAX_PIASTRES = 10_000_000;

export type PriceError = 'empty' | 'ambiguous' | 'shape' | 'min' | 'max';

export interface ParsedPrice {
  ok: boolean;
  piastres: number;
  error: PriceError | null;
}

/** نطاقات الأرقام العربية: المشرقية U+0660..U+0669 والهندية U+06F0..U+06F9. */
const ARABIC_INDIC_START = 0x0660;
const ARABIC_INDIC_END = 0x0669;
const EXTENDED_INDIC_START = 0x06f0;
const EXTENDED_INDIC_END = 0x06f9;

/** رقم عربي (بأي شكل) ← الرقم الإنجليزي المقابل، أو null لو مش رقم عربي. */
function asciiDigit(char: string): string | null {
  const code = char.codePointAt(0) ?? 0;
  if (code >= ARABIC_INDIC_START && code <= ARABIC_INDIC_END) {
    return String(code - ARABIC_INDIC_START);
  }
  if (code >= EXTENDED_INDIC_START && code <= EXTENDED_INDIC_END) {
    return String(code - EXTENDED_INDIC_START);
  }
  return null;
}

/** بيحوّل الأرقام العربية والفواصل العربية لأشكالها الإنجليزية. */
export function normalizeDigits(raw: string): string {
  let out = '';
  for (const char of raw) {
    const digit = asciiDigit(char);
    if (digit !== null) {
      out += digit;
      continue;
    }
    // U+066B فاصلة عشرية عربية، وU+066C فاصلة آلاف عربية.
    if (char === '\u066B') {
      out += '.';
      continue;
    }
    if (char === '\u066C') {
      out += ',';
      continue;
    }
    out += char;
  }
  return out;
}

/** مسافات وأحرف اتجاه بيتكتبوا مع الرقم من غير قصد. */
const NOISE = /[\s\u00A0\u061C\u200E\u200F\u202A-\u202E]/g;

/**
 * نص الخانة ← قروش. الفشل بيرجّع سبب مفهوم يترجم في الواجهة، مش `NaN`.
 */
export function parsePrice(raw: string): ParsedPrice {
  const cleaned = normalizeDigits(raw).replace(NOISE, '');
  if (cleaned === '') return { ok: false, piastres: 0, error: 'empty' };
  // فاصلة آلاف: ملتبسة مع العشرية، فبترفض بدل ما نتخمين.
  if (cleaned.includes(',')) return { ok: false, piastres: 0, error: 'ambiguous' };
  if (!/^[0-9]+(\.[0-9]*)?$|^\.[0-9]+$/.test(cleaned)) {
    return { ok: false, piastres: 0, error: 'shape' };
  }
  const [whole = '', frac = ''] = cleaned.split('.');
  if (frac.length > 2) return { ok: false, piastres: 0, error: 'shape' };
  const pounds = Number(whole === '' ? '0' : whole);
  const piastresPart = Number(frac.padEnd(2, '0'));
  if (!Number.isFinite(pounds) || !Number.isFinite(piastresPart)) {
    return { ok: false, piastres: 0, error: 'shape' };
  }
  const piastres = pounds * 100 + piastresPart;
  if (piastres < PRICE_MIN_PIASTRES) return { ok: false, piastres, error: 'min' };
  if (piastres > PRICE_MAX_PIASTRES) return { ok: false, piastres, error: 'max' };
  return { ok: true, piastres, error: null };
}

/**
 * قروش ← نص الخانة: 13000 ← "130"، و13050 ← "130.50".
 * من غير فاصلة آلاف، لأن الخانة نفسها بترفض الفاصلة (الالتباس).
 */
export function priceInputValue(piastres: number): string {
  const value = Math.trunc(Number.isFinite(piastres) ? piastres : 0);
  const pounds = Math.trunc(value / 100);
  const cents = value % 100;
  if (cents === 0) return String(pounds);
  return `${pounds}.${String(cents).padStart(2, '0')}`;
}

/**
 * نص الخانة الابتدائي (مراجعة جيمناي هليوم، حرج-4).
 *
 * صنف لسه من غير سعر (`price = 0` مسموح على السيرفر) خانته فاضية، مش `"0"`:
 * `"0"` بترجع خطأ `min` من `parsePrice` فبتلوّث الدفعة كلها وتمنع حفظ أسعار
 * باقي الأصناف.
 */
export function priceFieldValue(piastres: number): string {
  return piastres > 0 ? priceInputValue(piastres) : '';
}

export interface PriceDraft {
  productId: string;
  raw: string;
  /** السعر اللي الجهاز شافه وقت الفتح — `base_price` في العقد. */
  base: number;
}

export interface PriceBatch {
  /** الصفوف اللي السعر فيها اتغيّر فعلًا. */
  items: { product_id: string; price: number; base_price: number }[];
  errors: Record<string, PriceError>;
}

/**
 * الدفعة: كل الخانات بتتقرا الأول. لو فيه خانة واحدة غلط، `items` بتبقى فاضية
 * والدفعة ما بتتبعتش — نفس قاعدة السيرفر: الدفعة كلها بتنجح أو بترجع كلها.
 */
export function priceBatch(drafts: PriceDraft[]): PriceBatch {
  const errors: Record<string, PriceError> = {};
  const items: PriceBatch['items'] = [];
  for (const draft of drafts) {
    // صنف لسه من غير سعر وخانته فاضية: «لسه مش مسعّر» مش خطأ إدخال، وبيتخطى.
    if (draft.raw.trim() === '' && draft.base === 0) continue;
    const parsed = parsePrice(draft.raw);
    if (!parsed.ok) {
      errors[draft.productId] = parsed.error ?? 'shape';
      continue;
    }
    if (parsed.piastres !== draft.base) {
      items.push({ product_id: draft.productId, price: parsed.piastres, base_price: draft.base });
    }
  }
  const failed = Object.keys(errors).length > 0;
  return { items: failed ? [] : items, errors };
}

/**
 * تعديل سعر صنف واحد (2 يناير 2027): نفس تحويل الشاشة ونفس عقد `set_prices`،
 * بس لصف واحد. بيرجّع «مفيش تغيير» لما الرقم يطلع زي السعر الحالي بالظبط،
 * عشان ما نبعتش عملية فاضية تتحسب تعارض على السيرفر.
 */
export type PriceEdit =
  | { kind: 'noop' }
  | { kind: 'error'; error: PriceError }
  | { kind: 'save'; item: { product_id: string; price: number; base_price: number } };

export function priceEdit(productId: string, base: number, raw: string): PriceEdit {
  const parsed = parsePrice(raw);
  if (!parsed.ok) return { kind: 'error', error: parsed.error ?? 'shape' };
  if (parsed.piastres === base) return { kind: 'noop' };
  return {
    kind: 'save',
    item: { product_id: productId, price: parsed.piastres, base_price: base },
  };
}

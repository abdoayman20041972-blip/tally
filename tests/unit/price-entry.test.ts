import { describe, expect, it } from 'vitest';
import {
  normalizeDigits,
  parsePrice,
  priceBatch,
  priceInputValue,
  PRICE_MAX_PIASTRES,
  PRICE_MIN_PIASTRES,
} from '../../src/domain/prices';
import { PRICE_MAX, PRICE_MIN } from '../../src/data/ops/limits';

/**
 * قراءة السعر (بند 7): أرقام عربية، فاصلة ملتبسة، وتحويل القروش.
 * الخطر اللي الاختبارات دي بتحرسه هو خطأ 100× في السعر.
 */

describe('تطبيع الأرقام العربية', () => {
  it('الأرقام العربية المشرقية والهندية بتتحول لإنجليزية', () => {
    // ١٣٠ بالمشرقية و۱۳۰ بالهندية = 130
    expect(normalizeDigits('\u0661\u0663\u0660')).toBe('130');
    expect(normalizeDigits('\u06F1\u06F3\u06F0')).toBe('130');
  });

  it('الفاصلة العشرية العربية بتتحول لنقطة، وفاصلة الآلاف لفواصل', () => {
    expect(normalizeDigits('12\u066B50')).toBe('12.50');
    expect(normalizeDigits('1\u066C200')).toBe('1,200');
  });
});

describe('تحويل السعر لقروش', () => {
  it('جنيه صحيح', () => {
    expect(parsePrice('130')).toEqual({ ok: true, piastres: 13000, error: null });
  });

  it('بكسور: نقطة واحدة أو اتنين', () => {
    expect(parsePrice('130.5').piastres).toBe(13050);
    expect(parsePrice('130.50').piastres).toBe(13050);
    expect(parsePrice('.5').piastres).toBe(50);
  });

  it('رقم عربي كامل بيتقرا زي الإنجليزي', () => {
    expect(parsePrice('\u0661\u0663\u0660\u066B\u0665\u0660').piastres).toBe(13050);
  });

  it('المسافات وأحرف الاتجاه بتتشال', () => {
    expect(parsePrice(' 12\u00A050 ').piastres).toBe(125000);
  });

  it('فاصلة الآلاف ملتبسة فبترفض، مش بتتخمّن', () => {
    expect(parsePrice('1,200')).toEqual({ ok: false, piastres: 0, error: 'ambiguous' });
    expect(parsePrice('1\u066C200').error).toBe('ambiguous');
  });

  it('أشكال غلط بتترفض بسبب واضح', () => {
    expect(parsePrice('').error).toBe('empty');
    expect(parsePrice('12.5.0').error).toBe('shape');
    expect(parsePrice('12.505').error).toBe('shape');
    expect(parsePrice('سعر').error).toBe('shape');
    expect(parsePrice('-5').error).toBe('shape');
  });

  it('الصفر والحد الأقصى', () => {
    expect(parsePrice('0').error).toBe('min');
    expect(parsePrice('100000').piastres).toBe(PRICE_MAX_PIASTRES);
    expect(parsePrice('100000.01').error).toBe('max');
  });

  it('حدود الدومين مطابقة لحدود عقد 0031', () => {
    expect(PRICE_MIN_PIASTRES).toBe(PRICE_MIN);
    expect(PRICE_MAX_PIASTRES).toBe(PRICE_MAX);
  });
});

describe('قيمة الخانة من القروش', () => {
  it('جنيه صحيح من غير كسور، وكسر بخانتين', () => {
    expect(priceInputValue(13000)).toBe('130');
    expect(priceInputValue(13050)).toBe('130.50');
    expect(priceInputValue(5)).toBe('0.05');
  });
});

describe('الدفعة', () => {
  const drafts = [
    { productId: 'p1', raw: '130', base: 12000 },
    { productId: 'p2', raw: '150', base: 15000 },
  ];

  it('بتبعت المتغيّر بس، وbase_price = السعر القديم', () => {
    const batch = priceBatch(drafts);
    expect(batch.errors).toEqual({});
    expect(batch.items).toEqual([{ product_id: 'p1', price: 13000, base_price: 12000 }]);
  });

  it('خانة غلط واحدة بتوقف الدفعة كلها', () => {
    const batch = priceBatch([...drafts, { productId: 'p3', raw: '1,2', base: 900 }]);
    expect(batch.errors).toEqual({ p3: 'ambiguous' });
    expect(batch.items).toEqual([]);
  });

  it('مفيش تغيير = دفعة فاضية', () => {
    expect(priceBatch([{ productId: 'p1', raw: '120', base: 12000 }]).items).toEqual([]);
  });
});

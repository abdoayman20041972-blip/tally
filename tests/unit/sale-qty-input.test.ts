/**
 * شاشة البيع — الاتجاه ١ (1 يناير 2027): مدخل الكمية.
 *
 * الكاشير بيكتب وزنًا من كيبورد الجهاز أو بيزوّد/ينقص بزر −/+. الأرقام العربية
 * لازم تتقرا زي اللاتينية (كيبورد الجهاز بالعربي بيكتب ٠-٩)، والخطوة على الكيلو
 * بكسور لثلاث خانات، وعلى القطعة/الرأس بعدد صحيح.
 */
import { describe, expect, it } from 'vitest';
import { sanitizeQtyText, stepQty } from '../../src/features/sale/qty-input';

describe('تنقية نص الكمية', () => {
  it('أرقام وفاصلة عشرية واحدة بس، وأول فاصلة هي اللي بتتحسب', () => {
    expect(sanitizeQtyText('1.2.5')).toBe('1.25');
    expect(sanitizeQtyText('2 كجم')).toBe('2');
    expect(sanitizeQtyText('.5')).toBe('.5');
    expect(sanitizeQtyText('')).toBe('');
  });

  it('الأرقام العربية والفارسية بتتحول للاتينية', () => {
    expect(sanitizeQtyText('١٢')).toBe('12');
    expect(sanitizeQtyText('۲.۵')).toBe('2.5');
  });

  it('بحد أقصى 7 خانات زي لوحة الأرقام القديمة', () => {
    expect(sanitizeQtyText('123456789')).toBe('1234567');
  });
});

describe('خطوة −/+', () => {
  it('من الفاضي: + بتبدأ من 1، و− بتفضل صفر', () => {
    expect(stepQty('', 1, 'kg')).toBe('1');
    expect(stepQty('', -1, 'kg')).toBe('0');
  });

  it('الكيلو بيكسب كسور من غير أصفار على الشمال', () => {
    expect(stepQty('1.25', 1, 'kg')).toBe('2.25');
    expect(stepQty('2', -1, 'kg')).toBe('1');
    expect(stepQty('0.5', 0.5, 'kg')).toBe('1');
  });

  it('القطعة والرأس عدد صحيح', () => {
    expect(stepQty('2', 1, 'piece')).toBe('3');
    expect(stepQty('1.5', 1, 'head')).toBe('3');
  });

  it('ما بتنزلش تحت الصفر', () => {
    expect(stepQty('1', -2, 'kg')).toBe('0');
  });
});

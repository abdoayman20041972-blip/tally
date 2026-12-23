import { describe, expect, it } from 'vitest';
import { rowsLabel } from '../../src/features/poc/gate-text';

/**
 * عيب شافه عبده على شاشة تجربة المزامنة: التاج كان بيقول «2 صف».
 * القاعدة في العربية مش «العدد + كلمة»: صفر/واحد/مثنى/3-10/11-99/100 وأضعافها.
 */
describe('جمع عدد الصفوف في بوابة الصلاحيات', () => {
  it.each([
    [0, 'صفر صفوف'],
    [1, 'صف واحد'],
    [2, 'صفين'],
    [3, '3 صفوف'],
    [10, '10 صفوف'],
    [11, '11 صفًا'],
    [99, '99 صفًا'],
    [100, '100 صف'],
    [103, '103 صفوف'],
    [200, '200 صف'],
  ])('%i صف → %s', (count, expected) => {
    expect(rowsLabel(count)).toBe(expected);
  });

  it('ما بيسيبش رقم من غير كلمة ولا كلمة من غير رقم', () => {
    for (let count = 0; count <= 120; count += 1) {
      const text = rowsLabel(count);
      expect(text).toContain('صف');
      expect(text).not.toContain('{count}');
      if (count >= 3) expect(text).toContain(String(count));
    }
  });
});

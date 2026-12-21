import { describe, expect, it } from 'vitest';
import { clearWarning } from '../../src/features/poc/clear-scope';
import { t } from '../../src/i18n/ar';

describe('تحذير المسح القسري', () => {
  it('بيجمع المعلّق والفاشل رفعه في عدد واحد', () => {
    expect(clearWarning({ pending: 2, failed: 3 })).toBe(t('forceClearWarnPending', { count: 5 }));
    expect(clearWarning({ pending: 0, failed: 4 })).toBe(t('forceClearWarnPending', { count: 4 }));
  });

  it('مفيش حاجة معلقة = التحذير من غير عدد', () => {
    expect(clearWarning({ pending: 0, failed: 0 })).toBe(t('forceClearWarn'));
  });

  it('عدد مش معروف ما بيتحولش صفر: بيقول «مش معروف»', () => {
    const text = clearWarning({ pending: null, failed: 0 });
    expect(text).toBe(t('forceClearWarnUnknownCount'));
    expect(text).not.toContain('0 عملية');
  });

  it('التحذير بيقول اللي هيتشال واللي هيفضل', () => {
    const text = clearWarning({ pending: 1, failed: 0 });
    for (const part of [
      'المسح القسري هيشيل',
      'كود الجهاز',
      'عدّاد المحاولات',
      'سجل الأخطاء بيفضل',
    ]) {
      expect(text).toContain(part);
    }
  });
});

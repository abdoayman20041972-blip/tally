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

  it('عدد مش معروف ما بيتحولش صفر: بيقول «مش معروف» من غير ما يأكد وجود عمليات', () => {
    const text = clearWarning({ pending: null, failed: 0 });
    expect(text).toBe(t('forceClearWarnUnknownCount'));
    expect(text).not.toContain('0 عملية');
    // ما بنأكدش وجود عمليات: الصياغة تقول إن العدد مش معروف وإن فيه احتمال.
    expect(text).toContain('غير معروف');
    expect(text).toContain('قد تضيع');
  });

  it('معلّق مش معروف + فاشل معروف = رقم الفاشل بيظهر، والمجهول بيتقال صريح', () => {
    const text = clearWarning({ pending: null, failed: 3 });
    expect(text).toBe(t('forceClearWarnUnknownPending', { count: 3 }));
    expect(text).toContain('3');
  });

  it('التحذير بيقول اللي هيتشال واللي هيفضل', () => {
    const text = clearWarning({ pending: 1, failed: 0 });
    for (const part of [
      // الاسم الموحّد للفعل (مراجعة 23 ديسمبر): «مسح بيانات الجهاز».
      t('forceClear'),
      'كود الجهاز',
      'عدّاد المحاولات',
      'يبقى سجل الأخطاء',
    ]) {
      expect(text).toContain(part);
    }
  });
});

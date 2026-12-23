import { describe, expect, it } from 'vitest';
import { ar } from '../../src/i18n/ar';

/**
 * عيب شافه عبده: الفعل الواحد كان له أكتر من اسم على الشاشات —
 * «مسح قسري للجهاز» و«خروج محلي + مسح بيانات الجهاز وإعادة تحميل» لنفس المسح،
 * و«خروج محلي» و«اخرج من الحساب» لنفس الخروج.
 */
describe('المصطلح: الفعل الواحد اسم واحد', () => {
  it('مسح بيانات الجهاز: نفس الاسم في تفاصيل المزامنة وكارت العداد', () => {
    expect(ar.pocCounterClear).toBe(ar.forceClear);
  });

  it('الخروج من الحساب: نفس الاسم في صفحة التجربة والإعدادات', () => {
    expect(ar.pocSignOutButton).toBe(ar.settingsSignOutButton);
  });

  it('إعادة تحميل البيانات فعل مختلف، واسمه ما يتلخبطش مع المسح', () => {
    expect(ar.localResetTitle).not.toBe(ar.forceClear);
    expect(ar.localResetTitle).not.toContain('مسح');
    expect(ar.localResetAction).not.toContain('مسح');
  });

  it('مفيش نص ظاهر لسه بيقول «مسح قسري» (ولا «المسح القسري») أو «خروج محلي»', () => {
    const offenders = Object.entries(ar).filter(
      ([, text]) => typeof text === 'string' && /القسري|مسح قسري|خروج محلي/.test(text),
    );
    expect(offenders).toEqual([]);
  });
});
